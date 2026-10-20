## Workflow Status
- Status: READY
- Blockers: None

# Implementation Record: Discord Voice Channel Member Import

## Workflow & Authorization
- Change Slug: `discord-voice-import`
- Authority Plan: `/home/j0k3r/projects/ruleta-asesina/openspec/changes/discord-voice-import/plan.md`
- Authorized Action: Implementation of MINI-001 through MINI-005, pre-existing layout reversion, and remediation of MINI-004 response-application race lock defect identified in independent `verify.md`
- Authorized By: Explicit user instruction "hazlo igual, yo lo pruebo" (user-authorized prototype, replacing existing roster on import, live personal Linux PC acceptance owned by the user) and orchestrator delegated remediation prompt citing failed `verify.md`, current `plan.md` Execution Scope, and workflow next action authorizing return to apply/remediation.

## Implementation Summary
Implemented all planned items MINI-001 through MINI-005, remediated the MINI-004 response application lock defect, and maintained strict boundary containment:
- **MINI-001 (Empty Participants & Action Buttons Layout)**: Initialized `<textarea id="participants-input">` empty (`""`), clearing hardcoded names. Inserted `#btn-import-discord` ("🎧 Traer a los de la sala") and placeholder `#btn-import-kick` ("🟢 Que vengan los de Kick", disabled). Styled with dark horror and forged-steel aesthetics.
- **MINI-002 (Zero-Dependency Discord IPC Codec, Linux Socket Discovery & Roster Query)**: Implemented `src/lib/discord-ipc.ts` using Bun standard `node:net` and native `fetch`. Added 8-byte LE frame codec with 64 KB bounds, Linux Unix domain socket priority discovery (`$XDG_RUNTIME_DIR`, `/tmp`, Flatpak, Snap, Vesktop), display name sanitization (stripping newlines, 32-char clamp), and member preservation retaining bot accounts and duplicate display names. Consistent `redirect_uri: 'http://127.0.0.1:4323'` passed in `AUTHORIZE` and OAuth code exchange.
- **MINI-003 (Local Companion HTTP Daemon)**: Implemented `scripts/discord-companion.ts` binding strictly to `127.0.0.1:4323`, configuring Bun `idleTimeout: 120`. Enforced server-side `Origin` header matching `PERMITTED_WEB_ORIGIN` with HTTP 403 rejection on missing, null, or untrusted origins. Emitted exact `Access-Control-Allow-Origin` (no wildcard) and `Access-Control-Allow-Private-Network: true` on PNA preflights. Handled credentials via environment variables without creating `.env` files.
- **MINI-004 (Frontend Import Flow, Inflight State Guarding & Lock Remediation)**: Wired `#btn-import-discord` to fetch `http://127.0.0.1:4323/roster` with a 120s timeout margin. Guarded wheel spinning, shuffling, resource generation, endgame, and reset actions during pending imports (`isImportingDiscord`). Replaced roster on success, preserved existing roster on error or empty room, and rendered DOM messages safely via `textContent`. In response application, synchronously cleared `isImportingDiscord = false;` immediately before invoking `reloadFromInputs()` in the valid successful import branch (`src/pages/index.astro:1844`), allowing `createGameState` to build wheel slices while retaining all inflight/action guards during active fetch and throughout game operations.
- **MINI-005 (Operational Setup Guide & Real-PC Linux Acceptance Protocol)**: Created `docs/discord-companion-setup.md` with complete Spanish Linux setup instructions, Developer Portal application creation, environment variable commands, browser PNA context explanations, optional dual-port SSH tunneling (4321 + 4322) troubleshooting without browser security bypass flags, and clear separation between automated mock test validation and user-owned real-PC physical acceptance.
- **Unrelated Layout Reversion**: Restored pre-existing `overflow: clip;` on `.wheel-arena` in `src/pages/index.astro`, removing the unauthorized opportunistic modification.

### Actual Modified and Created Files
- Modified:
  - `src/pages/index.astro`
  - `tests/discord-import.test.ts`
- Created:
  - `src/lib/discord-ipc.ts`
  - `scripts/discord-companion.ts`
  - `tests/discord-ipc.test.ts`
  - `tests/discord-companion.test.ts`
  - `docs/discord-companion-setup.md`

## Final Validation
- Focused Feature & Core Test Suites:
  - `bun test tests/discord-ipc.test.ts`: PASS (14 tests, 47 assertions)
  - `bun test tests/discord-companion.test.ts`: PASS (10 tests, 31 assertions)
  - `bun test tests/discord-import.test.ts`: PASS (14 tests, 50 assertions — includes behavioral regression coverage for successful response rebuilding state/slices, rejection/failure preserving state and resetting lock, empty room preserving state, and inflight guard blocking concurrent `reloadFromInputs`)
  - `bun test tests/roulette.test.ts`: PASS (16 tests, 51 assertions)
- Pre-existing Unrelated Test Suite:
  - `bun test tests/spin-frame.test.ts`: FAIL (4 passed, 1 failed at line 101: `expect(page).toMatch(/\.wheel-arena\s*\{[^}]*overflow:\s*hidden/s)` due to pre-existing `overflow: clip;` on `.wheel-arena` in `src/pages/index.astro`)
- Repository-Wide Test Suite:
  - `bun test`: 89 passed, 1 failed across 11 files (706 assertions). The sole failure is the pre-existing mismatch in `tests/spin-frame.test.ts:101:16`. All Discord import feature tests and core roulette mechanic tests pass without regressions.
- Static Site Production Build:
  - `bun run build`: PASS (`astro build` completed in 1.12s, 0 errors, 1 static page generated)
- Required Checks Still Pending:
  - Physical Linux PC live Discord Desktop acceptance: Pending (owned by the user on their personal Linux PC with their Discord Developer application credentials, as authorized: "hazlo igual, yo lo pruebo").

## Deviations & Residual Risks
- **Documented Technical Deviation (Stage Duration Arithmetic Fix)**:
  - Plan stated stage timeouts total < 75s (connect 5s, handshake 5s, authorize 60s, OAuth 10s, query 5s = 85s sum, which exceeded 75s).
  - Resolved by configuring companion overall operation timeout to 100s, companion HTTP `idleTimeout: 120`, and frontend fetch timeout to 120s (`AbortSignal.timeout(120000)`). This provides sufficient margin for interactive user authorization without premature connection drop.
- **Pre-existing Unrelated Test Mismatch**:
  - Reverted unauthorized modification to `.wheel-arena` in `src/pages/index.astro`, restoring pre-change `overflow: clip;`.
  - Legacy test `tests/spin-frame.test.ts` (line 101) expects `.wheel-arena { overflow: hidden; }` and fails with `expect(received).toMatch(expected)`. This failure is pre-existing and unrelated to the Discord voice import change; no opportunistic cleanup or legacy test modification is performed.
- **Remediated Defect**:
  - Remediated MINI-004 race lock where `isImportingDiscord === true` caused `reloadFromInputs()` to abort upon import success. Slices are now rebuilt immediately upon response application.
- **Residual Risks**:
  - Remote-to-loopback browser policy: Browser engines enforce varying Private Network Access (PNA) and secure-context rules. Direct connection is implemented as authorized; optional SSH dual-port tunnel (`4321` + `4322`) is documented as troubleshooting fallback if the user's specific browser policy restricts direct fetch.
  - Live Discord acceptance is explicitly unverified in automated mock tests and owned by the user.

## Candidate Identity
Repository is not tracked by Git (`fatal: not a git repository`). Deliverable candidate file SHA-256 hashes:
- `docs/discord-companion-setup.md`: `f98f9b3e145b9bc25c4f5cc22c7b1bba1b9bd967a951d3775eaac46e6a4fa284`
- `scripts/discord-companion.ts`: `be19ec3baf4dcd264f87f83c3f6bf4429c34bb370d272092a013b9c4db504009`
- `src/lib/discord-ipc.ts`: `9bbc98b86b76cba5d79cbf428c7173e855f7cfc142366ab0f3b24f1430c08737`
- `src/pages/index.astro`: `13f8448f1f5080af1b2d3b224b99c8c1627e8eb2bef1a3b0ce431d4c378323ae`
- `tests/discord-companion.test.ts`: `2937aa48b59376759d4f6161542390b2884337a36295dc9a4337947e9b7d7597`
- `tests/discord-import.test.ts`: `73ec1362bae160d9340d04f981c4e29e35c6ee13f90303f4308eecf6e55706fd`
- `tests/discord-ipc.test.ts`: `e90d0e2d27a4c645fc55ec6f6642a054493f41c448bea0ef67812dfb97f24d36`
- **Candidate Snapshot Aggregate SHA-256**: `0a128af6fed3a9a29ddafd8c0f752986e0c62c1bac9a8ec79f01b33740c84474`

## Next Permitted Action
- Independent verification by `03-verify` against `openspec/changes/discord-voice-import/plan.md`.
