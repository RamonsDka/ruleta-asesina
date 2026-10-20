# Sources

## Source Index

### S-001: Kick Developer Documentation - Welcome & API Roadmap
- Family: PRIMARY
- URL or locator: https://docs.kick.com/readme.md
- Date/version: 2025/2026 (Changelog up to Dec 2025)
- Access method: curl via bash
- Used for: Key Findings, Executive Summary, Architecture Context
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Documentación oficial de entrada de Kick Dev. Detalla el estado de la API pública y el repositorio oficial en GitHub (`KickEngineering/KickDevDocs`).

### S-002: Kick Developer Documentation - App Setup & Developer Portal
- Family: PRIMARY
- URL or locator: https://docs.kick.com/getting-started/kick-apps-setup.md
- Date/version: 2025/2026
- Access method: curl via bash
- Used for: Key Findings (Sección 2: Registro de Aplicaciones)
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Establece los prerrequisitos para registrar apps: cuenta en Kick, activación obligatoria de 2FA y configuración del portal de desarrollador en `kick.com/settings/developer`.

### S-003: Kick Developer Documentation - OAuth 2.1 Authorization Code Flow & PKCE
- Family: PRIMARY
- URL or locator: https://docs.kick.com/getting-started/generating-tokens-oauth2-flow.md
- Date/version: 2025/2026
- Access method: curl via bash
- Used for: Key Findings (Sección 1: Endpoints OAuth2, PKCE y Next.js 127.0.0.1 bug)
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Especifica los endpoints exactos de `https://id.kick.com`: `/oauth/authorize`, `/oauth/token`, `/oauth/revoke`, `/oauth/token/introspect`. Confirma la obligatoriedad de PKCE con método `S256` y documenta el bug de Next.js que reescribe `127.0.0.1` a `localhost`.

### S-004: Kick Developer Documentation - Scopes Reference
- Family: PRIMARY
- URL or locator: https://docs.kick.com/getting-started/scopes.md
- Date/version: 2025/2026
- Access method: curl via bash
- Used for: Key Findings (Sección 3: Lista de Ámbitos y ausencia de `chat:read`)
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Lista exhaustiva de los 13 ámbitos oficiales autorizados para tokens de usuario y aplicación. Confirma que no existe ámbito `chat:read`; la lectura se gestiona mediante `events:subscribe`.

### S-005: Kick Developer Documentation - Chat API Reference (OpenAPI 3.1.1)
- Family: PRIMARY
- URL or locator: https://docs.kick.com/apis/chat.md
- Date/version: 2025/2026 (OpenAPI spec 3.1.1)
- Access method: curl via bash
- Used for: Key Findings (Sección 4: Endpoints de Chat), Executive Summary
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Define únicamente `POST /public/v1/chat` y `DELETE /public/v1/chat/{message_id}`. No expone ningún método `GET` para obtener mensajes o miembros del chat.

### S-006: Kick Developer Documentation - Channels API Reference (OpenAPI 3.1.1)
- Family: PRIMARY
- URL or locator: https://docs.kick.com/apis/channels.md
- Date/version: 2025/2026
- Access method: curl via bash
- Used for: Key Findings (Sección 4: Datos de Canal y `viewer_count`)
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: `GET /public/v1/channels` devuelve información del canal y de la transmisión en vivo (`stream`). Incluye el campo numérico escalar `viewer_count`, pero ningún listado de identidades de espectadores o participantes.

### S-007: Kick Developer Documentation - Users API Reference (OpenAPI 3.1.1)
- Family: PRIMARY
- URL or locator: https://docs.kick.com/apis/users.md
- Date/version: 2025/2026
- Access method: curl via bash
- Used for: Key Findings (Sección 4: Consulta de Usuarios)
- Usefulness: SUPPORTING
- Confidence impact: HIGH
- Notes: `GET /public/v1/users` solo permite consultar perfiles pasando explícitamente los IDs de usuario (`?id=...`) o el perfil del token autenticado. No permite listar participantes de canales.

### S-008: Kick Developer Documentation - Events API & Webhook Subscriptions
- Family: PRIMARY
- URL or locator: https://docs.kick.com/events/introduction.md y https://docs.kick.com/events/subscribe-to-events.md
- Date/version: 2025/2026
- Access method: curl via bash
- Used for: Key Findings (Sección 5: Webhooks de Chat, límites de suscripción)
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Especifica que el método de transporte de eventos oficial es exclusivamente `"webhook"`. Indica explícitamente que las URLs localhost no son admitidas y que se requiere una dirección pública HTTPS. Define el límite de 1.000 suscripciones para `chat.message.sent` en apps no verificadas.

### S-009: Kick Developer Documentation - Webhook Payloads & Event Types
- Family: PRIMARY
- URL or locator: https://docs.kick.com/events/event-types.md
- Date/version: 2025/2026
- Access method: curl via bash
- Used for: Key Findings (Sección 5: Payload de `chat.message.sent`)
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Detalla la estructura del payload para `chat.message.sent` v1. Confirma que solo contiene el emisor (`sender.user_id`, `sender.username`, `sender.identity.badges`) del mensaje puntual enviado, sin información de presencia global.

### S-010: KickDevDocs GitHub Issue #103 - Endpoint for Getting Current Chatters
- Family: PRIMARY
- URL or locator: https://github.com/KickEngineering/KickDevDocs/issues/103
- Date/version: 2025-11-17
- Access method: GitHub API via bash
- Used for: Key Findings (Sección 4: Rechazo oficial de lista de chatters), Recommendation
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Evidencia definitiva. Solicitud directa de la comunidad para crear `GET /channels/chatters` o `GET /chatters`. Cerrada por el mantenedor oficial de Kick (`zachingle-easygo`) con la resolución de que no está en la hoja de ruta de Kick.

### S-011: KickDevDocs GitHub Issue #370 - Access to Chatters, Followers, Subscribers Data
- Family: COMMUNITY
- URL or locator: https://github.com/KickEngineering/KickDevDocs/issues/370
- Date/version: 2026-06-16
- Access method: GitHub API via bash
- Used for: Key Findings (Sección 4), Evidence Review, Alternatives Considered
- Usefulness: SUPPORTING
- Confidence impact: HIGH
- Notes: Desarrolladores de herramientas de sorteos y fidelidad solicitan paridad con Twitch (`GET /chatters`). Se confirma la inexistencia de lista de participantes pasivos y la necesidad de basarse únicamente en webhooks de mensajes enviados.

### S-012: KickDevDocs GitHub Issue #311 - Rate Limits Are Missing From Documentation
- Family: PRIMARY
- URL or locator: https://github.com/KickEngineering/KickDevDocs/issues/311
- Date/version: 2025-12-16
- Access method: GitHub API via bash
- Used for: Key Findings (Sección 6: Falta de cuotas públicas)
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: El mantenedor oficial `jehanzebkhan` confirma formalmente que Kick no expondrá información de cuotas de rate limits para la API pública en esta etapa.

### S-013: KickDevDocs GitHub Discussion #36 & Issue #413 - PKCE and Client Secret Requirements
- Family: COMMUNITY
- URL or locator: https://github.com/KickEngineering/KickDevDocs/discussions/36 y https://github.com/KickEngineering/KickDevDocs/issues/413
- Date/version: 2025 / 2026
- Access method: GitHub API via bash
- Used for: Key Findings (Sección 1: Imposibilidad de clientes públicos puros)
- Usefulness: SUPPORTING
- Confidence impact: HIGH
- Notes: Confirma que la implementación OAuth 2.1 de Kick exige obligatoriamente `client_secret` en `/oauth/token` junto a `code_verifier`, impidiendo el uso seguro en clientes de frontend puros sin un backend o companion que custodie el secreto.

### S-014: KickDevDocs GitHub Discussion #37 & Issue #357 - Webhook vs WebSocket Events
- Family: COMMUNITY
- URL or locator: https://github.com/KickEngineering/KickDevDocs/discussions/37 y https://github.com/KickEngineering/KickDevDocs/issues/357
- Date/version: 2026-05-05
- Access method: GitHub API via bash
- Used for: Key Findings (Sección 5: Inexistencia de WebSockets oficiales)
- Usefulness: SUPPORTING
- Confidence impact: HIGH
- Notes: Se confirma que Kick no ofrece transporte WebSocket oficial para eventos de desarrollador; la propuesta comunitaria para integrar sockets fue cerrada y los eventos dependen de servidores webhook intermediarios.

### S-015: Ruleta Asesina Architecture Reference - Discord Companion & IPC
- Family: IMPLEMENTATION
- URL or locator: local:/home/j0k3r/ruleta-asesina/scripts/discord-companion.ts, /src/lib/discord-ipc.ts, /docs/discord-companion-setup.md
- Date/version: 2026-10-18
- Access method: read tool
- Used for: Contexto de diseño arquitectónico comparativo
- Usefulness: CONTEXT
- Confidence impact: HIGH
- Notes: Documenta el patrón de referencia local utilizado para Discord: loopback bind (`127.0.0.1:4323`), RPC IPC directo a la aplicación de escritorio y consulta puntual `GET_SELECTED_VOICE_CHANNEL`.

### S-016: Kick Internal/Community API Analysis - Pusher Chatroom & REST API v2
- Family: IMPLEMENTATION
- URL or locator: https://kick.com/api/v2/channels/{slug}/chatroom, https://github.com/nglmercer/kick-wss, https://github.com/zSoulweaver/kient
- Date/version: 2026-10-18
- Access method: curl via bash & GitHub tree inspection
- Used for: Alternatives Considered (Alternativa 3: Sockets no oficiales), Trade-offs and Risks
- Usefulness: CONTRADICTORY
- Confidence impact: MEDIUM
- Notes: El clúster Pusher de la web de Kick (`ws-us2.pusher.com`, canal `chatrooms.<id>.v2`) solo emite eventos de mensajes entrantes. No utiliza canales de presencia de Pusher (`presence-*`), por lo que tampoco existe un censo de usuarios por vía no oficial. Además, las llamadas a `api/v2` sufren bloqueo frecuente por Cloudflare Bot Management.
