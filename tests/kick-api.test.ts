import { describe, expect, test } from 'bun:test';
import {
  generatePkceVerifier,
  generatePkceChallenge,
  buildKickAuthorizeUrl,
  exchangeKickAuthorizationCode,
  refreshKickAccessToken,
  subscribeToChatEvents,
  type KickAuthorizeParams,
} from '../src/lib/kick-api';

describe('MINI-001: Kick OAuth2 & PKCE Core Module', () => {
  describe('PKCE S256 helpers', () => {
    test('generatePkceVerifier generates a string between 43 and 128 characters with RFC 7636 unreserved chars', () => {
      const verifier = generatePkceVerifier();
      expect(verifier.length).toBeGreaterThanOrEqual(43);
      expect(verifier.length).toBeLessThanOrEqual(128);
      // RFC 7636 section 4.1: [A-Z] / [a-z] / [0-9] / "-" / "." / "_" / "~"
      expect(/^[A-Za-z0-9\-._~]+$/.test(verifier)).toBe(true);

      const verifier2 = generatePkceVerifier();
      expect(verifier).not.toBe(verifier2);
    });

    test('generatePkceChallenge computes valid Base64URL SHA-256 matching RFC 7636 vector', () => {
      // RFC 7636 Appendix B test vector
      const testVerifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
      const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

      const challenge = generatePkceChallenge(testVerifier);
      expect(challenge).toBe(expectedChallenge);
      // Base64URL characters only, no padding '='
      expect(challenge).not.toContain('=');
      expect(challenge).not.toContain('+');
      expect(challenge).not.toContain('/');
    });
  });

  describe('buildKickAuthorizeUrl', () => {
    test('constructs proper authorization URL with all required query parameters', () => {
      const params: KickAuthorizeParams = {
        clientId: 'kick_client_123',
        redirectUri: 'http://localhost:4321/',
        codeChallenge: 'test_challenge_abc',
        state: 'random_state_xyz',
      };

      const rawUrl = buildKickAuthorizeUrl(params);
      const url = new URL(rawUrl);

      expect(url.origin).toBe('https://id.kick.com');
      expect(url.pathname).toBe('/oauth/authorize');
      expect(url.searchParams.get('response_type')).toBe('code');
      expect(url.searchParams.get('client_id')).toBe('kick_client_123');
      expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:4321/');
      expect(url.searchParams.get('scope')).toBe('events:subscribe user:read channel:read');
      expect(url.searchParams.get('code_challenge')).toBe('test_challenge_abc');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('state')).toBe('random_state_xyz');
    });

    test('preserves localhost in redirectUri without rewriting to avoid Next.js bug [S-003]', () => {
      const params: KickAuthorizeParams = {
        clientId: 'kick_client_123',
        redirectUri: 'http://localhost:4324/oauth/callback',
        codeChallenge: 'challenge_1',
        state: 'state_1',
        scope: 'custom:scope',
      };

      const rawUrl = buildKickAuthorizeUrl(params);
      const url = new URL(rawUrl);
      expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:4324/oauth/callback');
      expect(url.searchParams.get('scope')).toBe('custom:scope');
    });
  });

  describe('exchangeKickAuthorizationCode', () => {
    test('sends urlencoded POST with client_secret and code_verifier against mock endpoint', async () => {
      let interceptedReq: { method: string; url: string; headers: Headers; body: string } | null = null;

      const mockFetch: typeof fetch = async (input, init) => {
        interceptedReq = {
          method: init?.method || 'GET',
          url: String(input),
          headers: new Headers(init?.headers),
          body: String(init?.body || ''),
        };
        return new Response(
          JSON.stringify({
            access_token: 'kick_access_token_mock',
            token_type: 'Bearer',
            expires_in: 7200,
            refresh_token: 'kick_refresh_token_mock',
            scope: 'events:subscribe user:read channel:read',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const result = await exchangeKickAuthorizationCode({
        clientId: 'cid_123',
        clientSecret: 'csec_456',
        redirectUri: 'http://localhost:4321/',
        codeVerifier: 'verifier_abc',
        code: 'auth_code_789',
        fetchFn: mockFetch,
      });

      expect(result.access_token).toBe('kick_access_token_mock');
      expect(interceptedReq).not.toBeNull();
      expect(interceptedReq!.method).toBe('POST');
      expect(interceptedReq!.headers.get('content-type')).toContain('application/x-www-form-urlencoded');

      const bodyParams = new URLSearchParams(interceptedReq!.body);
      expect(bodyParams.get('grant_type')).toBe('authorization_code');
      expect(bodyParams.get('client_id')).toBe('cid_123');
      expect(bodyParams.get('client_secret')).toBe('csec_456');
      expect(bodyParams.get('redirect_uri')).toBe('http://localhost:4321/');
      expect(bodyParams.get('code_verifier')).toBe('verifier_abc');
      expect(bodyParams.get('code')).toBe('auth_code_789');
    });

    test('throws descriptive error on failed HTTP response', async () => {
      const mockFetch: typeof fetch = async () => {
        return new Response(JSON.stringify({ error: 'invalid_grant', message: 'Code expired' }), {
          status: 400,
          headers: { 'Content-Type': 'application/json' },
        });
      };

      await expect(
        exchangeKickAuthorizationCode({
          clientId: 'cid',
          clientSecret: 'csec',
          redirectUri: 'http://localhost:4321',
          codeVerifier: 'verifier',
          code: 'bad_code',
          fetchFn: mockFetch,
        })
      ).rejects.toThrow(/invalid_grant|400/);
    });
  });

  describe('refreshKickAccessToken', () => {
    test('sends urlencoded refresh POST with client_secret and refresh_token', async () => {
      let interceptedBody = '';

      const mockFetch: typeof fetch = async (_input, init) => {
        interceptedBody = String(init?.body || '');
        return new Response(
          JSON.stringify({
            access_token: 'new_kick_access_token',
            token_type: 'Bearer',
            expires_in: 7200,
            refresh_token: 'new_kick_refresh_token',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      };

      const result = await refreshKickAccessToken({
        clientId: 'cid_123',
        clientSecret: 'csec_456',
        refreshToken: 'old_refresh_token',
        fetchFn: mockFetch,
      });

      expect(result.access_token).toBe('new_kick_access_token');
      const bodyParams = new URLSearchParams(interceptedBody);
      expect(bodyParams.get('grant_type')).toBe('refresh_token');
      expect(bodyParams.get('client_id')).toBe('cid_123');
      expect(bodyParams.get('client_secret')).toBe('csec_456');
      expect(bodyParams.get('refresh_token')).toBe('old_refresh_token');
    });
  });

  describe('subscribeToChatEvents', () => {
    test('formats POST /public/v1/events/subscriptions correctly with chat.message.sent payload', async () => {
      let interceptedReq: { method: string; url: string; headers: Headers; body: any } | null = null;

      const mockFetch: typeof fetch = async (input, init) => {
        interceptedReq = {
          method: init?.method || 'GET',
          url: String(input),
          headers: new Headers(init?.headers),
          body: JSON.parse(String(init?.body || '{}')),
        };
        return new Response(JSON.stringify({ data: { subscription_id: 'sub_xyz' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      };

      const res = await subscribeToChatEvents('valid_token_123', { fetchFn: mockFetch });
      expect(res.data.subscription_id).toBe('sub_xyz');

      expect(interceptedReq).not.toBeNull();
      expect(interceptedReq!.method).toBe('POST');
      expect(interceptedReq!.url).toBe('https://api.kick.com/public/v1/events/subscriptions');
      expect(interceptedReq!.headers.get('authorization')).toBe('Bearer valid_token_123');
      expect(interceptedReq!.headers.get('content-type')).toBe('application/json');
      expect(interceptedReq!.body).toEqual({
        events: [{ name: 'chat.message.sent', version: 1 }],
        method: 'webhook',
      });
    });
  });
});
