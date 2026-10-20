# Discord Desktop Local RPC/IPC Voice Channel and Member Introspection

## Executive Summary

Using Discord Desktop's local Inter-Process Communication (IPC) socket to detect the user's active voice channel and list connected members in real time—without a bot and without guild administrative privileges—is **fully technically feasible and backed by stable protocol mechanics**. Discord Desktop natively implements the `GET_SELECTED_VOICE_CHANNEL` command and `VOICE_CHANNEL_SELECT` / `VOICE_STATE_CREATE` events over local named pipes (Windows) and Unix domain sockets (macOS/Linux), returning the complete roster of users (`voice_states`) in the user's current channel `[S-001]`, `[S-006]`, `[S-007]`.

However, the approach carries one primary operational caveat: **Discord gates the required OAuth2 scopes (`rpc` and `rpc.voice.read`) behind an application whitelist `[S-002]`, `[S-003]`**. While third-party partner verification has been closed for years, Discord officially permits unapproved applications to use these scopes provided the user running the application is either the **Application Owner** or one of up to **50 registered App Testers** in the Discord Developer Portal `[S-001]`, `[S-003]`. Consequently, this solution works smoothly for personal or closed-group use when the user registers their own free Discord Application (Client ID + Client Secret), but it cannot be deployed as a seamless zero-configuration binary for arbitrary public users without individual credential configuration.

## Research Question

How can Discord Desktop's local RPC/IPC protocol (client ID-based, as used for Rich Presence) be leveraged by a local Bun process to detect which voice channel the local user is connected to and retrieve connected members in real time without a bot, server-side Gateway connection, or guild admin rights? Is this pattern feasible and stable in 2025/2026?

## Recommendation or Answer

**Verdict: YES, with caveats.**

1. **Feasibility:** High. Discord Desktop's IPC server directly exposes `GET_SELECTED_VOICE_CHANNEL` and channel member state subscription events over a local OS socket `[S-001]`, `[S-007]`.
2. **Stability:** High. Discord refreshed and formally documented the RPC over IPC wire specification in April–May 2026 (`discord-api-docs` PR #8246, #8264) `[S-001]`, confirming that the 8-byte framing and IPC transport are supported, active APIs.
3. **Primary Caveat (Distribution & Auth):** Because public verification for the `rpc` and `rpc.voice.read` scopes is closed to non-partners, each user must register their own Discord Application at `discord.com/developers` to obtain a `clientId` and `clientSecret`, or the developer must manually register each user (up to 50 max) as an App Tester `[S-002]`, `[S-003]`, `[S-007]`, `[S-008]`.
4. **Implementation Path:** Follow the architectural pattern of `src/lib/voice-server.ts` `[S-009]` by running a companion Bun service that speaks the 8-byte framed IPC protocol via `node:net` (or through the maintained `@xhayper/discord-rpc` TypeScript library `[S-004]`), handles the local OAuth2 token exchange, and broadcasts voice roster updates to the Astro frontend via Server-Sent Events (SSE) or local HTTP polling.

---

## Key Findings

### 1. IPC Handshake and Authentication Wire Flow (2025/2026)

Discord IPC operates over local OS stream sockets using a binary 8-byte Little-Endian frame header followed by a UTF-8 JSON payload `[S-001]`, `[S-004]`:

- **Header Structure:**
  - Bytes 0–3 (`uint32le`): Opcode (`0 = HANDSHAKE`, `1 = FRAME`, `2 = CLOSE`, `3 = PING`, `4 = PONG`).
  - Bytes 4–7 (`uint32le`): Length of JSON payload in bytes.
  - Bytes 8+: UTF-8 encoded JSON string.

- **Step 1: Handshake (Client -> Discord)**
  - Sent immediately upon establishing socket connection:
    - Opcode: `0` (`HANDSHAKE`)
    - Payload: `{"v": 1, "client_id": "<CLIENT_ID>"}`
  - Discord returns Opcode `1` (`FRAME`) with `{"cmd": "DISPATCH", "evt": "READY", "data": {"v": 1, "config": {...}, "user": {...}}}`.

- **Step 2: Authorization (Client -> Discord)**
  - Request user authorization:
    - Opcode: `1` (`FRAME`)
    - Payload: `{"cmd": "AUTHORIZE", "args": {"client_id": "<CLIENT_ID>", "scopes": ["rpc", "rpc.voice.read"]}, "nonce": "<UUID>"}`
  - Discord Desktop pops up a native authorization modal asking the user to approve the application.
  - Upon user confirmation, Discord returns:
    - Opcode: `1` (`FRAME`)
    - Payload: `{"cmd": "AUTHORIZE", "data": {"code": "<OAUTH2_CODE>"}, "nonce": "<UUID>"}`.
  - *Headless bypass option:* If the user provides a `client_secret`, a preliminary HTTP POST to `https://discord.com/api/oauth2/token/rpc` returns an `rpc_token`. Passing `"rpc_token": "<rpc_token>"` inside `args` allows bypassing the modal for the app owner/registered testers `[S-001]`, `[S-005]`.

- **Step 3: OAuth2 Code Exchange (Client -> Discord HTTP API)**
  - The local Bun process performs a standard OAuth2 token POST to `https://discord.com/api/v10/oauth2/token` `[S-001]`, `[S-008]`:
    - Headers: `Content-Type: application/x-www-form-urlencoded`
    - Body: `client_id=<CLIENT_ID>&client_secret=<CLIENT_SECRET>&grant_type=authorization_code&code=<OAUTH2_CODE>&redirect_uri=<REDIRECT_URI>`
  - Discord returns JSON: `{"access_token": "...", "token_type": "Bearer", "expires_in": 604800, "refresh_token": "...", "scope": "rpc rpc.voice.read"}`.

- **Step 4: Authentication (Client -> Discord)**
  - Send the access token back over the IPC socket:
    - Opcode: `1` (`FRAME`)
    - Payload: `{"cmd": "AUTHENTICATE", "args": {"access_token": "<ACCESS_TOKEN>"}, "nonce": "<UUID>"}`
  - Discord returns:
    - Opcode: `1` (`FRAME`)
    - Payload: `{"cmd": "AUTHENTICATE", "data": {"user": {...}, "scopes": ["rpc", "rpc.voice.read"], "expires": "...", "application": {...}}, "nonce": "<UUID>"}`.

The socket session is now authenticated and permitted to execute voice inspection commands and receive push events.

---

### 2. `GET_CHANNEL` and `GET_SELECTED_VOICE_CHANNEL` Capabilities

- **Command Behavior:**
  - `GET_SELECTED_VOICE_CHANNEL` requires no arguments (`args: {}`) and retrieves the voice channel the local user is currently occupying `[S-001]`, `[S-006]`. If the user is not in a voice channel, it returns `data: null`.
  - `GET_CHANNEL` accepts `args: {"channel_id": "<channel_id>"}`.
- **Roster & Voice States:**
  - Both commands return a Channel object containing the `voice_states` array `[S-001]`.
  - Each item in `voice_states` contains `[S-001]`, `[S-007]`:
    - `user`: `{ id, username, discriminator, avatar, bot, global_name }`
    - `nick`: Server-specific nickname (or null if none)
    - `voice_state`: `{ mute, deaf, self_mute, self_deaf, suppress }`
    - `volume`: Local client volume level (0–200)
    - `mute`: Local mute state
    - `pan`: `{ left, right }` audio positioning
- **Arbitrary Channel Limitation:**
  - Discord RPC explicitly restricts channel inspection: `GET_CHANNEL` only succeeds for channels **"the client is in"** `[S-001]`. Attempting to query an arbitrary voice channel on the server that the user has not joined returns RPC error `4005 INVALID_CHANNEL` or `4006 INVALID_PERMISSIONS`.
  - For the channel the user is currently connected to, it returns the complete, accurate member list.
- **Required Scopes:** Both `rpc` and `rpc.voice.read` are required `[S-002]`, `[S-007]`.

---

### 3. Real-Time Events: `VOICE_CHANNEL_SELECT` and `VOICE_STATE_*`

The naming mentioned in initial hypotheses (`SELECTED_VOICE_CHANNEL_UPDATE`) does not exist in the Discord RPC protocol. The official event names and mechanics are `[S-001]`, `[S-005]`, `[S-007]`:

| Event Name | Subscription Args | Dispatched Payload Data | Purpose |
| :--- | :--- | :--- | :--- |
| `VOICE_CHANNEL_SELECT` | `{}` | `{"channel_id": "<id> \| null", "guild_id": "<id> \| null"}` | Fires when the user connects to, disconnects from (`channel_id: null`), or switches voice channels. |
| `VOICE_STATE_CREATE` | `{"channel_id": "<id>"}` | `{ voice_state, user, nick, volume, mute, pan }` | Fires when another user joins the monitored voice channel. |
| `VOICE_STATE_UPDATE` | `{"channel_id": "<id>"}` | `{ voice_state, user, nick, volume, mute, pan }` | Fires when a user in the channel mutes, deafens, or updates state. |
| `VOICE_STATE_DELETE` | `{"channel_id": "<id>"}` | `{"user": {"id": "..."}, "voice_state": null}` | Fires when a member leaves the monitored voice channel. |
| `SPEAKING_START` | `{"channel_id": "<id>"}` | `{"user_id": "<id>"}` | Fires when a member starts talking in the channel. |
| `SPEAKING_STOP` | `{"channel_id": "<id>"}` | `{"user_id": "<id>"}` | Fires when a member stops talking. |

**Recommended Subscription Pattern `[S-007]`:**
1. Subscribe to `VOICE_CHANNEL_SELECT` globally.
2. Call `GET_SELECTED_VOICE_CHANNEL` initially to detect existing voice state.
3. When `VOICE_CHANNEL_SELECT` emits a new `channel_id`:
   - Fetch initial roster via `GET_SELECTED_VOICE_CHANNEL`.
   - Subscribe to `VOICE_STATE_CREATE`, `VOICE_STATE_UPDATE`, and `VOICE_STATE_DELETE` targeting that `channel_id`.
4. When `channel_id` transitions to `null` (user left voice):
   - Unsubscribe from channel-specific voice state events and clear the active roster in memory.

This eliminates polling entirely, providing immediate, zero-latency reactive roster updates.

---

### 4. Rate Limits, Discord ToS Stance, and Ecosystem Libraries

- **Rate Limits:**
  - Local IPC commands: Discord Desktop enforces an internal client rate limit of approximately 10–30 commands per minute. Exceeding this returns RPC error `5011 RATE_LIMITED` or opcode 2 `4002 RATELIMITED` `[S-001]`, `[S-005]`. Using event subscriptions completely avoids polling and eliminates rate-limit risk.
  - REST OAuth endpoint: Standard 5 requests/5 seconds per route on `discord.com/api/v10/oauth2/token`, but this is only hit once during initialization or token refresh.
- **Discord Terms of Service Stance:**
  - Local Discord RPC is **not self-botting**. It is an official, client-level integration mechanism designed for native desktop software, overlays, and games `[S-001]`.
  - It does not extract user tokens, modify Discord client files, or connect directly to the user Gateway.
  - **The Gating Restriction:** Discord reserves the `rpc` and `rpc.voice.read` scopes for "approved partners" `[S-002]`, but explicitly maintains an active developer exception: any developer owning an application or listed on its 50-person App Tester whitelist can authorize these scopes on their personal client without restriction `[S-001]`, `[S-003]`. Attempting to authorize an unapproved app with a non-whitelisted account results in `OAuth2 Error: invalid_scope` (code 5000) `[S-003]`.
- **Ecosystem Libraries (2025/2026 Status):**
  - `@xhayper/discord-rpc` (v1.5.1, released Sept 2026): **Active & Recommended.** Modern TypeScript fork of `discordjs/RPC`. Handles cross-platform socket discovery, modern `@discordjs/rest`, and event subscriptions `[S-004]`.
  - `discord-rpc` / `discordjs/RPC` (v4.0.1, npm release 2021): **Legacy/Stale.** The original Discord.js library; unmaintained since 2021–2024 `[S-005]`.
  - `Dec.DiscordIPC` (C#): Comprehensive implementation used by tools like `Doge` and `Voice Channel Grabber`; currently in maintenance mode `[S-006]`, `[S-007]`.
  - `arrpc`: Open-source mock RPC server, useful for development or headless testing `[S-004]`.

---

### 5. OS-Specific IPC Transport Details

Discord creates sequential sockets numbered 0 through 9 (`discord-ipc-0` ... `discord-ipc-9`) `[S-001]`, `[S-004]`:

| OS Platform | Transport Type | Path Pattern | Discovery Order |
| :--- | :--- | :--- | :--- |
| **Windows** | Named Pipe | `\\?\pipe\discord-ipc-{0..9}` | Scan pipes 0 through 9 until connection succeeds. |
| **macOS / Linux** | Unix Domain Socket | `${DIR}/discord-ipc-{0..9}` | Scan directory in priority order: `XDG_RUNTIME_DIR` -> `TMPDIR` -> `TMP` -> `TEMP` -> `/tmp`. |
| **Linux Sandboxes** | Unix Domain Socket | `${XDG_RUNTIME_DIR}/snap.discord/discord-ipc-{0..9}`<br/>`${XDG_RUNTIME_DIR}/app/com.discordapp.Discord/discord-ipc-{0..9}`<br/>`${XDG_RUNTIME_DIR}/app/dev.vencord.Vesktop/discord-ipc-{0..9}` | Flatpak and Snap isolate socket directories into subfolders `[S-004]`. |

**Runtime Handling in Bun:**
Bun's standard `node:net` module transparently connects to both Windows named pipes and Unix domain sockets using the identical API call `net.createConnection(path)` `[S-004]`. No native compilation or C++ modules are required.

*Open Question for User PC:* Because the target user's operating system (Windows vs Linux vs macOS) is unspecified in the prompt, the code must implement the standard cross-platform search loop (testing `\\?\pipe\` on `win32` and `getTempDir()` on `linux`/`darwin`).

---

### 6. Instability and Breaking Changes History

1. **WebSocket Deprecation:** The old local WebSocket server (`127.0.0.1:6463–6472`) was deprecated and locked to legacy private beta participants `[S-001]`. IPC is now the only supported transport for native applications.
2. **December 2022 Whitelist Incident:** In December 2022, a backend Discord change broke `rpc` authorization for unapproved applications (`invalid_scope`, Issue #5750). Discord engineering confirmed this was a regression and deployed a fix within 24 hours, re-affirming that application owners and their 50 registered testers have authorized access `[S-003]`.
3. **Official Documentation Formalization (April–May 2026):** In early 2026, Discord merged PR #8246 and PR #8264 into `discord-api-docs`, officially publishing the IPC packet binary framing, opcode table, and event definitions `[S-001]`. This confirms the IPC protocol is not being phased out, but rather solidified as an active native interface alongside the Discord Social SDK.
4. **Lifecycle Disconnections:** When Discord Desktop restarts or the machine resumes from sleep, the IPC pipe closes. The client must handle socket close events and poll for reconnection `[S-004]`, `[S-008]`.

---

## Evidence Review

| Category | Claim / Finding | Supporting Sources | Confidence | Limitations & Disagreements |
| :--- | :--- | :--- | :--- | :--- |
| **Protocol** | Handshake uses Opcode 0; commands and events use Opcode 1 framed by an 8-byte LE header. | `[S-001]`, `[S-004]` | HIGH | None. Verified in official docs and current libraries. |
| **Data Output** | `GET_SELECTED_VOICE_CHANNEL` returns `voice_states` containing full member roster, nicknames, and mute states. | `[S-001]`, `[S-006]`, `[S-007]` | HIGH | User must currently be in the voice channel; cannot query unjoined channels. |
| **Real-time** | `VOICE_CHANNEL_SELECT` and `VOICE_STATE_CREATE/UPDATE/DELETE` provide real-time updates without polling. | `[S-001]`, `[S-006]`, `[S-007]` | HIGH | There is no event named `SELECTED_VOICE_CHANNEL_UPDATE`; `VOICE_CHANNEL_SELECT` is the official name. |
| **Access Gate** | `rpc` and `rpc.voice.read` scopes work only for App Owners and up to 50 registered App Testers. | `[S-001]`, `[S-002]`, `[S-003]`, `[S-007]`, `[S-008]` | HIGH | General public distribution requires each user to input their own Client ID/Secret. |
| **ToS Stance** | Local IPC RPC does not violate ToS or count as self-botting. | `[S-001]`, `[S-003]` | HIGH | Does not use user token or scrape Gateway; uses official Discord Desktop IPC. |
| **Transport** | Windows uses named pipes; Unix uses domain sockets in temp directories. | `[S-001]`, `[S-004]` | HIGH | Sandboxed Linux installs (Flatpak/Snap) use nested socket directories. |

---

## Trade-offs and Risks

### Trade-offs
- **Zero Bot Footprint vs User Setup:** Avoids needing guild administrator permissions or inviting a bot, but requires the end user to create a free Discord Application and paste the `clientId` and `clientSecret` into a local configuration file once.
- **Local IPC Speed vs Desktop Dependency:** Near-zero latency with no internet bandwidth overhead, but only works when the Discord Desktop client is running on the same PC (does not detect mobile or browser-only Discord usage).
- **Channel Isolation:** Can only inspect the voice channel the local user is actively connected to; cannot inspect other server channels.

### Risks
- **Discord Client Restarts:** If Discord restarts or crashes, the local Bun process must gracefully reconnect to the newly created socket pipe (pipes 0–9) and re-authenticate using the cached refresh token.
- **Scope Depreciation Risk:** While Discord officially re-documented RPC over IPC in 2026 `[S-001]`, Discord could theoretically restrict developer tester access in future major client revisions.

---

## Alternatives Considered

1. **Server-Side Discord Bot (Gateway Connection):**
   - *Pros:* Standard Discord API; public distribution without user setup; can read all voice channels.
   - *Cons:* Strictly rejected by project constraints (user does not own the server and cannot invite bots).
2. **Self-Botting / User Token Automation:**
   - *Pros:* Works without Discord Desktop running.
   - *Cons:* Explicitly violates Discord Terms of Service and Developer Policy. Results in immediate account suspension or termination. Completely disqualified.
3. **StreamKit Overlay Scraping / Webview:**
   - *Pros:* Uses StreamKit's public overlay URL `https://streamkit.discord.com/overlay/voice/...` `[S-008]`.
   - *Cons:* Still requires discovering the active `guild_id` and `channel_id` first, which brings back the exact same requirement for Discord RPC `[S-008]`.

---

## Unknowns and Limits

- **User Host Operating System:** Whether the primary development and production machine is Windows, macOS, or Linux is unknown from context. The Bun server must support both named pipes (`\\?\pipe\discord-ipc-*`) and Unix domain sockets (`/run/user/...` or `/tmp/...`).
- **Headless Mode Preferences:** Whether the user wants a one-time native Discord approval popup on startup, or prefers entering `clientSecret` to execute headless authorization via `rpc_token`.

---

## Recommended Next Actions

1. **Register Discord Application:**
   - The user visits `discord.com/developers/applications`, creates an application (e.g., "Ruleta Voice Companion"), notes the `Application ID` (Client ID) and `Client Secret`, and adds `http://127.0.0.1:4323/callback` (or `http://localhost`) under OAuth2 Redirects.
2. **Implement Bun IPC Service (`src/lib/discord-ipc-server.ts`):**
   - Follow the pattern established in `src/lib/voice-server.ts` `[S-009]`.
   - Use `@xhayper/discord-rpc` `[S-004]` or a compact native Bun `node:net` client implementing the 8-byte LE header parser.
   - Request scopes `['rpc', 'rpc.voice.read']`.
3. **Expose Local REST/SSE Endpoint for Frontend:**
   - Expose `GET /discord/voice-state` returning the current connected channel and member list `[{ id, name, nick, avatarUrl, mute, isSpeaking }]`.
   - Provide Server-Sent Events (SSE) streaming `VOICE_CHANNEL_SELECT`, `VOICE_STATE_CREATE/UPDATE/DELETE`, and `SPEAKING_START/STOP` directly to the Astro landing page.
