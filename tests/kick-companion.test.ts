import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import { createKickCompanionServer, type KickCompanionConfig } from '../scripts/kick-companion';

const PERMITTED_ORIGIN = 'http://localhost:4321';
const TEST_PORT = 43240;

describe('MINI-003: Kick Companion HTTP Service & Webhook Ingress', () => {
  let companion: ReturnType<typeof createKickCompanionServer>;

  beforeAll(() => {
    const config: KickCompanionConfig = {
      port: TEST_PORT,
      hostname: '127.0.0.1',
      permittedOrigin: PERMITTED_ORIGIN,
      idleTimeout: 120,
    };
    companion = createKickCompanionServer(config);
  });

  afterAll(() => {
    companion.stop();
  });

  describe('OAuth browser endpoints', () => {
    test('completes PKCE authorization and confirms chat subscription', async () => {
      const requests: string[] = [];
      const local = createKickCompanionServer({
        port: 0, permittedOrigin: PERMITTED_ORIGIN, clientId: 'test-client', clientSecret: 'test-secret',
        fetchFn: (async (input: any, init: any) => {
          requests.push(String(input));
          if (String(input).includes('/oauth/token')) {
            expect(new URLSearchParams(init.body).get('code_verifier')).toBeTruthy();
            return Response.json({ access_token: 'test-access' });
          }
          expect(JSON.parse(init.body)).toEqual({ events: [{ name: 'chat.message.sent', version: 1 }], method: 'webhook' });
          return Response.json({ data: [{ name: 'chat.message.sent', subscription_id: 'sub-1', error: '' }] });
        }) as typeof fetch,
      });
      try {
        const base = `http://127.0.0.1:${local.server.port}`;
        const headers = { Origin: PERMITTED_ORIGIN, 'Content-Type': 'application/json' };
        const start = await fetch(`${base}/auth/start`, { method: 'POST', headers });
        const authorization = new URL((await start.json()).authorizationUrl);
        expect(authorization.searchParams.get('redirect_uri')).toBe(`${PERMITTED_ORIGIN}/`);
        const body = JSON.stringify({ code: 'test-code', state: authorization.searchParams.get('state') });
        const callback = await fetch(`${base}/auth/callback`, { method: 'POST', headers, body });
        expect(callback.status).toBe(200);
        const status = await fetch(`${base}/auth/status`, { headers });
        expect((await status.json()).subscribed).toBe(true);
        expect(requests.length).toBe(2);
        const replay = await fetch(`${base}/auth/callback`, { method: 'POST', headers, body });
        expect(replay.status).toBe(400);
      } finally { local.stop(); }
    });

    test('reports subscription and event receipt state', async () => {
      const response = await fetch(`http://127.0.0.1:${TEST_PORT}/auth/status`, { headers: { Origin: PERMITTED_ORIGIN } });
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ subscribed: false, receivedEvents: 0 });
    });

    test('rejects callback without a valid pending state', async () => {
      const response = await fetch(`http://127.0.0.1:${TEST_PORT}/auth/callback`, {
        method: 'POST', headers: { Origin: PERMITTED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'untrusted', state: 'forged' }),
      });
      expect(response.status).toBe(400);
    });

    test('authorization endpoints reject untrusted origins', async () => {
      for (const route of ['/auth/start', '/auth/callback']) {
        const response = await fetch(`http://127.0.0.1:${TEST_PORT}${route}`, { method: 'POST', headers: { Origin: 'https://untrusted.example' } });
        expect(response.status).toBe(403);
      }
    });
  });

  describe('Loopback Binding & Environment Validation', () => {
    test('binds strictly to loopback and throws on non-loopback binding', () => {
      expect(companion.server.hostname).toBe('127.0.0.1');
      expect(() => {
        createKickCompanionServer({
          port: 43241,
          hostname: '0.0.0.0',
          permittedOrigin: PERMITTED_ORIGIN,
        });
      }).toThrow(/Loopback/i);
    });

    test('throws if PERMITTED_WEB_ORIGIN is missing', () => {
      expect(() => {
        createKickCompanionServer({
          port: 43242,
          hostname: '127.0.0.1',
          permittedOrigin: '',
        });
      }).toThrow(/PERMITTED_WEB_ORIGIN/i);
    });
  });

  describe('Origin, CORS & PNA Security on Browser Endpoints', () => {
    test('rejects request with missing Origin header with 403 Forbidden', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`, {
        method: 'GET',
      });
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toBe('Origin not allowed');
      expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
    });

    test('rejects request with null Origin with 403 Forbidden', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`, {
        method: 'GET',
        headers: { Origin: 'null' },
      });
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toBe('Origin not allowed');
    });

    test('rejects request with untrusted Origin with 403 Forbidden', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`, {
        method: 'GET',
        headers: { Origin: 'http://malicious-site.com' },
      });
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.error).toBe('Origin not allowed');
    });

    test('accepts permitted Origin with exact Access-Control-Allow-Origin header', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`, {
        method: 'GET',
        headers: { Origin: PERMITTED_ORIGIN },
      });
      expect(res.status).toBe(200);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(PERMITTED_ORIGIN);
      expect(res.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
      const data = await res.json();
      expect(data.status).toBe('ok');
      expect(data.port).toBe(TEST_PORT);
      expect(typeof data.collecting).toBe('boolean');
      expect(typeof data.chatterCount).toBe('number');
    });

    test('PNA: sets Access-Control-Allow-Private-Network on preflight for permitted origin', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/start`, {
        method: 'OPTIONS',
        headers: {
          Origin: PERMITTED_ORIGIN,
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Private-Network': 'true',
        },
      });
      expect(res.status).toBe(204);
      expect(res.headers.get('Access-Control-Allow-Origin')).toBe(PERMITTED_ORIGIN);
      expect(res.headers.get('Access-Control-Allow-Private-Network')).toBe('true');
    });

    test('PNA: rejects preflight from untrusted origin', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/start`, {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://untrusted.com',
          'Access-Control-Request-Method': 'POST',
          'Access-Control-Request-Private-Network': 'true',
        },
      });
      expect(res.status).toBe(403);
      expect(res.headers.get('Access-Control-Allow-Private-Network')).toBeNull();
    });
  });

  describe('Roll-Call Flow & Webhook Ingress', () => {
    test('POST /rollcall/start validates keyword and transitions to collecting', async () => {
      // Empty keyword rejection
      const emptyRes = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/start`, {
        method: 'POST',
        headers: { Origin: PERMITTED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: '' }),
      });
      expect(emptyRes.status).toBe(400);

      // Valid keyword
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/start`, {
        method: 'POST',
        headers: { Origin: PERMITTED_ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: '!ruleta' }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.keyword).toBe('!ruleta');
    });

    test('GET /rollcall/status reports current collection status and chatter count', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/status`, {
        method: 'GET',
        headers: { Origin: PERMITTED_ORIGIN },
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.collecting).toBe(true);
      expect(data.keyword).toBe('!ruleta');
      expect(data.count).toBe(0);
      expect(data.members).toEqual([]);
    });

    test('POST /webhook accepts Kick chat.message.sent events and updates roster', async () => {
      // Webhook call does not require browser Origin header (server-to-server)
      const res1 = await fetch(`http://127.0.0.1:${TEST_PORT}/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message_id: 'msg_001',
          sender: { username: 'Gamer1' },
          content: 'Anotame porfa !ruleta',
        }),
      });
      expect(res1.status).toBe(200);
      const data1 = await res1.json();
      expect(data1.received).toBe(true);

      // Message without keyword
      const res2 = await fetch(`http://127.0.0.1:${TEST_PORT}/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message_id: 'msg_002',
          sender: { username: 'OtherUser' },
          content: 'buenas tardes a todos',
        }),
      });
      expect(res2.status).toBe(200);

      // Another user with keyword
      await fetch(`http://127.0.0.1:${TEST_PORT}/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message_id: 'msg_003',
          sender: { username: 'Gamer2' },
          content: '!RULETA',
        }),
      });

      // Distinct username differing only by case
      await fetch(`http://127.0.0.1:${TEST_PORT}/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message_id: 'msg_004',
          sender: { username: 'gamer1' },
          content: '!ruleta dale',
        }),
      });

      // Check status via polling endpoint
      const statusRes = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/status`, {
        method: 'GET',
        headers: { Origin: PERMITTED_ORIGIN },
      });
      const statusData = await statusRes.json();
      expect(statusData.count).toBe(3);
      expect(statusData.members).toEqual(['Gamer1 (kick)', 'Gamer2 (kick)', 'gamer1 (kick)']);
    });

    test('POST /rollcall/stop stops collection and returns single tagged entries', async () => {
      const res = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/stop`, {
        method: 'POST',
        headers: { Origin: PERMITTED_ORIGIN },
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.count).toBe(3);
      expect(data.members).toEqual(['Gamer1 (kick)', 'Gamer2 (kick)', 'gamer1 (kick)']);

      // Subsequent webhooks after stop are ignored
      await fetch(`http://127.0.0.1:${TEST_PORT}/webhook`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message_id: 'msg_005',
          sender: { username: 'LateGamer' },
          content: '!ruleta',
        }),
      });

      const finalStatus = await fetch(`http://127.0.0.1:${TEST_PORT}/rollcall/status`, {
        method: 'GET',
        headers: { Origin: PERMITTED_ORIGIN },
      });
      const finalData = await finalStatus.json();
      expect(finalData.collecting).toBe(false);
      expect(finalData.count).toBe(3);
    });
  });
});
