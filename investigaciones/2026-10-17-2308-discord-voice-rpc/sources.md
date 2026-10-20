# Sources

## Source Index

### S-001: Discord Developer Documentation: RPC over IPC Specification
- Family: PRIMARY
- URL or locator: `https://raw.githubusercontent.com/discord/discord-api-docs/main/developers/topics/rpc.mdx` (also published at `https://discord.com/developers/docs/topics/rpc`)
- Date/version: 2026-05-05 (commits through PR #8246, #8264, #8334, #8340)
- Access method: curl inspection of official `discord/discord-api-docs` Git repository
- Used for: Current IPC handshake, opcode definitions, binary framing, command payloads (`GET_CHANNEL`, `GET_SELECTED_VOICE_CHANNEL`, `SUBSCRIBE`), event schemas (`VOICE_CHANNEL_SELECT`, `VOICE_STATE_CREATE`, `VOICE_STATE_UPDATE`, `VOICE_STATE_DELETE`), and OS IPC socket paths.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Authoritative primary documentation directly from Discord. Confirmed that Discord updated and expanded IPC documentation in April–May 2026, officially documenting the 8-byte framing and removing legacy "private beta" warnings.

### S-002: Discord Developer Documentation: OAuth2 Scopes
- Family: PRIMARY
- URL or locator: `https://raw.githubusercontent.com/discord/discord-api-docs/main/developers/topics/oauth2.mdx` (also published at `https://discord.com/developers/docs/topics/oauth2`)
- Date/version: 2026-05-05
- Access method: curl inspection of official `discord/discord-api-docs` Git repository
- Used for: Scope definitions (`rpc`, `rpc.voice.read`, `rpc.voice.write`), whitelist restrictions, and partner approval constraints.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Confirms that `rpc` and `rpc.voice.read` are marked "only available to approved partners" for public distribution, but governed by the 50-tester whitelist during development/private use.

### S-003: Discord API Docs GitHub Issue #5750 ("Unable to log in through RPC API")
- Family: PRIMARY
- URL or locator: `https://github.com/discord/discord-api-docs/issues/5750`
- Date/version: 2022-12-14 to 2022-12-15
- Access method: GitHub REST API / discussion inspection
- Used for: Discord ToS / developer access stance regarding the `rpc` and `rpc.voice.read` scopes for unapproved apps; verification of developer and 50-tester access rules; confirmation by Discord staff ("night").
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: When Discord accidentally broke unapproved app access to `rpc` in December 2022, Discord staff officially acknowledged the regression and restored access for app owners and registered testers.

### S-004: @xhayper/discord-rpc TypeScript Library
- Family: IMPLEMENTATION
- URL or locator: `https://github.com/xhayper/discord-rpc` / `https://raw.githubusercontent.com/xhayper/discord-rpc/main/src/transport/IPC.ts`
- Date/version: v1.5.1 (published 2026-09-24)
- Access method: npm registry inspection and raw GitHub source review of `src/Client.ts` and `src/transport/IPC.ts`
- Used for: Modern Node.js/Bun TypeScript implementation of Discord IPC socket discovery, 8-byte LE packet framing, heartbeat ping/pong loop, Flatpak/Snap socket paths, and OAuth token exchanges.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Active modern fork of `discordjs/RPC` with active 2026 maintenance. Provides exact precedent for cross-platform IPC socket handling in TypeScript.

### S-005: discordjs/RPC (discord-rpc npm package)
- Family: IMPLEMENTATION
- URL or locator: `https://github.com/discordjs/RPC` / `https://raw.githubusercontent.com/discordjs/RPC/master/src/client.js`
- Date/version: v4.0.1 (last published June 2021, repo last updated August 2024)
- Access method: raw GitHub source review of `src/client.js` and `src/constants.js`
- Used for: Historical reference of RPCCommands enum, RPCEvents enum, `getChannel()`, `selectVoiceChannel()`, and `authorize()` / `authenticate()` flow.
- Usefulness: SUPPORTING
- Confidence impact: MEDIUM
- Notes: Historical standard JavaScript client library. Unmaintained since 2021–2024, but confirms foundational command names and event structures.

### S-006: Dec.DiscordIPC C# RPC Wrapper
- Family: IMPLEMENTATION
- URL or locator: `https://github.com/dcdeepesh/DiscordIPC`
- Date/version: Master branch (maintained through mid-2024)
- Access method: raw GitHub source review of `DiscordIPC/Commands/GetSelectedVoiceChannelCommand.cs`, `DiscordIPC/Commands/GetChannelCommand.cs`, and `DiscordIPC/Events/VoiceChannelSelectEvent.cs`
- Used for: Verification of `GET_SELECTED_VOICE_CHANNEL` data shape (inheriting from `GetChannelCommand.Data`) and `VOICE_CHANNEL_SELECT` event parameters.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Proves that `GET_SELECTED_VOICE_CHANNEL` returns the exact same data structure as `GET_CHANNEL` without requiring a channel ID argument.

### S-007: Doge Discord Desktop Voice Overlay Project
- Family: IMPLEMENTATION
- URL or locator: `https://github.com/dcdeepesh/Doge` (specifically `IPCHandler/IPCAuthorizationHandler.cs`, `IPCHandler/IPCEventTranslator.cs`, `IPCHandler/SpeakerDto.cs`)
- Date/version: Master branch (2022–2024)
- Access method: raw GitHub source review of `IPCHandler`
- Used for: Concrete real-world implementation demonstrating real-time voice channel tracking, `voice_states` enumeration, member voice state lifecycle events (`VOICE_STATE_CREATE`, `VOICE_STATE_UPDATE`, `VOICE_STATE_DELETE`), speaking indicators (`SPEAKING_START`, `SPEAKING_STOP`), and the manual whitelisting requirement for non-owner users.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Demonstrates identical operational requirements to the user's goal: reading voice channel member rosters and speaking status without a server-side bot.

### S-008: Voice Channel Grabber for OBS StreamKit
- Family: IMPLEMENTATION
- URL or locator: `https://github.com/dichternebel/voice-channel-grabber` (specifically `Program.cs`, `OAuth2.cs`)
- Date/version: 2023–2024
- Access method: raw GitHub source review of `Program.cs` and `OAuth2.cs`
- Used for: Demonstrating that StreamKit / OBS overlay synchronization uses local Discord RPC to read `GET_SELECTED_VOICE_CHANNEL` and `VOICE_CHANNEL_SELECT`, requiring the user to have their own private Discord App or be on the app tester list.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Validates that third-party streamer tools use this exact pattern to avoid needing bot invites or guild admin permissions.

### S-009: Local Workspace Service: src/lib/voice-server.ts
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/projects/ruleta-asesina/src/lib/voice-server.ts`
- Date/version: Current repository workspace
- Access method: Direct file read
- Used for: Architectural style alignment; demonstrating how a local Bun HTTP server runs alongside the Astro frontend on port 4322 to serve local client assets and process local requests.
- Usefulness: SUPPORTING
- Confidence impact: HIGH
- Notes: Confirms Bun runtime environment, HTTP serving patterns, and architectural precedent for running a companion daemon on localhost.
