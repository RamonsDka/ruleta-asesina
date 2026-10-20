## Workflow Status
- Status: READY
- Blockers: None

## Goal
Implement a live "Kick chat roll-call import" feature in Ruleta Asesina, enabling streamers to import chat participants from their live Kick.com stream into the roulette roster as an alternative to the existing Discord voice channel import.

Because Kick's public API does not support querying current chatters or viewers (confirmed via docs.kick.com and GitHub Issue #103), this feature operates as an interactive roll-call:
1. The streamer configures a keyword to watch for in chat (editable text input in the UI).
2. The streamer starts collection manually; the local companion service monitors incoming Kick `chat.message.sent` webhook events and registers chatters who type the keyword.
3. The streamer stops collection and imports the participants; each unique chatter (deduplicated by username) is injected into the roulette roster exactly twice (mirroring "2 lives" double participation).

## Scope & Exclusions
- **In Scope:**
  - `src/lib/kick-api.ts`: Kick OAuth2 + PKCE S256 helpers (authorize URL builder, token exchange, token refresh, webhook subscription request builder) mirroring `src/lib/discord-ipc.ts`.
  - `src/lib/kick-rollcall.ts`: Roll-call state machine, case-insensitive keyword inspection, username deduplication, and double-entry (`[chatter, chatter]`) roster generator.
  - `scripts/kick-companion.ts`: Local Bun HTTP companion service listening on loopback (default port 4324) with strict Origin / CORS validation (`PERMITTED_WEB_ORIGIN`), Private Network Access (PNA) preflights, frontend control/polling endpoints (`/health`, `/rollcall/start`, `/rollcall/stop`, `/rollcall/status`), and webhook receiver endpoint (`POST /webhook`).
  - `src/pages/index.astro`: Frontend UI controls replacing the disabled `#btn-import-kick` placeholder: keyword text input, start/stop buttons, live chatter counter badge, polling loop during collection, roulette reload wiring, and busy-state guards.
  - `tests/kick-api.test.ts`, `tests/kick-rollcall.test.ts`, `tests/kick-companion.test.ts`: Automated unit and service test coverage.
  - `docs/kick-companion-setup.md`: Companion execution and setup guide mirroring `docs/discord-companion-setup.md`.
- **Exclusions:**
  - Scraping, private WebSocket inspection (Pusher `ws-us2.pusher.com`), or undocumented internal Kick endpoints (`kick.com/api/v2/*`).
  - Modifications to existing Discord IPC or companion code (`src/lib/discord-ipc.ts`, `scripts/discord-companion.ts`).
  - Modifications to core roulette physics, audio synthesis server (`src/lib/voice-server.ts`), or game state rules outside the import input population.
  - External npm package additions; all implementation uses standard Bun and Node built-in modules (`node:crypto`, `fetch`, `Bun.serve`).

## Execution Scope
- Root: /home/j0k3r/ruleta-asesina
- Allowed Paths:
  - /home/j0k3r/ruleta-asesina/src/lib/**
  - /home/j0k3r/ruleta-asesina/scripts/**
  - /home/j0k3r/ruleta-asesina/src/pages/index.astro
  - /home/j0k3r/ruleta-asesina/tests/**
  - /home/j0k3r/ruleta-asesina/docs/**
  - /home/j0k3r/ruleta-asesina/investigaciones/**
- Writable Paths:
  - /home/j0k3r/ruleta-asesina/src/lib/**
  - /home/j0k3r/ruleta-asesina/scripts/**
  - /home/j0k3r/ruleta-asesina/src/pages/index.astro
  - /home/j0k3r/ruleta-asesina/tests/**
  - /home/j0k3r/ruleta-asesina/docs/**
- Allowed Bash:
  - bun test
  - bun run build
- Notes: Implementation boundary is strictly confined to the Kick API/roll-call library, the Kick companion daemon, the index.astro UI import controls, test suites, and documentation. No mutations to unrelated roulette logic or core dependencies.

## MINI-001: Kick OAuth2 & PKCE Core Module
- **Contract:**
  Create `src/lib/kick-api.ts` implementing the client library for Kick.com API authentication and webhook management:
  - PKCE S256 helpers:
    - `generatePkceVerifier()`: generates a crypto-random string (43 to 128 characters, unreserved URL characters per RFC 7636).
    - `generatePkceChallenge(verifier: string)`: calculates SHA-256 Base64URL-encoded digest without padding (`S256`).
  - Authorize URL builder:
    - `buildKickAuthorizeUrl(params: KickAuthorizeParams)`: generates authorization URL targeting `https://id.kick.com/oauth/authorize`. Required query parameters: `response_type=code`, `client_id`, `redirect_uri`, `scope` (defaults to `'events:subscribe user:read channel:read'`), `code_challenge`, `code_challenge_method=S256`, and `state`. Preserves `localhost` in `redirect_uri` to avoid Kick's frontend Next.js rewrite bug (`[S-003]`).
  - Token exchange & refresh:
    - `exchangeKickAuthorizationCode(params: KickTokenExchangeParams)`: sends `POST https://id.kick.com/oauth/token` with `Content-Type: application/x-www-form-urlencoded` containing `grant_type=authorization_code`, `client_id`, `client_secret` (mandatory per `[S-013]`), `redirect_uri`, `code_verifier`, and `code`.
    - `refreshKickAccessToken(params: KickTokenRefreshParams)`: sends `POST https://id.kick.com/oauth/token` with `grant_type=refresh_token`, `client_id`, `client_secret`, and `refresh_token`.
  - Event subscription helper:
    - `subscribeToChatEvents(accessToken: string, options?: KickSubscribeOptions)`: sends `POST https://api.kick.com/public/v1/events/subscriptions` with `Authorization: Bearer <accessToken>` and JSON body `{"name": "chat.message.sent", "version": 1, "method": "webhook"}`.
- **Acceptance:**
  - `generatePkceChallenge` produces a valid Base64URL SHA-256 hash matching known RFC 7636 test vectors.
  - `buildKickAuthorizeUrl` includes all required parameters and retains `localhost` in the redirect URI.
  - `exchangeKickAuthorizationCode` and `refreshKickAccessToken` format request headers and URL-encoded bodies correctly against mock HTTP endpoints.
  - `subscribeToChatEvents` formats the subscription payload and authorization header correctly against mock HTTP endpoints.
- **Canonical sources:**
  - `investigaciones/2026-10-18-0239-kick-import/report.md` (`[S-001]`, `[S-003]`, `[S-004]`, `[S-008]`, `[S-013]`)
  - `src/lib/discord-ipc.ts` (modular TypeScript client precedent)
- **Validation:**
  - `bun test tests/kick-api.test.ts`
- **Depends on:** None

## MINI-002: Kick Roll-Call State Machine & Deduplication Logic
- **Contract:**
  Create `src/lib/kick-rollcall.ts` managing the roll-call session lifecycle, keyword matching, and participant collection:
  - State lifecycle: `idle` | `collecting` | `stopped`.
  - `createRollCallSession()`: creates a new session container with empty chatters map and `idle` state.
  - `startRollCall(session, keyword: string)`: transitions state to `collecting`, stores trimmed keyword, and clears any previous chatters.
  - `processChatMessage(session, message: KickChatMessage)`:
    - If `session.state !== 'collecting'`, the message is ignored.
    - Sanitizes sender username: strips CRLF, trims whitespace, clamps to 32 characters (matching roulette name conventions in `discord-ipc.ts`).
    - Inspects `message.content` for the configured keyword using case-insensitive substring matching (`content.toLowerCase().includes(keyword.toLowerCase())`).
    - If keyword is matched, stores chatter in a map keyed by normalized lowercase username, retaining the original display casing.
    - If the chatter already qualified in this session, subsequent messages are ignored without altering or multiplying entries.
  - `stopRollCall(session)`: transitions state to `stopped`.
  - `getUniqueChatters(session)`: returns array of unique chatter display names.
  - `generateImportRoster(session)`: returns an array where each unique chatter appears **exactly twice** (e.g. `['Alice', 'Alice', 'Bob', 'Bob']`), mirroring the 2-lives double participation rule.
  - `resetRollCall(session)`: resets session back to `idle` with an empty participant set.
- **Acceptance:**
  - Case-insensitive keyword matching matches regardless of case variations (e.g., `!RuLeTa` matches `!ruleta`, `vamos !ruleta`, etc.).
  - Messages without the keyword do not register the sender.
  - Repeated messages from the same chatter during one session are deduplicated; the chatter is registered only once in the unique set.
  - `generateImportRoster` outputs exactly two entries per unique registered chatter.
  - Messages received when state is `idle` or `stopped` are ignored.
- **Canonical sources:**
  - User requirements (a), (b), (c), (d)
  - `investigaciones/2026-10-18-0239-kick-import/report.md` (`[S-009]`)
  - `src/lib/discord-ipc.ts` (`sanitizeDisplayName` pattern)
- **Validation:**
  - `bun test tests/kick-rollcall.test.ts`
- **Depends on:** None

## MINI-003: Local Kick Companion HTTP Service & Webhook Ingress
- **Contract:**
  Create `scripts/kick-companion.ts` providing a local Bun HTTP service mirroring `scripts/discord-companion.ts`:
  - Strict loopback binding: binds only to `127.0.0.1` (or `localhost`) on port `4324` (configurable via `KICK_COMPANION_PORT`, default 4324). Rejects non-loopback hostnames with an error.
  - Origin & CORS protection for browser control endpoints:
    - Validates `Origin` header against `PERMITTED_WEB_ORIGIN` (defaulting to `http://localhost:4321`). Rejects missing, null, or mismatched Origin with `403 Forbidden` (`{"error": "Origin not allowed"}`).
    - Emits CORS headers: `Access-Control-Allow-Origin: <PERMITTED_WEB_ORIGIN>`, `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`, `Cache-Control: no-store`.
    - Private Network Access (PNA): handles preflight `OPTIONS` requests and responds with `Access-Control-Allow-Private-Network: true` when `access-control-request-private-network` header is present.
  - Browser API endpoints:
    - `GET /health`: returns `{ status: "ok", port, collecting: boolean, chatterCount: number }`.
    - `POST /rollcall/start`: parses JSON body `{ keyword: string }`, validates non-empty keyword, initiates roll-call collection, returns `{ success: true, keyword: string }`.
    - `POST /rollcall/stop`: stops collection, returns `{ success: true, count: number, members: string[] }` where `members` is the double-entry participant roster.
    - `GET /rollcall/status`: returns `{ collecting: boolean, keyword: string, count: number, members: string[] }` allowing frontend polling of current chatter count during an active collection session.
  - Webhook receiver endpoint:
    - `POST /webhook`: handles incoming Kick `chat.message.sent` webhook events (received from Kick via public ingress/tunnel). Validates payload structure, extracts `sender.username` and `content`, and feeds them into the active roll-call collector. Responds with `200 OK` (`{"received": true}`).
  - CLI runner:
    - Runs directly via `bun scripts/kick-companion.ts`. Validates required environment variables (`PERMITTED_WEB_ORIGIN`). Supports graceful shutdown on `SIGINT` / `SIGTERM`.
- **Acceptance:**
  - Service binds strictly to loopback and throws if configured with a non-loopback address.
  - Negative security: returns 403 Forbidden for browser endpoints when `Origin` is missing, `'null'`, or untrusted.
  - Positive security: returns 200 OK with exact `Access-Control-Allow-Origin` and PNA header on OPTIONS preflight from `PERMITTED_WEB_ORIGIN`.
  - `POST /webhook` processes valid `chat.message.sent` payload and updates roll-call state.
  - `POST /rollcall/start`, `GET /rollcall/status`, and `POST /rollcall/stop` control the roll-call session and return status and roster.
- **Canonical sources:**
  - `scripts/discord-companion.ts`
  - `tests/discord-companion.test.ts`
  - `investigaciones/2026-10-18-0239-kick-import/report.md` (`[S-008]`, `[S-009]`, `[S-015]`)
- **Validation:**
  - `bun test tests/kick-companion.test.ts`
- **Depends on:** MINI-001, MINI-002

## MINI-004: Frontend UI Integration & Roll-Call Controls
- **Contract:**
  Update `src/pages/index.astro`:
  - UI markup in `.import-buttons-row`:
    - Add an editable keyword text input (`#kick-keyword-input`, type text, placeholder `Palabra clave (ej. !ruleta)`, default value `!ruleta`).
    - Upgrade the disabled `#btn-import-kick` placeholder into active interactive controls:
      - Start roll-call button (`#btn-kick-start` or dynamic `#btn-import-kick` toggle).
      - Stop & Import button (`#btn-kick-stop`).
      - Live roll-call status badge (`#kick-status-badge`) displaying chatter count during active collection.
  - Frontend script state & lifecycle:
    - Declare `isCollectingKick = false` guard.
    - Wire `isCollectingKick` into `renderUI()`, `reloadFromInputs()`, `updateWinnersGoalOnly()`, `animateShuffle()`, and `triggerNuclearFinale()` to prevent game mutations while roll-call is actively collecting chatters.
    - Start button click handler:
      - Validates non-empty keyword from `#kick-keyword-input`.
      - Calls `POST http://127.0.0.1:4324/rollcall/start` with `{ keyword }`.
      - Sets `isCollectingKick = true`, updates UI to collecting state (green active badge, disables keyword input, enables stop button).
      - Starts a polling interval (every 1000ms) calling `GET http://127.0.0.1:4324/rollcall/status` to update live chatter count in `#kick-status-badge` and `#turn-status`.
    - Stop & Import button click handler:
      - Clears polling interval.
      - Calls `POST http://127.0.0.1:4324/rollcall/stop`.
      - Receives `{ success, count, members }`.
      - If `members.length === 0`, informs user in `#turn-status` that no chatters sent the keyword.
      - If `members.length > 0`, sets `participantsInput.value = members.join('\n')`, reloads state via `reloadFromInputs()`, and updates `#turn-status`: `🟢 Se importaron ${count} participantes de Kick (2 vidas / entradas c/u). Presioná GENERAR RECURSOS para girar.`
      - Sets `isCollectingKick = false`, resets buttons, re-renders UI.
    - Companion offline handling:
      - If `fetch` fails (companion not running), updates `#turn-status` with friendly instructions: `⚠️ No se pudo conectar con el asistente de Kick (http://127.0.0.1:4324). Verificá que bun scripts/kick-companion.ts esté en ejecución.`
  - CSS styling:
    - Style Kick controls with Kick's signature green aesthetic (`#53fc18` / `#00e701`, glowing border, hover brightness, active pulse animation during collection).
- **Acceptance:**
  - Keyword input is editable and passed to companion on roll-call start.
  - Starting roll-call updates UI to active collecting state and polls chatter count.
  - Stopping roll-call inserts double entries for each unique chatter into `#participants-input` and triggers roulette slice generation.
  - Game action buttons (`spinBtn`, `shuffleBtn`, etc.) are guarded while Kick roll-call is active.
  - Companion offline or connection failure surfaces clear guidance in `#turn-status`.
- **Canonical sources:**
  - `src/pages/index.astro` (existing `btn-import-discord` implementation and busy-state guards)
  - User requirements (a), (b), (c), (d)
- **Validation:**
  - `bun run build` (Astro compilation and TypeScript verification)
- **Depends on:** MINI-002, MINI-003

## MINI-005: Kick Setup & Live Acceptance Documentation
- **Contract:**
  Create `docs/kick-companion-setup.md` mirroring `docs/discord-companion-setup.md`:
  - Section 1: Kick Developer Portal Registration (`kick.com/settings/developer`):
    - 2FA requirement on Kick account.
    - App creation: App Name, Client ID & Client Secret.
    - Redirect URL configuration: `http://localhost:4321/` or `http://localhost:4324/` (explaining Kick's Next.js `127.0.0.1` rewrite quirk `[S-003]`).
    - Scopes selection: `events:subscribe`, `user:read`, `channel:read`.
  - Section 2: Webhook Configuration & Ingress:
    - Webhook URL in Kick Developer Portal pointing to `/webhook`.
    - Public HTTPS requirement: Kick's servers cannot reach localhost directly (`[S-008]`).
    - Instructions for local tunneling using Cloudflare Tunnel (`cloudflared tunnel --url http://127.0.0.1:4324`) or ngrok (`ngrok http 4324`).
  - Section 3: Executing the Companion Service:
    - Environment variables: `PERMITTED_WEB_ORIGIN="http://localhost:4321"`, `KICK_CLIENT_ID`, `KICK_CLIENT_SECRET`, optional `KICK_COMPANION_PORT=4324`.
    - Run command: `PERMITTED_WEB_ORIGIN="http://localhost:4321" bun scripts/kick-companion.ts`.
  - Section 4: Live Roll-Call In-Game Protocol:
    1. Start companion and verify terminal output (`🟢 Asistente Kick iniciado en http://127.0.0.1:4324`).
    2. Open Ruleta Asesina in browser (`http://localhost:4321`).
    3. Type keyword in the Kick keyword field (e.g. `!ruleta`).
    4. Click "🟢 Iniciar Convocatoria Kick".
    5. Streamer calls out keyword to chat; viewers type keyword in live stream chat.
    6. Companion captures unique chatters live; counter increments in the UI.
    7. Click "🛑 Detener e Importar".
    8. Roulette textarea populates with double entries (2 vidas / 2 entradas por chatter).
    9. Click "🎙️ GENERAR RECURSOS" to synthesize voice resources and start spinning.
  - Section 5: Automated Testing vs. Live Physical Acceptance Boundary:
    - Clarifies that unit tests (`bun test`) cover PKCE, OAuth, loopback binding, Origin CORS, keyword matching, deduplication, and double-entry generation with mocked payloads.
    - Live physical acceptance with real Kick stream chat is user-owned.
- **Acceptance:**
  - Documentation accurately covers all setup steps, ingress requirements, env vars, and operational protocol.
  - Matches the clarity and structure of `docs/discord-companion-setup.md`.
- **Canonical sources:**
  - `docs/discord-companion-setup.md`
  - `investigaciones/2026-10-18-0239-kick-import/report.md` (`[S-002]`, `[S-003]`, `[S-008]`, `[S-015]`)
- **Validation:**
  - Structural review against `docs/discord-companion-setup.md`
- **Depends on:** MINI-001, MINI-002, MINI-003, MINI-004

## Risks & Constraints
1. **No Snapshot Capability:** Kick's public API does not provide any chatters or viewers snapshot endpoint (`[S-005]`, `[S-006]`, `[S-010]`). All chatter discovery is strictly reactive via incoming `chat.message.sent` webhook events during an active roll-call window. Viewers who do not post the keyword in chat cannot be discovered.
2. **Undocumented Kick Rate Limits:** Kick maintainers explicitly refuse to document API rate limits (`[S-012]`). Unverified apps are capped at 1,000 webhook subscriptions (`[S-008]`). The companion avoids polling Kick's remote API; frontend polling is local only (against the local companion on loopback).
3. **Webhook Reachability Requirement:** Kick delivers webhooks via HTTP POST to a registered URL that must be publicly reachable with valid TLS (`[S-008]`). Direct delivery to `127.0.0.1` or `localhost` from Kick's servers is not possible without an ingress tunnel (Cloudflare Tunnel, ngrok) or reverse proxy forwarding to the local companion.

## Open Decisions
- None. All product and technical decisions (keyword text input, manual start/stop controls, reactive webhook inspection, username deduplication, double-entry import, OAuth2 PKCE with client_secret, Next.js rewrite mitigation) are resolved.

## Next Permitted Action
Advance change `kick-chat-import` to apply phase for implementation of MINI-001 through MINI-005.
