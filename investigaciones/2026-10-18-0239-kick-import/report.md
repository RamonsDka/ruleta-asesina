# Investigación: Viabilidad Técnica de Importación de Participantes desde Kick.com mediante API Pública OAuth2

## Executive Summary

La implementación de una función de importación "one-click" de participantes activos del chat de Kick.com —análoga al asistente local de Discord Voice (`scripts/discord-companion.ts`) `[S-015]`, donde una consulta puntual obtiene la lista instantánea de miembros presentes— **NO es factible actualmente mediante la API pública oficial de Kick**.

La API pública de Kick (`api.kick.com`), documentada oficialmente en `docs.kick.com` `[S-001]`, carece por completo de endpoints REST para obtener una instantánea (*snapshot*) o censo de los espectadores (*viewers*) o usuarios presentes en la sala de chat (*chatters*) `[S-005]`, `[S-006]`. Esta ausencia es una decisión deliberada de arquitectura de Kick: la solicitud formal para un endpoint `GET /channels/chatters` (Issue oficial #103 de `KickEngineering/KickDevDocs`) fue rechazada y cerrada por los mantenedores oficiales de Kick con la confirmación expresa de que **no forma parte de su hoja de ruta** `[S-010]`.

A nivel de tiempo real, la API pública oficial de Kick **no ofrece WebSockets de eventos** `[S-008]`, `[S-014]`. Su única superficie oficial para observar actividad de chat son los **Webhooks HTTP** mediante el evento `chat.message.sent` `[S-008]`, `[S-009]`. Esto implica que un sistema externo solo puede enterarse de la presencia de un usuario si dicho usuario **envía activamente un mensaje de texto** mientras un servidor público con HTTPS está escuchando los webhooks. Los espectadores silenciosos (*lurkers*) o usuarios que no hayan escrito en una ventana temporal previa son totalmente invisibles para la API oficial.

En consecuencia, el objetivo de "traer a la gente de Kick" requiere una decisión de producto sobre si cambiar la mecánica (por ejemplo, a una dinámica interactiva donde los usuarios deben escribir una palabra clave en el chat dentro de una ventana de tiempo para ser registrados vía webhooks o sockets) o posponer la integración hasta que la plataforma provea soporte de presencia.

---

## Research Question

¿Existe en la API pública oficial OAuth2 de Kick.com (`id.kick.com` / `api.kick.com`) un mecanismo o endpoint para obtener la lista de usuarios activos o presentes en el chat en vivo de un canal determinado para una funcionalidad de importación tipo *companion*? ¿Cuáles son los endpoints exactos de OAuth2, ámbitos (*scopes*), limitaciones de registro, cuotas de tráfico (*rate limits*) y la viabilidad técnica real de integración?

---

## Recommendation or Answer

**Veredicto: BLOQUEADO (Falta de superficie de API oficial para censo de chatters)**

1. **Inexistencia de Endpoint de Chatters/Viewers:** No existe ningún endpoint oficial en Kick para consultar quién está en el chat o viendo la transmisión `[S-005]`, `[S-006]`, `[S-010]`. El único dato disponible sobre audiencia es un contador escalar numérico (`viewer_count`) dentro de `GET /public/v1/channels` y `GET /public/v2/livestreams` `[S-006]`.
2. **Naturaleza del Flujo de Eventos:** El único mecanismo oficial para recibir nombres de usuarios en el chat es suscribirse al webhook `chat.message.sent` `[S-008]`, `[S-009]`. Esto **no es un censo de sala**, sino un flujo de eventos reactivo: solo reporta el autor de un mensaje en el instante en que lo publica.
3. **Requisito de Infraestructura Pública para Webhooks:** A diferencia de un asistente local puro en loopback (`127.0.0.1`), los webhooks de Kick exigen una URL accesible públicamente por HTTPS en Internet `[S-008]`. No pueden ser recibidos directamente en la máquina local del usuario sin un túnel inverso (Cloudflare Tunnel, ngrok) o un servidor intermedio en la nube.
4. **Requisitos OAuth2 y Restricción de Secret:** El servidor OAuth2 de Kick (`id.kick.com`) requiere obligatoriamente `client_secret` incluso utilizando PKCE (`authorization_code` con `code_verifier`) `[S-003]`, `[S-013]`. No existe soporte para clientes públicos nativos sin secreto.
5. **Recomendación:** No iniciar desarrollo de código bajo la premisa de "snapshot instantáneo". Debe definirse primero a nivel de producto si se acepta una mecánica basada en recolección temporal de mensajes de chat vía webhooks o si la funcionalidad debe permanecer bloqueada.

---

## Key Findings

### 1. Detalles del Flujo OAuth 2.1 Oficial de Kick

Kick implementa formalmente la especificación OAuth 2.1 con obligatoriedad de PKCE (*Proof Key for Code Exchange*) con método `S256` `[S-003]`.

- **Servidor de Identidad / Auth Host:** `https://id.kick.com` `[S-003]`
- **Servidor de API Pública:** `https://api.kick.com` `[S-001]`, `[S-005]`
- **Endpoint de Autorización:** `GET https://id.kick.com/oauth/authorize`
  - Parámetros requeridos:
    - `response_type=code`
    - `client_id`: ID público de la aplicación creada en Kick.
    - `redirect_uri`: URI de redirección registrada idéntica a la configuración.
    - `scope`: Lista de ámbitos separados por espacio (ej. `user:read channel:read events:subscribe`).
    - `code_challenge`: Hash SHA-256 codificado en Base64-URL del `code_verifier`.
    - `code_challenge_method=S256`
    - `state`: Cadena aleatoria de protección CSRF (actualmente obligatoria según la documentación oficial).
- **Endpoint de Intercambio de Token:** `POST https://id.kick.com/oauth/token`
  - Encabezado: `Content-Type: application/x-www-form-urlencoded`
  - Cuerpo (`grant_type=authorization_code`):
    - `grant_type=authorization_code`
    - `client_id`: ID de la aplicación.
    - `client_secret`: Secreto de la aplicación (**obligatorio** `[S-003]`, `[S-013]`).
    - `redirect_uri`: La misma URI de redirección del paso anterior.
    - `code_verifier`: Secreto PKCE original en texto plano.
    - `code`: Código devuelto en el callback.
  - Respuesta HTTP 200:
    ```json
    {
      "access_token": "...",
      "token_type": "Bearer",
      "refresh_token": "...",
      "expires_in": 7200,
      "scope": "..."
    }
    ```
- **Endpoint de Renovación:** `POST https://id.kick.com/oauth/token` con `grant_type=refresh_token`, `client_id`, `client_secret` y `refresh_token` `[S-003]`.
- **Endpoint de Revocación:** `POST https://id.kick.com/oauth/revoke?token=...` `[S-003]`.
- **Endpoint de Introspección:** `POST https://id.kick.com/oauth/token/introspect` (con encabezado `Authorization: Bearer <token>`) `[S-003]`.

### 2. Proceso de Registro de Aplicaciones y Peculiaridad de `127.0.0.1`

El registro de aplicaciones se realiza manualmente desde la web de Kick `[S-002]`:
1. El usuario debe tener cuenta en Kick y **activar obligatoriamente autenticación de dos factores (2FA)** en su perfil `[S-002]`.
2. Acceder a `Configuración de la cuenta` -> pestaña **Developer** (`https://kick.com/settings/developer`).
3. Crear aplicación especificando Nombre y `Redirect URL`.
4. El portal genera un par `Client ID` y `Client Secret`.

#### Bug Oficial Documentado con `127.0.0.1` (Next.js Rewrite Bug)
La documentación oficial de Kick documenta explícitamente un defecto de comportamiento en su frontend (desarrollado con Next.js) `[S-003]`:
- Next.js reescribe automáticamente la primera ocurrencia de `127.0.0.1` en la URL por `localhost`.
- Si la aplicación registra `http://127.0.0.1:4323/callback` y redirige allí, la comparación de `redirect_uri` falla con error 400.
- **Solución oficial documentada `[S-003]`:**
  - Opción A (recomendada): Registrar directamente `http://localhost:<puerto>/callback` en lugar de `127.0.0.1`.
  - Opción B (parámetro de sacrificio): Enviar un parámetro dummy antes de `redirect_uri`, por ejemplo: `?redirect=127.0.0.1&redirect_uri=http://127.0.0.1:4323/callback`. Next.js modificará el parámetro dummy y dejará intacto el segundo.

### 3. Ámbitos Oficiales (*Scopes*) Disponibles

La lista exhaustiva de ámbitos oficiales de Kick en 2026 es la siguiente `[S-004]`:

| Ámbito | Descripción Oficial | Relevancia para Chat / Import |
| :--- | :--- | :--- |
| `user:read` | Ver perfil del usuario autenticado (ID, nombre, avatar). | Contextual |
| `channel:read` | Ver metadata del canal (descripción, categoría, slug). | Contextual |
| `channel:write` | Actualizar título/categoría de la transmisión. | Innecesario |
| `chat:write` | Enviar mensajes al chat en nombre del usuario o bot. | Innecesario para lectura |
| `events:subscribe` | **Suscribirse a eventos de canales (mensajes de chat, follows, subs).** | **Obligatorio para Webhooks de chat** |
| `moderation:ban` | Banear/desbanear usuarios en el canal. | Innecesario |
| `moderation:chat_message:manage` | Borrar mensajes del chat. | Innecesario |
| `channel:rewards:read` / `:write` | Gestionar puntos y recompensas del canal. | Innecesario |
| `streamkey:read` | Obtener URL y clave RTMP de transmisión. | Innecesario |
| `kicks:read` | Consultar tablas de clasificación de donaciones Kicks. | Innecesario |
| `ads:read` / `:write` | Leer/programar cortes publicitarios. | Innecesario |

**Hallazgo Crítico:** No existe un ámbito `chat:read`. La recepción de mensajes de chat depende exclusivamente del ámbito `events:subscribe` `[S-004]`, `[S-008]`.

### 4. Ausencia Total de Endpoint de Censo (*Chatters Snapshot*)

Se analizó la especificación OpenAPI 3.1.1 completa provista en `docs.kick.com` `[S-005]`, `[S-006]`, `[S-007]`:

- Endpoints bajo `/public/v1/chat`:
  - `POST /public/v1/chat`: Únicamente envía mensajes (como usuario o bot) `[S-005]`.
  - `DELETE /public/v1/chat/{message_id}`: Borra un mensaje específico `[S-005]`.
  - **No existe `GET /public/v1/chat` ni `GET /public/v1/chat/messages`** `[S-005]`.
- Endpoints bajo `/public/v1/channels`:
  - `GET /public/v1/channels`: Devuelve descripción, banner, estado de suscripciones y el objeto `stream` con `viewer_count` (entero). **No devuelve usuarios ni listas de espectadores** `[S-006]`.
- Endpoints bajo `/public/v1/users`:
  - `GET /public/v1/users`: Requiere suministrar explícitamente los IDs de usuario (`?id=123&id=456`) para consultar sus perfiles; no lista usuarios de ningún canal `[S-007]`.

#### Confirmación Oficial de Rechazo (GitHub Issue #103)
En el repositorio oficial de ingeniería de Kick (`KickEngineering/KickDevDocs`), se solicitó formalmente la creación del endpoint:
> *Issue #103: "Endpoint for Getting Current Chatters" — `GET /channels/chatters` para permitir a aplicaciones determinar qué chatters están presentes en el chat en el momento actual `[S-010]`.*

Respuesta del mantenedor de Kick (`zachingle-easygo`, 2025-11-17) `[S-010]`:
> *"Hi @ChrisHelmsC, Thanks for the suggestion. We understand the use case for retrieving current chatters in a live channel but this isn't on our roadmap. We'll be closing this issue until further notice."*

El ticket fue cerrado sin planes de implementación. Asimismo, en el Issue #370 ("API Request: Access to Chatters, Followers, Subscribers, VIPs & Moderators Data"), la comunidad y los mantenedores volvieron a confirmar que no existe equivalente a la lista de chatters `[S-011]`.

### 5. Mecanismo de Eventos de Chat Oficial: Webhooks Exclusivos

La API oficial maneja tiempo real únicamente a través de Webhooks HTTP `[S-008]`:
- Para recibir eventos de chat se debe enviar un `POST /public/v1/events/subscriptions` con `{"name": "chat.message.sent", "version": 1}` y `method: "webhook"` `[S-008]`.
- El payload recibido en el webhook contiene el mensaje y el emisor `[S-009]`:
  ```json
  {
    "message_id": "...",
    "broadcaster": { "user_id": 12345, "username": "streamer" },
    "sender": {
      "user_id": 98765,
      "username": "usuario_en_chat",
      "identity": { "badges": [...] }
    },
    "content": "Hola chat",
    "created_at": "2025-01-14T16:08:06Z"
  }
  ```
- **Limitación operativa:** Este evento solo se emite cuando alguien presiona Enter y manda un mensaje. No existe evento de "usuario entra a la sala" ni "usuario viendo".
- **Limitación de conectividad:** La URL de webhook debe estar en un servidor público con HTTPS válido; no se puede configurar `http://127.0.0.1` ni `localhost` directamente en Kick Developer Settings `[S-008]`.

### 6. Cuotas de Tráfico (*Rate Limits*) y Límites de Aplicación

- **Falta de Transparencia Oficial:** Kick oculta deliberadamente sus límites de peticiones por minuto. Ante el reclamo en el Issue #311 ("Rate Limits Are Missing From Documentation"), el mantenedor oficial `jehanzebkhan` respondió textualmente: *"Sorry we won't be exposing rate limits information at this moment"* `[S-012]`.
- **Límites de Webhook Subscriptions:**
  - Aplicaciones no verificadas: Máximo **1.000 suscripciones** activas para el evento `chat.message.sent` `[S-008]`.
  - Aplicaciones verificadas: Hasta 10.000 suscripciones `[S-008]`.
- **Límites de Contenido de Chat:** Máximo 500 caracteres grafemas y 2048 bytes UTF-8 por mensaje en `POST /public/v1/chat` `[S-005]`.

---

## Evidence Review

| ID de Fuente | Naturaleza de la Fuente | Aspecto Evaluado | Hallazgo Concreto | Nivel de Confianza |
| :--- | :--- | :--- | :--- | :--- |
| `[S-003]` | PRIMARY (Docs oficiales) | OAuth 2.1 & PKCE | `id.kick.com` maneja autorizaciones y tokens. Requiere PKCE (`S256`) + `client_secret` en `/oauth/token`. | **ALTA** |
| `[S-004]` | PRIMARY (Docs oficiales) | Ámbitos de API | 13 ámbitos oficiales. No existe `chat:read`. La lectura de chat está bajo `events:subscribe`. | **ALTA** |
| `[S-005]` | PRIMARY (Docs OpenAPI) | Endpoints de Chat | Solo existen `POST /public/v1/chat` y `DELETE /public/v1/chat/{message_id}`. No hay lectura REST. | **ALTA** |
| `[S-006]` | PRIMARY (Docs OpenAPI) | Endpoints Canales | `GET /public/v1/channels` devuelve `viewer_count` escalar, no lista de personas ni identidades. | **ALTA** |
| `[S-008]` | PRIMARY (Docs oficiales) | Sistema de Eventos | Solo admite `method: "webhook"`. Requiere endpoint público accesible por HTTPS; no admite localhost. | **ALTA** |
| `[S-009]` | PRIMARY (Docs oficiales) | Payload de Mensajes | `chat.message.sent` contiene `sender.username` y `sender.user_id`. Solo se dispara al enviar mensaje. | **ALTA** |
| `[S-010]` | PRIMARY (Mantenedor Kick) | Petición GET Chatters | Issue #103 (`GET /channels/chatters`) cerrado formalmente por `zachingle-easygo` como fuera de roadmap. | **ALTA** |
| `[S-011]` | COMMUNITY / PRIMARY | Datos de Chatters | Issue #370 ratifica que Kick no provee lista de chatters ni estado de presencia de viewers. | **ALTA** |
| `[S-012]` | PRIMARY (Mantenedor Kick) | Cuotas de Rate Limit | Issue #311: Kick se niega a documentar cuotas públicas de rate limiting de su API. | **ALTA** |
| `[S-013]` | COMMUNITY / PRIMARY | Soporte Public Client | Discussion #36 e Issue #413 confirman que Kick obliga al uso de `client_secret` sin excepción para PKCE. | **ALTA** |
| `[S-014]` | COMMUNITY / PRIMARY | Eventos por WebSocket | Discussion #37 e Issue #357 confirman que la API oficial no tiene WebSockets de eventos públicos. | **ALTA** |
| `[S-016]` | IMPLEMENTATION / REVERSE | Socket Pusher no oficial | Sockets internos de Kick (`pusher.com`) son canales públicos sin presencia (`chatrooms.<id>.v2`). No hay lista de miembros. | **MEDIA** |

---

## Trade-offs and Risks

1. **Ruptura del Modelo de Experiencia de Usuario (UX):**
   - *En Discord:* El usuario hace clic en "🎧 Traer a los de la sala", el asistente local consulta el socket IPC de Discord Desktop y en 200 ms obtiene a todos los que están conectados al canal de voz sin que nadie tenga que interactuar.
   - *En Kick (con API oficial):* Es imposible replicar esto. Si no se puede consultar quién está en la sala, la única forma de "traer personas" es pedirle a la audiencia que escriba algo en el chat y acumular esos nombres en un búfer durante un intervalo de tiempo.
2. **Complejidad de Despliegue de Infraestructura:**
   - La arquitectura actual de `ruleta-asesina` opera como un sitio web Astro servido localmente o en hosting estático/Node, complementado por un script local loopback (`scripts/discord-companion.ts`) `[S-015]`.
   - Los webhooks de Kick requieren que exista un servidor con IP pública o dominio con certificado SSL/TLS válido para recibir las llamadas POST de `chat.message.sent`. No puede operar como un script 100% aislado en la máquina del usuario final sin herramientas de túnel adicionales.
3. **Fragilidad de Alternativas No Oficiales (Scraping / Pusher):**
   - Aunque la web de Kick utiliza un WebSocket de Pusher (`wss://ws-us2.pusher.com/app/32cbd69e4b950bf97679`) para mostrar el chat `[S-016]`, dicho canal es estrictamente un canal de mensajería (no es un Pusher Presence Channel). Por tanto, **tampoco provee un censo de usuarios conectados**, sino únicamente mensajes a medida que entran.
   - Además, las llamadas para resolver el ID de canal a través de la API privada (`kick.com/api/v2/channels/...`) están protegidas de forma agresiva por Cloudflare Bot Management (errores 1020/1015/1010). Su uso contradice la directiva explícita del usuario de apegarse a la API oficial OAuth2.

---

## Alternatives Considered

### Alternativa 1: Descartar censo instantáneo y cambiar a "Convocatoria Interactiva por Chat" (Roll Call / Chat Catching)
- **Mecánica:** La Ruleta inicia una ronda de reclutamiento (ej. 30 o 60 segundos). El streamer o la aplicación pide por pantalla: *"¡Escriban '!ruleta' o cualquier mensaje en el chat para entrar al sorteo!"*.
- **Implementación técnica:**
  - Una aplicación de backend suscribe un webhook de Kick `chat.message.sent` para el canal del streamer.
  - Cada mensaje recibido añade el `sender.username` a un conjunto único (`Set<string>`).
  - Al terminar los 60 segundos, se envía la lista consolidada de participantes al frontend de la Ruleta.
- **Ventaja:** Utiliza 100% la API oficial OAuth2 (`events:subscribe`) sin violar términos ni usar ingeniería inversa.
- **Desventaja:** Requiere servidor público con webhook y altera la dinámica del juego (los espectadores pasivos quedan fuera si no escriben).

### Alternativa 2: Importación de Seguidores o Suscriptores (No Viable actualmente)
- Se evaluó si en lugar de "chatters" se podía traer a los "seguidores recientes" mediante API oficial.
- **Resultado:** Kick aún no ha publicado el endpoint para listar seguidores (Feature Request #104 sigue abierta en GitHub sin implementar `[S-011]`).

### Alternativa 3: WebSockets Privados de Pusher (No Oficial / Descartada)
- Conectarse directamente al clúster Pusher de Kick escuchando `chatrooms.<channel_id>.v2`.
- **Descarte:** Fue excluida expresamente por las restricciones del usuario ("oficial Kick OAuth2 over scraping"). Además, tampoco resuelve el problema de fondo: Pusher solo transmite mensajes entrantes, no provee la lista de presentes.

---

## Unknowns and Limits

1. **Fecha de Disponibilidad de Presencia en Kick:** El equipo de ingeniería de Kick no tiene en roadmap a corto plazo la exposición de chatters o viewers en la API pública `[S-010]`. Se desconoce si la presión de la comunidad de bots (Twitch parity) los llevará a reconsiderarlo en futuras versiones de la API v2.
2. **Políticas de Aprobación de Apps Verificadas:** El proceso para verificar una aplicación y obtener el badge de bot oficial requiere enviar un correo manual a `developers@kick.com` `[S-008]`. Para uso personal, una aplicación no verificada es suficiente (admite hasta 1.000 suscripciones de webhook).
3. **Latencia de Webhooks en Directo:** Usuarios en GitHub reportan retrasos o entregas intermitentes en ráfagas de mensajes bajo canales de alto tráfico (Issue #300), lo que podría afectar la reactividad en transmisiones masivas.

---

## Recommended Next Actions

1. **Pausar la fase de implementación de código Kick:** No escribir código de importación para Kick mientras no se clarifique la regla de negocio.
2. **Presentar decisión de producto al usuario:**
   - **Opción A:** Suspender la integración de Kick debido a la falta de soporte de censo en la API oficial.
   - **Opción B:** Rediseñar la función bajo una modalidad interactiva de "Convocatoria por Chat" (los participantes se agregan escribiendo en el chat durante una ventana de captura habilitada en la Ruleta mediante Webhooks).
