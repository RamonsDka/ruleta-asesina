import { describe, expect, test, beforeAll, afterAll } from 'bun:test';
import { createCompanionServer, type CompanionConfig } from '../scripts/discord-companion';
import type { RosterResult } from '../src/lib/discord-ipc';

const PERMITTED_ORIGIN = 'http://localhost:4321';
const TEST_PORT = 43230; // Test port to avoid conflicting with actual 4323

describe('Discord Companion Service HTTP & Security', () => {
  let serverInstance: ReturnType<typeof createCompanionServer>;

  beforeAll(() => {
    const config: CompanionConfig = {
      port: TEST_PORT,
      hostname: '127.0.0.1',
      permittedOrigin: PERMITTED_ORIGIN,
      clientId: 'test-client-id',
      clientSecret: 'test-client-secret-should-never-leak',
      idleTimeout: 120,
      rosterFetcher: async (): Promise<RosterResult> => {
        return {
          success: true,
          channelName: 'General Voice',
          members: ['Alice', 'Bob\nEvil', 'Bob Evil', 'MusicBot'],
        };
      },
    };

    serverInstance = createCompanionServer(config);
  });

  afterAll(() => {
    serverInstance.server.stop(true);
  });

  test('binds strictly to loopback 127.0.0.1 and rejects non-loopback bind', () => {
    expect(serverInstance.server.hostname).toBe('127.0.0.1');
    expect(() => {
      createCompanionServer({
        port: 43231,
        hostname: '0.0.0.0', // Non-loopback should be forbidden
        permittedOrigin: PERMITTED_ORIGIN,
        clientId: 'cid',
        clientSecret: 'csec',
      });
    }).toThrow(/Loopback/i);
  });

  test('Bun server is configured with idleTimeout of at least 120 seconds', () => {
    expect(serverInstance.idleTimeout).toBeGreaterThanOrEqual(120);
  });

  test('negative security: rejects request with missing Origin header with 403 Forbidden', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`, {
      method: 'GET',
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Origin not allowed');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  test('negative security: rejects request with null Origin header with 403 Forbidden', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`, {
      method: 'GET',
      headers: { Origin: 'null' },
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Origin not allowed');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  test('negative security: rejects request with untrusted Origin with 403 Forbidden', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/roster`, {
      method: 'GET',
      headers: { Origin: 'http://malicious-website.com' },
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('Origin not allowed');
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  test('positive security: accepts permitted Origin with exact Access-Control-Allow-Origin header', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/health`, {
      method: 'GET',
      headers: { Origin: PERMITTED_ORIGIN },
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(PERMITTED_ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Origin')).not.toBe('*');
    const data = await res.json();
    expect(data.status).toBe('ok');
  });

  test('private network access (PNA): sets Allow-Private-Network on preflight for permitted origin', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/roster`, {
      method: 'OPTIONS',
      headers: {
        Origin: PERMITTED_ORIGIN,
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Private-Network': 'true',
      },
    });
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(PERMITTED_ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Private-Network')).toBe('true');
  });

  test('private network access (PNA): rejects preflight from untrusted origin', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/roster`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://untrusted-origin.org',
        'Access-Control-Request-Method': 'GET',
        'Access-Control-Request-Private-Network': 'true',
      },
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('Access-Control-Allow-Private-Network')).toBeNull();
  });

  test('GET /roster returns sanitized member list and does not leak secrets or tokens', async () => {
    const res = await fetch(`http://127.0.0.1:${TEST_PORT}/roster`, {
      method: 'GET',
      headers: { Origin: PERMITTED_ORIGIN },
    });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.channelName).toBe('General Voice');
    expect(data.members).toEqual(['Alice', 'Bob\nEvil', 'Bob Evil', 'MusicBot']);

    // Ensure client secret or tokens never leak into response payload
    const bodyText = JSON.stringify(data);
    expect(bodyText).not.toContain('test-client-secret-should-never-leak');
    expect(bodyText).not.toContain('access_token');
  });

  test('GET /roster returns sanitized error payload when Discord is not running', async () => {
    const errorServer = createCompanionServer({
      port: 43232,
      hostname: '127.0.0.1',
      permittedOrigin: PERMITTED_ORIGIN,
      clientId: 'cid',
      clientSecret: 'csec',
      rosterFetcher: async (): Promise<RosterResult> => ({
        success: false,
        code: 'DISCORD_NOT_RUNNING',
        message: 'No se detectó Discord Desktop en ejecución.',
      }),
    });

    try {
      const res = await fetch(`http://127.0.0.1:43232/roster`, {
        method: 'GET',
        headers: { Origin: PERMITTED_ORIGIN },
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(false);
      expect(data.code).toBe('DISCORD_NOT_RUNNING');
      expect(data.message).toBe('No se detectó Discord Desktop en ejecución.');
    } finally {
      errorServer.server.stop(true);
    }
  });
});
