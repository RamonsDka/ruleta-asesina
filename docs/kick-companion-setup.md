# Guía de Configuración del Asistente Kick Chat y Protocolo de Aceptación (Linux)

Esta guía describe los pasos necesarios para configurar y ejecutar el asistente local (`scripts/kick-companion.ts`) en tu computadora personal con Linux, permitiendo importar los participantes del chat en vivo de Kick.com a la Ruleta Asesina mediante una dinámica de convocatoria interactiva (*roll-call*).

---

## 1. Registro de la Aplicación en Kick Developer Portal

Para interactuar con la API oficial de Kick y suscribirte a eventos de chat, es necesario registrar una aplicación en tu cuenta de streamer:

1. **Requisito previo:** Tu cuenta de Kick debe tener activada la autenticación en dos pasos (2FA) desde [kick.com/settings/security](https://kick.com/settings/security).
2. Ingresá al [Kick Developer Portal](https://kick.com/settings/developer) e iniciá sesión.
3. Hacé clic en **"Create App"** y completá los datos básicos:
   - **App Name:** `Ruleta Asesina Companion` (o el nombre que prefieras).
   - **Description:** Integración interactiva de chat para sorteos de Ruleta.
4. En **Redirect URL**, ingresá exactamente:
   ```
   http://localhost:4321/
   ```
   > **Aviso Importante sobre `localhost` vs `127.0.0.1` (`[S-003]`):**
   > Kick utiliza internamente un frontend en Next.js con una regla de reescritura que descarta o rechaza IPs literales `127.0.0.1` en la configuración de redirección. Debés configurar obligatoriamente `http://localhost:...` en el portal para evitar errores de validación.
5. En la sección **OAuth Scopes**, seleccioná los siguientes permisos oficiales:
   - `events:subscribe` (necesario para la recepción de eventos de mensajes de chat vía webhooks).
   - `user:read` (lectura básica de perfil).
   - `channel:read` (lectura de metadatos del canal).
6. Presioná **"Save Changes"**.
7. Copiá tu **Client ID** y generá tu **Client Secret**. Guardalos de forma segura (el secreto es obligatorio para el intercambio de tokens en Kick incluso utilizando PKCE).

---

## 2. Configuración de Webhooks e Ingress Público

A diferencia de Discord (que expone un socket IPC local nativo), Kick entrega los eventos de chat exclusivamente a través de **Webhooks HTTP remotos** (`chat.message.sent`, `[S-008]`). Por tanto, Kick requiere una URL pública con HTTPS válido para entregar los mensajes a tu máquina local.

### Opciones de túnel inverso para desarrollo local

Para exponer el puerto `4324` de tu PC a Internet de manera segura y temporal:

#### Opción A: Cloudflare Tunnel (Recomendada)
Si tenés instalado `cloudflared`:
```bash
cloudflared tunnel --url http://127.0.0.1:4324
```
Esto generará una URL pública temporal (por ejemplo: `https://tu-subdominio.trycloudflare.com`).

#### Opción B: ngrok
Si preferís usar `ngrok`:
```bash
ngrok http 4324
```
Esto generará una URL pública (por ejemplo: `https://abc-123.ngrok-free.app`).

### Registro de la URL de Webhook en Kick
1. En el Developer Portal de Kick, en la sección **Webhooks** de tu aplicación, configurá la URL de destino apuntando al endpoint `/webhook` de tu túnel:
   ```
   https://tu-url-de-tunel.trycloudflare.com/webhook
   ```
2. Seleccioná el evento `chat.message.sent` y guardá la configuración.

---

## 3. Ejecución del Asistente Local en tu PC Linux

El asistente es un script ligero sin dependencias externas que se ejecuta con **Bun** en tu máquina local. Se enlaza de forma estricta a la interfaz loopback (`127.0.0.1`) en el puerto `4324` y procesa los eventos entrantes del chat.

### Parámetros mediante variables de entorno (Sin archivos `.env`)
Por seguridad y cumplimiento estricto, las credenciales nunca se guardan en el repositorio. Se pasan directamente en la terminal:

```bash
PERMITTED_WEB_ORIGIN="http://localhost:4321" \
KICK_CLIENT_ID="TU_CLIENT_ID" \
KICK_CLIENT_SECRET="TU_CLIENT_SECRET" \
bun scripts/kick-companion.ts
```

*(Si la Ruleta Asesina está alojada en otro puerto o dominio, reemplazá `http://localhost:4321` por el origen exacto del frontend)*.

Al iniciar, verás en la terminal:
```
🟢 Asistente Kick iniciado en http://127.0.0.1:4324
🔒 Origen web autorizado: http://localhost:4321
📥 Endpoint webhook listo: http://127.0.0.1:4324/webhook
Presioná Ctrl+C para detener.
```

---

## 4. Protocolo de Convocatoria en Vivo en la Ruleta

Dado que la API pública de Kick no provee un censo instantáneo de espectadores presentes, el sistema opera mediante convocatoria activa (*roll-call*):

1. **Iniciar el asistente Kick:**
   - Verificá que el script esté corriendo en la terminal de tu PC Linux y el túnel HTTPS esté activo hacia el puerto `4324`.
2. **Abrir la Ruleta Asesina:**
   - Abrí `http://localhost:4321` en tu navegador.
3. **Configurar la Palabra Clave:**
   - En el panel lateral, localizá el campo de texto de palabra clave (por defecto: `!ruleta`). Podés modificarla si querés otra frase (ej. `!sorteo` o `!quierojugar`).
4. **Iniciar la Convocatoria:**
   - Hacé clic en el botón **"🟢 Iniciar Convocatoria Kick"** (o en el botón superior **"🟢 Que vengan los de Kick"**).
   - El estado cambiará a activo, se mostrará la insignia verde con el contador de participantes y los controles del juego quedarán protegidos contra giros accidentales.
5. **Participación de la Audiencia:**
   - El streamer anuncia en el directo la palabra clave.
   - Los espectadores escriben la palabra clave en el chat de Kick.
   - El asistente captura cada mensaje vía webhook, normaliza el nombre de usuario, descarta mensajes repetidos del mismo usuario y actualiza en tiempo real el contador en la pantalla de la Ruleta.
6. **Detener e Importar:**
   - Cuando termine el tiempo de convocatoria, hacé clic en **"🛑 Detener e Importar"**.
   - El área de texto de participantes se llenará automáticamente con la lista de participantes.
   - **Regla de 2 vidas:** Cada participante único importado aparecerá **exactamente dos veces** en la lista (por ejemplo: `Alice\nAlice\nBob\nBob`), asignándoles 2 vidas / 2 entradas en la ruleta.
7. **Generar Recursos y Girar:**
   - Hacé clic en **"🎙️ GENERAR RECURSOS DE VOZ"** para sintetizar las narraciones y efectos sonoros.
   - ¡Hacé clic en **"🔪 GIRAR"** para comenzar el juego!

---

## 5. Delimitación de Validación Automatizada vs. Aceptación Física

- **Pruebas Automatizadas (`bun test`):**
  La suite de pruebas automatizadas del proyecto verifica exhaustivamente los ayudantes de PKCE RFC 7636 (S256), la construcción de URLs de autorización con preservación de `localhost`, el intercambio y refresco de tokens OAuth2, la suscripción a eventos de chat, la máquina de estados de convocatoria, la coincidencia no sensitiva a mayúsculas/minúsculas de la palabra clave, la sanitización de nombres de usuario, la deduplicación estricta, la generación de listas dobles (*2 vidas*), el enlace loopback del daemon, la validación estricta de `Origin`, los encabezados PNA y la reactividad de la interfaz de usuario utilizando mocks HTTP.
- **Aceptación Física en Stream Real:**
  La prueba interactiva con chat en vivo en Kick.com, streamers reales y espectadores escribiendo en el chat público queda delimitada y es responsabilidad del usuario según su entorno de transmisión y credenciales oficiales de Kick.
