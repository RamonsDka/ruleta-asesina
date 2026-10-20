## Workflow Status
- Status: READY
- Blockers: None

# Implementation Contract: Discord Voice Channel Member Import

## Goal
Implement a bounded, zero-dependency one-shot import feature for Ruleta Asesina that retrieves active voice channel participants from Discord Desktop on the user's personal Linux PC via a local loopback companion service (`scripts/discord-companion.ts`, `src/lib/discord-ipc.ts`), clears default hardcoded participants, and displays a non-functional Kick placeholder button. Successful import replaces existing participants; failed import preserves them. User has explicitly authorized implementing the provisional direct-browser-to-loopback flow for user-conducted testing ("hazlo igual, yo lo pruebo"). Automated test suites validate protocol and companion mechanics via mock servers; physical acceptance on the real Linux PC is pending and owned by the user.

## Scope & Exclusions

### Scope
- **Frontend Controls (`src/pages/index.astro`)**:
  - Clear hardcoded default participant names (`j0k3r\nValentina\n...`) so `<textarea id="participants-input">` initializes empty (`""`).
  - In the victim control sidebar (`.sidebar-card .textarea-group`), insert two action buttons:
    - `<button type="button" class="btn-import-discord" id="btn-import-discord">🎧 Traer a los de la sala</button>`
    - `<button type="button" class="btn-import-kick" id="btn-import-kick" disabled title="Próximamente">🟢 Que vengan los de Kick</button>`
  - Style buttons with dark horror/forged-steel aesthetic, with Kick visually presented as inactive/placeholder.
  - Implement client-side one-shot fetch requesting `http://127.0.0.1:4323/roster` with an `AbortController` timeout of 75 seconds (exceeding the companion's bounded interactive stages sum) and user-facing status feedback in `#turn-status`.
  - Import Lock & Inflight Guard: Disable `#btn-import-discord` when wheel is spinning (`isSpinning`), shuffling (`isShuffling`), resource generation is active (`isGeneratingResources`), an outcome sequence is playing (`finalePhase !== 'playing'`), or an import request is already inflight (`isImportingDiscord`). Guard against concurrent import requests and race conditions during pending fetch.
  - User Decision Implementation: On successful import (`res.success === true` and members present), replace textarea content with imported roster and reload wheel state via `reloadFromInputs()`. On failure or empty roster, preserve existing textarea contents.
  - Member Preservation: Retain all returned members including bot accounts (`user.bot === true`) and duplicate display names without speculative filtering or deduplication, matching user authorization and Ruleta Asesina core slice allocation.
  - Display Name Sanitization & DOM Safety: Sanitize imported names by stripping carriage returns and newlines (`[\r\n]`), trimming whitespace, clamping name length to 32 characters, and filtering empty lines before populating textarea. DOM feedback uses safe text interpolation (`textContent`) and canvas text rendering (`fillText`).
- **Local Linux Companion Service (`scripts/discord-companion.ts`, `src/lib/discord-ipc.ts`)**:
  - Zero-dependency Bun script using standard `node:net` and native `fetch`.
  - Security & Network Binding: Strictly bind HTTP server to loopback (`127.0.0.1:4323`), never to `0.0.0.0` or external interfaces.
  - HTTP Server Configuration: Set `idleTimeout: 90` in `Bun.serve` to ensure Bun does not silently terminate HTTP connections while the companion awaits interactive Discord authorization (up to 60s).
  - Strict Origin Enforcement: Read `PERMITTED_WEB_ORIGIN` from environment (e.g. `http://localhost:4321` or remote web origin). Deny requests with missing, null, or untrusted `Origin` headers with HTTP 403 Forbidden. Respond with exact `Access-Control-Allow-Origin: <PERMITTED_WEB_ORIGIN>`, never wildcard `*`.
  - Private Network Access (PNA): Check `Access-Control-Request-Private-Network: true` on incoming preflights; respond with `Access-Control-Allow-Private-Network: true` only when Origin is permitted.
  - Configuration Lock: Read `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, and `PERMITTED_WEB_ORIGIN` strictly from process environment variables; no `.env` files created or modified. Secrets remain in memory and are never exposed over HTTP.
  - Protocol Consistency for `redirect_uri`: Pass `redirect_uri: 'http://127.0.0.1:4323'` consistently in the `AUTHORIZE` IPC command payload (`args: { client_id, scopes, redirect_uri }`), in the OAuth token exchange POST (`redirect_uri=http://127.0.0.1:4323`), and in setup documentation.
  - Discord IPC Wire Sequence: Scan Linux Unix domain socket paths (`$XDG_RUNTIME_DIR`, `/tmp`, Flatpak, Snap, Vesktop). Binary LE framing with 64 KB payload bounds. Bounded timeouts for socket connect (5s), handshake (5s), user authorization (60s), OAuth code exchange (10s), and roster query (5s). Clean socket teardown in all paths.
- **Automated Tests (`tests/`)**:
  - Unit tests for 8-byte LE IPC packet framing, chunk reassembly, and malformed/oversized payload bounds.
  - Unit tests for Linux Unix domain socket path resolution.
  - Mock Discord IPC server integration tests verifying handshake, authorization with consistent redirect URI, and roster queries.
  - Companion HTTP daemon tests verifying loopback binding, explicit permitted origin acceptance, PNA headers, Bun idleTimeout resilience, and negative security tests rejecting missing, null, and untrusted origins with 403 Forbidden.
  - Frontend import flow, import lock during `isSpinning`/`isGeneratingResources`/inflight import, and textarea replacement/preservation tests.
- **Operational Documentation (`docs/discord-companion-setup.md`)**:
  - Setup guide for Linux Discord Desktop, Developer Portal app creation, and personal PC execution using environment variables.
  - Accurately describe browser security context constraints without unqualified claims: browser handling of loopback fetches from remote origins depends on trustworthy-loopback / secure-context / Local Network Access (LNA) implementations across Chromium, Firefox, and WebKit.
  - Primary provisional workflow: direct-origin connection attempt from web browser to local loopback companion (`http://127.0.0.1:4323`), as authorized by the user for testing ("hazlo igual, yo lo pruebo").
  - Optional troubleshooting fallback: if direct remote-to-loopback is blocked by the user's specific browser policy, document localhost tunneling (e.g. SSH port forward) without asserting that this tunnel method was explicitly chosen or approved by the user. Explicitly note that if a localhost tunnel is used, both web port `4321` and existing TTS voice synthesis port `4322` must be forwarded (`ssh -NL 4321:localhost:4321 -NL 4322:localhost:4322 user@remote-host`) to prevent breaking voice synthesis (`src/lib/voice-server.ts`).
  - Strictly forbid documenting browser security flag bypasses (`chrome://flags`).
  - Clear operational separation between automated suite tests (mock servers) and physical hardware acceptance on the user's Linux PC.

### Exclusions
- No bot creation or server-side Discord Gateway connections.
- No continuous synchronization, WebSockets, or Server-Sent Events (SSE); one-shot import only on explicit button click.
- No audio capture, voice streaming, speaking indicators (`SPEAKING_START/STOP`), or avatar asset loading.
- No functional Kick integration; button remains an inactive visual placeholder.
- No modifications to roulette wheel physics, animation timing, audio synthesis, volume sliders, or background music.
- No storage or transmission of Discord client secrets across the network, into version control, or into repository `.env` files.
- No external npm packages or third-party RPC dependencies added to `package.json`.
- No documentation or instructions recommending disabling browser security flags (`chrome://flags`).
- No speculative filtering of Discord bots or deduplication of duplicate display names.

## Execution Scope
- Root: /home/j0k3r/projects/ruleta-asesina
- Allowed Paths:
  - /home/j0k3r/projects/ruleta-asesina/**
- Writable Paths:
  - /home/j0k3r/projects/ruleta-asesina/src/**
  - /home/j0k3r/projects/ruleta-asesina/scripts/**
  - /home/j0k3r/projects/ruleta-asesina/tests/**
  - /home/j0k3r/projects/ruleta-asesina/docs/**
- Allowed Bash:
  - bun test
  - bun test tests/discord-ipc.test.ts
  - bun test tests/discord-companion.test.ts
  - bun test tests/discord-import.test.ts
  - bun test tests/roulette.test.ts
  - bun run build
- Notes: Only src/**, scripts/**, tests/**, and docs/** are writable during apply. Zero new dependencies, no git commits, no service restarts, and no repository .env file creations authorized. Configuration is provided strictly via environment variables.

---

## Planned Workflow Items

### MINI-001: Empty Participants Initialization & Action Buttons Layout
- Contract:
  - In `src/pages/index.astro`, remove default participant names from `<textarea id="participants-input">`, initializing its value to empty (`""`).
  - In the victim control sidebar (`.sidebar-card .textarea-group`), insert two action buttons:
    - `<button type="button" class="btn-import-discord" id="btn-import-discord">🎧 Traer a los de la sala</button>`
    - `<button type="button" class="btn-import-kick" id="btn-import-kick" disabled title="Próximamente">🟢 Que vengan los de Kick</button>`
  - Style buttons with dark horror/forged-steel aesthetic, with Kick visually presented as inactive/placeholder.
  - Ensure empty state behaves correctly: canvas displays "SIN PARTICIPANTES EN LA RULETA", `#turn-status` instructs entering players, and spin/generate buttons remain disabled.
  - Manual text input continues to trigger `reloadFromInputs()` and build wheel slices.
- Acceptance:
  - Initial load shows empty textarea, zero wheel slices, and disabled spin controls.
  - `#btn-import-discord` is visible, enabled, and styled.
  - `#btn-import-kick` is visible, disabled, and non-functional.
  - Manually typing names immediately creates wheel slices and updates participant counters.
- Canonical sources:
  - `src/pages/index.astro:270-305`
  - `tests/roulette.test.ts`
- Validation:
  - `bun test tests/roulette.test.ts`
  - `bun run build`
- Depends on: None

### MINI-002: Zero-Dependency Discord IPC Codec, Linux Socket Discovery & Roster Query
- Contract:
  - Implement `src/lib/discord-ipc.ts` using Bun standard `node:net` and native `fetch` without external libraries.
  - Frame Codec:
    - `encodeFrame(opcode: number, payload: unknown): Uint8Array` packing 4-byte LE opcode + 4-byte LE JSON byte length + UTF-8 JSON.
    - `decodeFrames(buffer: Buffer): { frames: Array<{ opcode: number, payload: any }>, remainder: Buffer }` supporting fragmented TCP/IPC chunks, enforcing a 64 KB payload maximum bound to prevent memory exhaustion.
    - Opcode definitions: `0 = HANDSHAKE`, `1 = FRAME`, `2 = CLOSE`, `3 = PING`, `4 = PONG`.
  - Linux Socket Discovery:
    - Sequentially scan candidate socket paths for index `0..9`:
      1. `${XDG_RUNTIME_DIR}/discord-ipc-{i}`
      2. `/tmp/discord-ipc-{i}`
      3. `${XDG_RUNTIME_DIR}/snap.discord/discord-ipc-{i}` (Snap sandbox)
      4. `${XDG_RUNTIME_DIR}/app/com.discordapp.Discord/discord-ipc-{i}` (Flatpak sandbox)
      5. `${XDG_RUNTIME_DIR}/app/dev.vencord.Vesktop/discord-ipc-{i}` (Vesktop sandbox)
  - One-Shot Query Client (`fetchVoiceChannelRoster(options)`):
    - Connect to discovered Unix domain socket via `node:net` (connect timeout: 5s).
    - Perform `HANDSHAKE` with `client_id` (timeout: 5s).
    - Receive `READY` dispatch.
    - Send `AUTHORIZE` with scopes `['rpc', 'rpc.voice.read']`, `client_id`, and `redirect_uri: 'http://127.0.0.1:4323'` (timeout: 60s to accommodate desktop user approval modal).
    - Exchange OAuth code at `https://discord.com/api/v10/oauth2/token` using `client_id`, `client_secret`, and consistent `redirect_uri: 'http://127.0.0.1:4323'` (timeout: 10s).
    - Send `AUTHENTICATE` with `access_token` (timeout: 5s).
    - Send `GET_SELECTED_VOICE_CHANNEL` with `args: {}` (timeout: 5s).
    - Extract member roster:
      - Display name precedence: `nick || user.global_name || user.username`.
      - Name sanitization: strip `[\r\n]`, trim leading/trailing whitespace, clamp length to 32 characters, filter empty strings.
      - Member preservation: preserve all returned members without speculative filtering of bots (`user.bot === true`) or deduplication of duplicate display names (per user authorization and Ruleta Asesina slice model).
    - Cleanly close socket connection in `finally`; return `{ channelName: string, members: string[] }` or empty roster if not in voice (`data: null`).
- Acceptance:
  - Codec passes unit tests for encoding, single-frame decoding, partial-frame buffering, multi-frame packets, and rejection of payloads > 64 KB.
  - Socket scanner identifies valid Linux paths in priority order.
  - Wire sequence succeeds against mock Discord IPC Unix server in unit tests, verifying consistent `redirect_uri: 'http://127.0.0.1:4323'` in both `AUTHORIZE` and token exchange POST.
  - Display names are sanitized (newlines stripped, whitespace trimmed, length bounded), preserving bot accounts and duplicate names.
  - Cleanly handles socket disconnection, missing Discord process, authorization rejection, and unjoined voice state without hanging.
- Canonical sources:
  - `investigaciones/2026-10-17-2308-discord-voice-rpc/report.md` (Sections 1, 2, 5)
  - `investigaciones/2026-10-17-2308-discord-voice-rpc/sources.md` (S-001, S-004)
- Validation:
  - `bun test tests/discord-ipc.test.ts`
- Depends on: None

### MINI-003: Local Companion HTTP Daemon with Origin Enforcement & Loopback Binding
- Contract:
  - Implement `scripts/discord-companion.ts` as the companion process executed on the user's personal Linux PC.
  - Security & Network Binding:
    - Bind strictly to `127.0.0.1:4323` (loopback only, rejecting any non-loopback interface bind).
    - Configure Bun HTTP server with `idleTimeout: 90` to prevent Bun from silently terminating HTTP connections while the companion awaits interactive Discord authorization (up to 60s).
    - Read `PERMITTED_WEB_ORIGIN` from environment (e.g. `PERMITTED_WEB_ORIGIN="http://localhost:4321"` or remote web origin).
    - Origin Enforcement: Inspect incoming `Origin` header on all HTTP requests (`OPTIONS`, `GET /roster`, `GET /health`).
      - If `Origin` is missing, `null`, or does not equal `PERMITTED_WEB_ORIGIN`: reject immediately with HTTP 403 Forbidden (`{ error: 'Origin not allowed' }`).
      - If `Origin === PERMITTED_WEB_ORIGIN`: return `Access-Control-Allow-Origin: <PERMITTED_WEB_ORIGIN>`, `Access-Control-Allow-Methods: GET, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`. Never emit wildcard `*`.
    - Private Network Access (PNA): Check `Access-Control-Request-Private-Network: true` on preflights; respond with `Access-Control-Allow-Private-Network: true` only for the permitted origin.
  - Credentials & Configuration:
    - Read `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET` strictly from process environment variables. No `.env` file reading or writing.
    - Fail fast with explanatory terminal output if credentials or `PERMITTED_WEB_ORIGIN` are not configured.
  - Endpoints:
    - `GET /health` -> `{ status: 'ok', port: 4323 }` (status 200 for permitted origin, 403 otherwise).
    - `OPTIONS /roster` -> 204 No Content with CORS and PNA headers for permitted origin, 403 otherwise.
    - `GET /roster` -> invokes one-shot IPC query:
      - In voice channel: `{ success: true, channelName: string, members: string[] }` (status 200).
      - Not in voice: `{ success: false, code: 'NOT_IN_VOICE', message: 'No estás en un canal de voz en Discord Desktop.' }` (status 200).
      - Discord Desktop not running: `{ success: false, code: 'DISCORD_NOT_RUNNING', message: 'No se detectó Discord Desktop en ejecución.' }` (status 200).
      - OAuth rejected or invalid secret: `{ success: false, code: 'AUTH_FAILED', message: 'Fallo de autenticación con Discord.' }` (status 200).
      - IPC timeout or internal failure: `{ success: false, code: 'IPC_ERROR', message: 'Error de comunicación con Discord IPC.' }` (status 200).
  - Graceful shutdown handling on `SIGINT` and `SIGTERM`.
- Acceptance:
  - Daemon binds only to `127.0.0.1:4323`.
  - Negative security tests pass: requests with missing `Origin`, `Origin: null`, or untrusted `Origin: http://evil.com` return HTTP 403.
  - Positive security test: request with matching `Origin` returns HTTP 200/204 with exact `Access-Control-Allow-Origin: <PERMITTED_WEB_ORIGIN>`.
  - PNA preflight returns status 204 with `Access-Control-Allow-Private-Network: true`.
  - `Bun.serve` keeps connection alive without premature idle cancellation during simulated 60s authorization delay.
  - `GET /roster` returns expected JSON formats for connected and error states.
  - Client secret and tokens are kept in memory on personal PC and never returned in HTTP responses.
- Canonical sources:
  - `src/lib/voice-server.ts:46-51`
  - `investigaciones/2026-10-17-2308-discord-voice-rpc/report.md:3, 5`
- Validation:
  - `bun test tests/discord-companion.test.ts`
- Depends on: MINI-002

### MINI-004: Frontend Import Flow, Import Lock & Roster Population Integration
- Contract:
  - Wire `#btn-import-discord` in `src/pages/index.astro`:
    - Import Lock: Disable button and ignore clicks when `isSpinning === true`, `isShuffling === true`, `isGeneratingResources === true`, `finalePhase !== 'playing'`, or an import is already pending (`isImportingDiscord === true`).
    - Inflight & Race Protection: Set `isImportingDiscord = true`, disable `#btn-import-discord`, disable `participantsInput`, and show loading text in `#turn-status` and on the button (`⏳ Esperando autorización en Discord Desktop (hasta 60s)...`). Disallow overlapping requests.
    - Execute `fetch('http://127.0.0.1:4323/roster', { method: 'GET', mode: 'cors', signal: AbortSignal.timeout(75000) })` (75s timeout to safely exceed the sum of bounded companion stages: 5s connect + 5s handshake + 60s user approval + 10s OAuth + 5s query).
    - If `res.success === true`:
      - If `members.length === 0`: display warning in `#turn-status` (`⚠️ La sala "${res.channelName}" no tiene participantes para importar.`) and preserve existing textarea contents.
      - If `members.length > 0`:
        - Replace `participantsInput.value` with `res.members.join('\n')`.
        - Call `reloadFromInputs()`, recalculating wheel slices and updating roster lists.
        - Display success in `#turn-status` (`🎧 Se importaron ${members.length} participantes de "${res.channelName}". Presioná GENERAR RECURSOS para girar.`).
    - If `res.success === false`:
      - Display returned `res.message` in `#turn-status` without modifying existing textarea contents.
    - If fetch fails (companion offline, origin denied 403, or network timeout):
      - Display clear guidance in `#turn-status`: `⚠️ No se pudo conectar con el asistente local (http://127.0.0.1:4323). Verificá que el script complementario esté corriendo en tu PC y que el origen web esté autorizado.`
      - Preserve existing textarea contents without modification.
    - In `finally`: set `isImportingDiscord = false`, restore button state, re-enable `participantsInput` unless wheel is busy, and call `renderUI()`.
  - Manual text edits after import continue to trigger `reloadFromInputs()` and rebuild wheel slices.
  - Existing audio volume controls, speech synthesis, and murder modals remain unmodified.
- Acceptance:
  - Import button is disabled while wheel is spinning (`isSpinning`), shuffling (`isShuffling`), generating (`isGeneratingResources`), during endgame (`finalePhase !== 'playing'`), or while import is in progress (`isImportingDiscord`).
  - Concurrent clicks during inflight fetch are ignored.
  - Successful import completely replaces textarea content with sanitized roster (including bots and duplicates) and rebuilds wheel slices.
  - Failed import preserves existing textarea contents and displays clear diagnostics.
  - User can edit, add, or remove names manually after import.
  - 75s abort timeout prevents premature client cancellation during the 60s interactive desktop authorization stage.
- Canonical sources:
  - `src/pages/index.astro:600-750, 1005, 1332, 1368`
  - `tests/roulette.test.ts`
- Validation:
  - `bun test tests/discord-import.test.ts`
  - `bun run build`
- Depends on: MINI-001, MINI-003

### MINI-005: Operational Setup Guide & Real-PC Linux Acceptance Protocol
- Contract:
  - Create `docs/discord-companion-setup.md` documenting setup and verification for the user's Linux PC:
    1. Register Application on `https://discord.com/developers/applications`:
       - Name application (e.g., "Ruleta Companion").
       - In OAuth2 > General, add Redirect URI: `http://127.0.0.1:4323`.
       - Copy Client ID and Client Secret.
    2. Add personal Discord user as App Tester / Application Owner.
    3. Start companion daemon on personal Linux PC using environment variables (no `.env` file):
       ```bash
       DISCORD_CLIENT_ID="<ID>" DISCORD_CLIENT_SECRET="<SECRET>" PERMITTED_WEB_ORIGIN="https://remote-ruleta-host" bun scripts/discord-companion.ts
       ```
    4. Web Access Architecture & Browser Security:
       - Document browser security context realities accurately: modern browsers enforce Private Network Access (PNA) and secure context checks; whether a remote web origin can reach `http://127.0.0.1:4323` depends on the browser engine's trustworthy loopback and PNA implementation.
       - Primary provisional flow: direct fetch from the remote web application to the local companion (`PERMITTED_WEB_ORIGIN="https://remote-ruleta-host"`), as authorized by the user for testing ("hazlo igual, yo lo pruebo").
       - Optional troubleshooting fallback: if direct remote-to-loopback is blocked by the user's specific browser policy, configure an SSH port forward or local tunnel to access both the web app and TTS on loopback:
         ```bash
         ssh -NL 4321:localhost:4321 -NL 4322:localhost:4322 user@remote-server
         ```
         Explicitly note that port `4322` must be forwarded alongside web port `4321` so that the existing TTS voice synthesis service (`src/lib/voice-server.ts`) continues working seamlessly in loopback mode.
       - Explicitly note that the tunnel is an optional troubleshooting path, not an asserted architecture choice approved by the user.
       - Strictly forbid documenting browser security flag bypasses (`chrome://flags`).
    5. Real-PC Linux Verification Protocol:
       - Open Discord Desktop on Linux and join a voice channel with at least one member.
       - Load Ruleta Asesina in browser.
       - Click "Traer a los de la sala".
       - Approve one-time desktop authorization popup in Discord Desktop within 60s.
       - Confirm roster replaces textarea and updates wheel slices.
    6. Verification Delineation:
       - Clearly state that automated test suites (`bun test`) verify protocol mechanics, codec, companion security, timeouts, and frontend state management using mock servers.
       - Physical Linux PC verification with live Discord Desktop and browser loopback access is explicitly pending and owned by the user.
- Acceptance:
  - Documentation provides complete Linux terminal commands and configuration without creating `.env` files.
  - Explains browser security context realities without unqualified claims, and provides direct provisional workflow plus optional dual-port (4321 + 4322) localhost tunnel troubleshooting.
  - Does not claim user approved tunnel choice as mandated architecture.
  - Clearly delineates automated mock test coverage from manual personal PC hardware acceptance.
- Canonical sources:
  - `investigaciones/2026-10-17-2308-discord-voice-rpc/report.md` (Sections 1, 3, 5)
  - `investigaciones/2026-10-17-2308-discord-voice-rpc/sources.md` (S-001, S-004)
  - `src/lib/voice-server.ts`
- Validation:
  - Markdown structural and link integrity check of documentation file.
- Depends on: MINI-003, MINI-004

---

## Risks & Constraints

1. **Browser Security Contexts (PNA & Mixed Content)**:
   - Description: Browser behavior when fetching plain HTTP loopback (`http://127.0.0.1:4323`) from a remote web origin depends on browser engine implementations of trustworthy loopback, secure contexts, and Private Network Access (PNA). Some browsers allow loopback access with PNA headers (`Access-Control-Allow-Private-Network: true`), while others restrict remote-to-private requests.
   - Mitigation: The prototype implements the direct connection flow with full PNA headers and explicit `PERMITTED_WEB_ORIGIN`. Documentation provides an optional localhost tunnel troubleshooting fallback (forwarding web 4321 and TTS 4322) without disabling browser security flags (`chrome://flags`), without asserting the tunnel was user-mandated.
2. **Discord Developer Portal Scope Whitelisting**:
   - Constraint: Scopes `rpc` and `rpc.voice.read` are partner-gated for arbitrary public users, returning error `5000: invalid_scope` if unauthorized.
   - Mitigation: Fully supported for the Application Owner and up to 50 registered App Testers. User registers their own Discord application and runs the companion locally.
3. **Interactive Authorization & Connection Timeouts**:
   - Risk: Discord Desktop displays an interactive approval modal on first authorization. If either the frontend or the companion HTTP server times out prematurely, authorization is aborted.
   - Mitigation: Frontend `AbortController` timeout configured to 75s (exceeding the sum of bounded companion stages: 5s connect + 5s handshake + 60s user approval + 10s OAuth + 5s query). Companion `Bun.serve` sets `idleTimeout: 90` to prevent silent socket termination during user interaction.
4. **Credential Protection & Config Lock**:
   - Constraint: `DISCORD_CLIENT_SECRET` must never be stored in repository files, committed to Git, or exposed in HTTP responses. It is supplied exclusively on the personal PC via process environment variables. No repository `.env` files may be created or edited.
5. **No External Dependencies**:
   - Constraint: Zero npm packages added to `package.json`. Socket framing, HTTP serving, and Discord OAuth REST calls rely exclusively on Bun's built-in `node:net` and native `fetch`.
6. **One-Shot Sync Boundary & Import Lock**:
   - Constraint: No continuous sync, WebSockets, or speaking event streams. Import triggers once per button click and is locked during active spins (`isSpinning`), shuffling (`isShuffling`), resource generation (`isGeneratingResources`), and outcome sequences (`finalePhase !== 'playing'`), with inflight race guards (`isImportingDiscord`).
7. **Verification Scope & Live Discord Acceptance**:
   - Constraint: Automated test suites verify protocol framing, error handling, CORS/PNA headers, and DOM state using mock servers. Live Discord Desktop acceptance on the user's Linux PC is explicitly pending and owned by the user per their instruction ("hazlo igual, yo lo pruebo"). Automated verification makes no claim of live-Discord hardware validation.

---

## Open Decisions
- None. (All prior open items are resolved by user authorization: remote web access architecture is implemented as the authorized provisional direct flow with user-owned PC testing; bots and duplicate display names are preserved without speculative manipulation; tunnel choice is documented only as optional troubleshooting, not asserted as user-approved).

---

## Next Permitted Action
- 02-apply implements MINI-001 through MINI-005 within Execution Scope.
