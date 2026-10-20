import { randomBytes, createHash } from 'node:crypto';

export const KICK_OAUTH_AUTHORIZE_URL = 'https://id.kick.com/oauth/authorize';
export const KICK_OAUTH_TOKEN_URL = 'https://id.kick.com/oauth/token';
export const KICK_EVENTS_SUBSCRIBE_URL = 'https://api.kick.com/public/v1/events/subscriptions';
export const DEFAULT_KICK_SCOPES = 'events:subscribe user:read channel:read';

export interface KickAuthorizeParams {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
  scope?: string;
}

export interface KickTokenExchangeParams {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  codeVerifier: string;
  code: string;
  tokenEndpoint?: string;
  fetchFn?: typeof fetch;
}

export interface KickTokenRefreshParams {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  tokenEndpoint?: string;
  fetchFn?: typeof fetch;
}

export interface KickTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token: string;
  scope?: string;
  [key: string]: any;
}

export interface KickSubscribeOptions {
  endpoint?: string;
  fetchFn?: typeof fetch;
}

/**
 * Generates an RFC 7636 compliant PKCE code_verifier string (43 to 128 chars).
 * Uses 48 crypto-random bytes base64url-encoded (64 characters).
 */
export function generatePkceVerifier(): string {
  return randomBytes(48).toString('base64url');
}

/**
 * Calculates SHA-256 Base64URL-encoded digest without padding for PKCE S256 challenge.
 */
export function generatePkceChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

/**
 * Builds the Kick OAuth2 authorization URL targeting https://id.kick.com/oauth/authorize.
 * Preserves localhost in redirect_uri without modification to avoid Kick's Next.js rewrite bug [S-003].
 */
export function buildKickAuthorizeUrl(params: KickAuthorizeParams): string {
  const url = new URL(KICK_OAUTH_AUTHORIZE_URL);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', params.clientId);
  url.searchParams.set('redirect_uri', params.redirectUri);
  url.searchParams.set('scope', params.scope || DEFAULT_KICK_SCOPES);
  url.searchParams.set('code_challenge', params.codeChallenge);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('state', params.state);
  return url.toString();
}

/**
 * Exchanges authorization code for access & refresh tokens via POST https://id.kick.com/oauth/token.
 * Uses application/x-www-form-urlencoded and requires client_secret [S-013].
 */
export function exchangeKickAuthorizationCode(
  params: KickTokenExchangeParams
): Promise<KickTokenResponse> {
  const fetcher = params.fetchFn || fetch;
  const endpoint = params.tokenEndpoint || KICK_OAUTH_TOKEN_URL;

  const formBody = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
    code: params.code,
  });

  return fetcher(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: formBody.toString(),
  }).then(async (res) => {
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Kick token exchange failed with status ${res.status}: ${errText}`);
    }
    return (await res.json()) as KickTokenResponse;
  });
}

/**
 * Refreshes an expired Kick access token via POST https://id.kick.com/oauth/token.
 */
export function refreshKickAccessToken(
  params: KickTokenRefreshParams
): Promise<KickTokenResponse> {
  const fetcher = params.fetchFn || fetch;
  const endpoint = params.tokenEndpoint || KICK_OAUTH_TOKEN_URL;

  const formBody = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: params.clientId,
    client_secret: params.clientSecret,
    refresh_token: params.refreshToken,
  });

  return fetcher(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
    },
    body: formBody.toString(),
  }).then(async (res) => {
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Kick token refresh failed with status ${res.status}: ${errText}`);
    }
    return (await res.json()) as KickTokenResponse;
  });
}

/**
 * Subscribes to chat.message.sent webhook events via POST https://api.kick.com/public/v1/events/subscriptions.
 */
export function subscribeToChatEvents(
  accessToken: string,
  options?: KickSubscribeOptions
): Promise<any> {
  const fetcher = options?.fetchFn || fetch;
  const endpoint = options?.endpoint || KICK_EVENTS_SUBSCRIBE_URL;

  return fetcher(endpoint, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      events: [{ name: 'chat.message.sent', version: 1 }],
      method: 'webhook',
    }),
  }).then(async (res) => {
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Kick chat webhook subscription failed with status ${res.status}: ${errText}`);
    }
    return await res.json();
  });
}
