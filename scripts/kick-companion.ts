import { randomBytes } from 'node:crypto';
import { buildKickAuthorizeUrl, generatePkceVerifier, generatePkceChallenge, exchangeKickAuthorizationCode, subscribeToChatEvents } from '../src/lib/kick-api';
import {
  createRollCallSession,
  startRollCall,
  stopRollCall,
  processChatMessage,
  generateImportRoster,
  type RollCallSession,
  type KickChatMessage,
} from '../src/lib/kick-rollcall';

export interface KickCompanionConfig {
  port?: number;
  hostname?: string;
  permittedOrigin?: string;
  idleTimeout?: number;
  session?: RollCallSession;
  fetchFn?: typeof fetch;
  clientId?: string;
  clientSecret?: string;
}

export function createKickCompanionServer(config: KickCompanionConfig = {}) {
  const port = config.port ?? (Number(process.env.KICK_COMPANION_PORT) || 4324);
  const hostname = config.hostname ?? '127.0.0.1';
  const permittedOrigin = config.permittedOrigin ?? process.env.PERMITTED_WEB_ORIGIN;
  const idleTimeout = config.idleTimeout ?? 120; // 120s timeout margin

  // Strict Loopback Enforcement
  if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
    throw new Error(`Security violation: Companion must bind to Loopback (127.0.0.1), requested: ${hostname}`);
  }

  if (!permittedOrigin) {
    throw new Error('Missing required PERMITTED_WEB_ORIGIN environment variable');
  }

  const session = config.session ?? createRollCallSession();
  let pendingAuth: { state: string; verifier: string; expires: number } | undefined;
  let subscribed = false;
  let receivedEvents = 0;
  const redirectUri = `${permittedOrigin}/`;
  const clientId = config.clientId ?? process.env.KICK_CLIENT_ID;
  const clientSecret = config.clientSecret ?? process.env.KICK_CLIENT_SECRET;

  const server = Bun.serve({
    port,
    hostname,
    idleTimeout,
    async fetch(req) {
      const url = new URL(req.url);

      // Webhook Ingress Endpoint (Server-to-Server from Kick via Ingress Tunnel)
      if (url.pathname === '/webhook' && req.method === 'POST') {
        try {
          const body: any = await req.json();
          const eventData = body?.data ?? body;
          const chatMessage: KickChatMessage = {
            content: eventData?.content,
            sender: eventData?.sender,
            message_id: eventData?.message_id,
          };
          receivedEvents++;
          const previousCount = session.chatters.size;
          processChatMessage(session, chatMessage);
          console.log(`[Kick] webhook recibido; total=${receivedEvents}; participantes=${session.chatters.size}; nuevo=${session.chatters.size > previousCount}`);
          return Response.json(
            { received: true },
            {
              status: 200,
              headers: {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-store',
              },
            }
          );
        } catch {
          console.warn('[Kick] webhook rechazado: JSON inválido');
          return Response.json(
            { error: 'Invalid JSON payload' },
            {
              status: 400,
              headers: {
                'Content-Type': 'application/json',
                'Cache-Control': 'no-store',
              },
            }
          );
        }
      }

      // Browser API Endpoints require Origin & CORS validation
      const origin = req.headers.get('origin');

      // Reject missing, null, or mismatched origins with 403 Forbidden
      if (!origin || origin === 'null' || origin !== permittedOrigin) {
        return Response.json(
          { error: 'Origin not allowed' },
          {
            status: 403,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
            },
          }
        );
      }

      const corsHeaders: Record<string, string> = {
        'Access-Control-Allow-Origin': permittedOrigin,
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
        'Cache-Control': 'no-store',
      };

      // Private Network Access (PNA) preflight support
      if (req.headers.get('access-control-request-private-network') === 'true') {
        corsHeaders['Access-Control-Allow-Private-Network'] = 'true';
      }

      // Handle Preflights
      if (req.method === 'OPTIONS') {
        return new Response(null, {
          status: 204,
          headers: corsHeaders,
        });
      }

      if (url.pathname === '/auth/status' && req.method === 'GET') {
        return Response.json({ subscribed, receivedEvents }, { headers: corsHeaders });
      }

      if (url.pathname === '/auth/start' && req.method === 'POST') {
        if (!clientId || !clientSecret) {
          return Response.json({ error: 'Faltan KICK_CLIENT_ID o KICK_CLIENT_SECRET en el asistente.' }, { status: 503, headers: corsHeaders });
        }
        const verifier = generatePkceVerifier();
        pendingAuth = { state: randomBytes(32).toString('hex'), verifier, expires: Date.now() + 600000 };
        const authorizationUrl = buildKickAuthorizeUrl({ clientId, redirectUri, codeChallenge: generatePkceChallenge(verifier), state: pendingAuth.state });
        return Response.json({ authorizationUrl }, { headers: corsHeaders });
      }

      if (url.pathname === '/auth/callback' && req.method === 'POST') {
        const body = await req.json().catch(() => null);
        if (!pendingAuth || pendingAuth.expires < Date.now() || body?.state !== pendingAuth.state || typeof body?.code !== 'string') {
          return Response.json({ error: 'Autorización inválida o vencida. Volvé a conectar Kick.' }, { status: 400, headers: corsHeaders });
        }
        const auth = pendingAuth;
        pendingAuth = undefined;
        try {
          const tokens = await exchangeKickAuthorizationCode({ clientId: clientId!, clientSecret: clientSecret!, redirectUri, codeVerifier: auth.verifier, code: body.code, fetchFn: config.fetchFn });
          const result = await subscribeToChatEvents(tokens.access_token, { fetchFn: config.fetchFn });
          if (!Array.isArray(result.data) || !result.data.some((entry: any) => entry.name === 'chat.message.sent' && entry.subscription_id && !entry.error)) {
            throw new Error('subscription not confirmed');
          }
          subscribed = true;
          console.log('[Kick] suscripción chat.message.sent confirmada');
          return Response.json({ success: true }, { headers: corsHeaders });
        } catch {
          console.warn('[Kick] falló autorización o suscripción');
          return Response.json({ error: 'Kick rechazó la autorización o suscripción. Revisá los permisos events:subscribe y el webhook en el portal.' }, { status: 502, headers: corsHeaders });
        }
      }

      if (url.pathname === '/health' && req.method === 'GET') {
        return Response.json(
          {
            status: 'ok',
            port,
            collecting: session.state === 'collecting',
            chatterCount: session.chatters.size,
          },
          { status: 200, headers: corsHeaders }
        );
      }

      if (url.pathname === '/rollcall/start' && req.method === 'POST') {
        try {
          const body: any = await req.json();
          const keyword = typeof body?.keyword === 'string' ? body.keyword.trim() : '';
          if (!keyword) {
            return Response.json(
              { error: 'Palabra clave requerida' },
              { status: 400, headers: corsHeaders }
            );
          }
          startRollCall(session, keyword);
          return Response.json(
            { success: true, keyword: session.keyword },
            { status: 200, headers: corsHeaders }
          );
        } catch {
          return Response.json(
            { error: 'Cuerpo de solicitud inválido' },
            { status: 400, headers: corsHeaders }
          );
        }
      }

      if (url.pathname === '/rollcall/stop' && req.method === 'POST') {
        stopRollCall(session);
        const members = generateImportRoster(session);
        return Response.json(
          {
            success: true,
            count: session.chatters.size,
            members,
          },
          { status: 200, headers: corsHeaders }
        );
      }

      if (url.pathname === '/rollcall/status' && req.method === 'GET') {
        const members = generateImportRoster(session);
        return Response.json(
          {
            collecting: session.state === 'collecting',
            keyword: session.keyword,
            count: session.chatters.size,
            members,
          },
          { status: 200, headers: corsHeaders }
        );
      }

      return new Response('Not Found', {
        status: 404,
        headers: corsHeaders,
      });
    },
  });

  return {
    server,
    idleTimeout,
    session,
    stop: () => server.stop(true),
  };
}

// Run directly when invoked from CLI
if (import.meta.main) {
  const permittedOrigin = process.env.PERMITTED_WEB_ORIGIN;
  const port = Number(process.env.KICK_COMPANION_PORT) || 4324;

  if (!permittedOrigin) {
    console.error(`
[ERROR] Falta variable de entorno requerida para iniciar el asistente de Kick:
  - PERMITTED_WEB_ORIGIN

Ejemplo de uso en Linux:
  PERMITTED_WEB_ORIGIN="http://localhost:4321" bun scripts/kick-companion.ts
`);
    process.exit(1);
  }

  try {
    const companion = createKickCompanionServer({ port, permittedOrigin });
    console.log(`🟢 Asistente Kick iniciado en http://127.0.0.1:${port}`);
    console.log(`🔒 Origen web autorizado: ${permittedOrigin}`);
    console.log(`📥 Endpoint webhook listo: http://127.0.0.1:${port}/webhook`);
    console.log(`Presioná Ctrl+C para detener.`);

    const shutdown = () => {
      console.log('\nDeteniendo asistente Kick...');
      companion.stop();
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error('Error al iniciar el asistente de Kick:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
