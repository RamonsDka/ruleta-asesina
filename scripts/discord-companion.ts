import { fetchVoiceChannelRoster, type RosterResult } from '../src/lib/discord-ipc';

export interface CompanionConfig {
  port?: number;
  hostname?: string;
  permittedOrigin?: string;
  clientId?: string;
  clientSecret?: string;
  idleTimeout?: number;
  rosterFetcher?: () => Promise<RosterResult>;
}

export function createCompanionServer(config: CompanionConfig = {}) {
  const port = config.port ?? 4323;
  const hostname = config.hostname ?? '127.0.0.1';
  const permittedOrigin = config.permittedOrigin ?? process.env.PERMITTED_WEB_ORIGIN;
  const clientId = config.clientId ?? process.env.DISCORD_CLIENT_ID;
  const clientSecret = config.clientSecret ?? process.env.DISCORD_CLIENT_SECRET;
  const idleTimeout = config.idleTimeout ?? 120; // 120s timeout margin

  // Strict Loopback Enforcement
  if (hostname !== '127.0.0.1' && hostname !== 'localhost') {
    throw new Error(`Security violation: Companion must bind to Loopback (127.0.0.1), requested: ${hostname}`);
  }

  if (!permittedOrigin) {
    throw new Error('Missing required PERMITTED_WEB_ORIGIN environment variable');
  }

  if (!clientId || !clientSecret) {
    throw new Error('Missing required DISCORD_CLIENT_ID or DISCORD_CLIENT_SECRET environment variables');
  }

  const defaultFetcher = async (): Promise<RosterResult> => {
    return await fetchVoiceChannelRoster({
      clientId,
      clientSecret,
    });
  };

  const fetcher = config.rosterFetcher ?? defaultFetcher;

  const server = Bun.serve({
    port,
    hostname,
    idleTimeout,
    async fetch(req) {
      const origin = req.headers.get('origin');

      // Origin Enforcement: Reject missing, null, or mismatched origins with 403 Forbidden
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
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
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

      const url = new URL(req.url);

      if (url.pathname === '/health' && req.method === 'GET') {
        return Response.json(
          { status: 'ok', port },
          { status: 200, headers: corsHeaders }
        );
      }

      if (url.pathname === '/roster' && req.method === 'GET') {
        try {
          const result = await fetcher();
          return Response.json(result, {
            status: 200,
            headers: corsHeaders,
          });
        } catch {
          const errorPayload: RosterResult = {
            success: false,
            code: 'IPC_ERROR',
            message: 'Error de comunicación con Discord IPC.',
          };
          return Response.json(errorPayload, {
            status: 200,
            headers: corsHeaders,
          });
        }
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
    stop: () => server.stop(true),
  };
}

// Run directly when invoked from CLI
if (import.meta.main) {
  const permittedOrigin = process.env.PERMITTED_WEB_ORIGIN;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;

  if (!clientId || !clientSecret || !permittedOrigin) {
    console.error(`
[ERROR] Faltan variables de entorno requeridas para iniciar el asistente de Discord:
  - DISCORD_CLIENT_ID
  - DISCORD_CLIENT_SECRET
  - PERMITTED_WEB_ORIGIN

Ejemplo de uso en Linux:
  DISCORD_CLIENT_ID="123..." DISCORD_CLIENT_SECRET="abc..." PERMITTED_WEB_ORIGIN="http://localhost:4321" bun scripts/discord-companion.ts
`);
    process.exit(1);
  }

  try {
    const companion = createCompanionServer();
    console.log(`🎧 Asistente Discord Desktop iniciado en http://127.0.0.1:4323`);
    console.log(`🔒 Origen web autorizado: ${permittedOrigin}`);
    console.log(`Presioná Ctrl+C para detener.`);

    const shutdown = () => {
      console.log('\nDeteniendo asistente Discord...');
      companion.stop();
      process.exit(0);
    };

    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  } catch (err) {
    console.error('Error al iniciar el asistente:', err instanceof Error ? err.message : err);
    process.exit(1);
  }
}
