# Guía de Configuración del Asistente Discord Desktop y Protocolo de Aceptación (Linux)

Esta guía describe los pasos necesarios para configurar y ejecutar el asistente local (`scripts/discord-companion.ts`) en tu computadora personal con Linux, permitiendo importar los participantes del canal de voz activo de Discord Desktop a la Ruleta Asesina.

---

## 1. Registro de la Aplicación en Discord Developer Portal

Dado que Discord restringe los ámbitos `rpc` y `rpc.voice.read` a desarrolladores autorizados (propietarios y testers de la app), debés registrar una aplicación propia en tu cuenta:

1. Ingresá al [Discord Developer Portal](https://discord.com/developers/applications) e iniciá sesión con tu cuenta de Discord.
2. Hacé clic en **"New Application"** (arriba a la derecha), asignale un nombre (por ejemplo, `Ruleta Companion`) y aceptá los términos.
3. En el menú lateral izquierdo, navegá a **OAuth2** > **General**.
4. En la sección **Redirects**, hacé clic en **"Add Redirect"** e ingresá exactamente:
   ```
   http://127.0.0.1:4323
   ```
5. Presioná **"Save Changes"**.
6. En la parte superior de esa misma pantalla, copiá tu **Client ID**. Luego hacé clic en **"Reset Secret"** (o copia tu secret existente) para obtener tu **Client Secret**. Guardalos temporalmente en un lugar seguro.
7. *(Opcional)* Si otra persona en tu grupo va a usar su Discord Desktop, en el menú lateral navegá a **App Testers** y agregá su usuario (hasta 50 testers permitidos). Como creador de la app, tu propio usuario ya está habilitado automáticamente.

---

## 2. Ejecución del Asistente Local en tu PC Linux

El asistente es un script ligero sin dependencias externas que se ejecuta con **Bun** en tu máquina local. Se conecta directamente al socket IPC nativo de Discord Desktop (`/run/user/...` o `/tmp/discord-ipc-*`).

### Parámetros mediante variables de entorno (Sin archivos `.env`)
Por seguridad y cumplimiento estricto, las credenciales nunca se guardan en el repositorio ni en archivos de configuración. Se pasan directamente en la terminal:

```bash
DISCORD_CLIENT_ID="TU_CLIENT_ID" \
DISCORD_CLIENT_SECRET="TU_CLIENT_SECRET" \
PERMITTED_WEB_ORIGIN="http://localhost:4321" \
bun scripts/discord-companion.ts
```

*(Si la Ruleta Asesina está alojada en un servidor remoto o túnel, reemplazá `http://localhost:4321` por el origen exacto de la página web, por ejemplo `https://tu-ruleta-remota.com`)*.

Al iniciar, verás en la terminal:
```
🎧 Asistente Discord Desktop iniciado en http://127.0.0.1:4323
🔒 Origen web autorizado: http://localhost:4321
Presioná Ctrl+C para detener.
```

---

## 3. Contexto de Seguridad del Navegador y Conectividad

### Flujo directo provisional autorizado
El botón **"🎧 Traer a los de la sala"** en el navegador realiza una petición `GET` directa hacia `http://127.0.0.1:4323/roster`. El asistente local valida el encabezado `Origin` del navegador y responde con las cabeceras requeridas de CORS y Private Network Access (PNA):
- `Access-Control-Allow-Origin: <PERMITTED_WEB_ORIGIN>`
- `Access-Control-Allow-Private-Network: true`

El soporte de peticiones desde orígenes web hacia `127.0.0.1` en navegadores modernos (Chromium, Firefox, WebKit) depende de las políticas de contexto seguro y acceso a red privada implementadas en la versión del navegador que estés utilizando. Este flujo directo provisional es el método autorizado por el usuario para pruebas físicas ("hazlo igual, yo lo pruebo").

### Alternativa de diagnóstico (Túnel SSH con reenvío de puertos)
Si la política de tu navegador específico bloquea la conexión directa desde un origen web remoto hacia tu loopback local, podés usar un túnel SSH como mecanismo opcional de diagnóstico para acceder tanto a la web como a los servicios en loopback:

```bash
ssh -NL 4321:localhost:4321 -NL 4322:localhost:4322 usuario@servidor-remoto
```

> **Aviso Importante sobre el puerto 4322:**
> Es obligatorio reenviar simultáneamente el puerto web `4321` y el puerto `4322`. El puerto `4322` pertenece al servidor de síntesis neuronal de voz (`src/lib/voice-server.ts`). Si omitís el puerto `4322`, la Ruleta funcionará pero no podrá sintetizar las narraciones y efectos de voz.
> Con el túnel activo, abrís `http://localhost:4321` en tu navegador y configurás `PERMITTED_WEB_ORIGIN="http://localhost:4321"`.

*(Nota: Este túnel SSH es una herramienta opcional de resolución de problemas, no una arquitectura obligatoria ni un requisito impuesto por el usuario).*

### Prohibición estricta
**Nunca desactives ni modifiques los flags de seguridad de tu navegador (`chrome://flags` o similares).** El asistente está diseñado para operar respetando los estándares de seguridad web mediante validación estricta de origen y loopback binding.

---

## 4. Protocolo de Verificación en PC Real Linux

Una vez iniciado el asistente en tu PC Linux:

1. **Abrir Discord Desktop:**
   - Asegurate de que la aplicación oficial de Discord Desktop (o Flatpak/Snap/Vesktop) esté abierta en tu PC Linux.
   - Conectate a cualquier canal de voz en un servidor o llamada privada, donde haya al menos un participante conectado.
2. **Cargar la Ruleta Asesina:**
   - Abrí la aplicación web en tu navegador.
   - Comprobá que la lista de participantes comience vacía (`SIN PARTICIPANTES EN LA RULETA`).
3. **Ejecutar la Importación:**
   - Hacé clic en el botón **"🎧 Traer a los de la sala"**.
   - Los controles de la ruleta se bloquearán y el botón indicará: `⏳ Esperando autorización en Discord Desktop (hasta 60s)...`.
4. **Aprobación en Discord Desktop:**
   - En la ventana de Discord Desktop aparecerá una ventana modal emergente solicitando autorizar a tu aplicación (`Ruleta Companion`).
   - Hacé clic en **"Autorizar"** (este paso solo se solicita la primera vez que autorizás la aplicación).
5. **Comprobación de Resultados:**
   - El asistente intercambiará el código de autorización, consultará el canal activo e importará los nombres al área de texto.
   - En `#turn-status` verás el mensaje de confirmación:
     `🎧 Se importaron X participantes de "<Nombre de la Sala>". Presioná GENERAR RECURSOS para girar.`
   - La lista del área de texto se actualizará con los participantes (conservando cuentas de bots y nombres duplicados si los hubiera).
   - Presioná **"GENERAR RECURSOS"** para sintetizar las voces y girar la ruleta normalmente.

---

## 5. Delimitación de Validación Automatizada vs. Aceptación Física

- **Pruebas Automatizadas (`bun test`):**
  La suite de pruebas automatizadas del proyecto verifica exhaustivamente el codec binario de 8 bytes Little-Endian, el ensamblado de fragmentos de red, el límite de 64 KB, la prioridad de rutas de sockets Unix en Linux, el servidor daemon de loopback, la validación estricta de `Origin`, los encabezados PNA y la reactividad de la interfaz de usuario utilizando servidores simulados (mocks).
- **Aceptación Física en PC Personal:**
  La prueba interactiva en hardware real con Discord Desktop y el navegador del usuario en Linux queda pendiente y es propiedad exclusiva del usuario conforme a su autorización expresa ("hazlo igual, yo lo pruebo").
