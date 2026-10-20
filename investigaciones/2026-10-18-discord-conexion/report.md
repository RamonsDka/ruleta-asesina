# Diagnóstico y Causa Raíz del Fallo de Conexión con Discord

## Executive Summary

- **Trazabilidad:** `2026-10-18-0203`
- **Tipo de Integración Evidenciada:** No se trata de un bot de Discord ni de un webhook centralizado, sino de una **arquitectura de asistente local por socket IPC (Inter-Process Communication) nativo de Discord Desktop** `[S-001]`, `[S-002]`, `[S-003]`. La aplicación web en el navegador invoca un servicio complementario local en loopback (`http://127.0.0.1:4323`), el cual se comunica mediante sockets de dominio Unix en Linux (`/run/user/1000/discord-ipc-0`) con el proceso de Discord Desktop en ejecución en la máquina del usuario `[S-002]`, `[S-009]`.
- **Causa Raíz Principal Confirmada (Defecto de Protocolo IPC):** En `src/lib/discord-ipc.ts:328`, el comando IPC `AUTHORIZE` envía el parámetro `redirect_uri: REDIRECT_URI` dentro del objeto `args` `[S-002]`. Discord Desktop procesa la autorización de forma nativa e interna sobre el socket y **prohíbe explícitamente `redirect_uri` en el comando IPC**, respondiendo de forma determinista con el error:
  `{"cmd":"AUTHORIZE","data":{"code":5000,"message":"Redirect URI cannot be used in the RPC OAuth2 Authorization flow"},"evt":"ERROR"}` `[S-009]`.
  Debido a esto, la autenticación es abortada de inmediato antes de que el usuario pueda autorizar el acceso en la ventana modal de Discord.
- **Causa Operativa Secundaria Confirmada (Omisión de Orquestación en Dev):** El script de desarrollo del proyecto `scripts/dev.ts` (`bun run dev`) arranca el sintetizador de voz en el puerto 4322 y el servidor web de Astro en el puerto 4321, pero **no arranca el asistente de Discord en el puerto 4323** `[S-004]`. Si el usuario no ejecutó manualmente el asistente en una segunda terminal conforme a las instrucciones de la guía `[S-008]`, la petición del navegador falla de forma instantánea por conexión rechazada (`ECONNREFUSED` / `Failed to fetch`) `[S-005]`.
- **Causa de Seguridad Secundaria Confirmada (Discrepancia de Origen CORS):** En `scripts/discord-companion.ts:47-57`, la validación de origen compara estrictamente por igualdad de cadenas `origin !== permittedOrigin` `[S-003]`. Si el usuario accede a la web mediante `http://127.0.0.1:4321` mientras `.env` tiene `PERMITTED_WEB_ORIGIN="http://localhost:4321"`, el asistente responde `403 Forbidden` sin cabeceras CORS, provocando que el navegador bloquee la petición `[S-003]`, `[S-005]`.
- **Defecto de Observabilidad:** Los bloques `catch` y la normalización de errores en `src/lib/discord-ipc.ts` y `src/pages/index.astro` ocultan los códigos de error exactos de Discord, mostrando mensajes genéricos que impiden diagnosticar el origen real del fallo `[S-002]`, `[S-005]`.
- **Solución Mínima Focalizada Propuesta:** 
  1. Eliminar `redirect_uri: REDIRECT_URI` únicamente del payload del comando IPC `AUTHORIZE` en `src/lib/discord-ipc.ts:328` (manteniéndolo en el intercambio HTTP POST de OAuth2 donde Discord sí lo exige) `[S-001]`, `[S-002]`.
  2. Ajustar el mock en `tests/discord-ipc.test.ts` para alinearlo con la especificación real de Discord `[S-006]`.
  3. Integrar la supervisión del servicio `scripts/discord-companion.ts` dentro de `scripts/dev.ts` o incorporar arranque condicional `[S-004]`.
  4. Permitir la equivalencia de orígenes loopback (`localhost` y `127.0.0.1`) en la validación de `Origin` `[S-003]`.

---

## Research Question

¿Cuál es la naturaleza arquitectónica de la integración con Discord en este repositorio, por qué falla la conexión al intentar importar participantes desde la aplicación web, cuáles son las causas raíz confirmadas por evidencia estática y de ejecución, y cuál es la corrección mínima específica requerida sin alterar el alcance aprobado?

---

## Recommendation or Answer

**Diagnóstico Concluyente:**
La falla de conexión con Discord no se debe a la ausencia de credenciales en el entorno local (las variables necesarias existen en `.env`), sino a una **incompatibilidad directa de protocolo con el cliente oficial de Discord Desktop** combinada con **omisión del daemon en el flujo de arranque de desarrollo**.

1. **Protocolo IPC:** Discord Desktop rechaza con código `5000` el comando `AUTHORIZE` si se incluye `redirect_uri` en sus argumentos `[S-009]`. El código actual (`src/lib/discord-ipc.ts:328`) lo incluye obligatoriamente, provocando el rechazo antes de la autorización `[S-002]`.
2. **Arranque de Servicios:** El comando estándar de desarrollo (`bun run dev` invocado desde `package.json`) ejecuta `scripts/dev.ts`, el cual no inicia `scripts/discord-companion.ts` `[S-004]`. Si no se inicia manualmente dicho script con sus tres variables de entorno siguiendo la guía operativa `[S-008]`, no existe ningún proceso escuchando en `http://127.0.0.1:4323` `[S-003]`.
3. **Validación de Origen:** La disparidad entre `http://localhost:4321` y `http://127.0.0.1:4321` genera respuestas `403` que el navegador interpreta como fallos de CORS al no emitir cabeceras `Access-Control-Allow-Origin` `[S-003]`.

**Corrección Mínima Recomendada:**
Modificar exclusivamente una línea en `src/lib/discord-ipc.ts:328` para omitir `redirect_uri` en el paquete de autorización IPC, actualizar el mock correspondiente en `tests/discord-ipc.test.ts:190, 278`, y asegurar que el asistente esté en ejecución y alineado con el origen utilizado en el navegador.

---

## Key Findings

### 1. Arquitectura de Integración y Flujo de Conexión

El repositorio no implementa una conexión de servidor a servidor ni un bot de Discord `[S-002]`, `[S-007]`. El flujo de datos sigue una arquitectura en tres capas:

```
[ Navegador Web ] (http://localhost:4321 o 127.0.0.1:4321)
       │  Petición fetch GET http://127.0.0.1:4323/roster (CORS / PNA)
       ▼
[ Asistente Bun Local ] (scripts/discord-companion.ts en loopback :4323)
       │  Conexión socket Unix Domain (node:net)
       ▼
[ Discord Desktop Linux ] (/run/user/1000/discord-ipc-0)
       │  1. Handshake Opcode 0
       │  2. Frame Opcode 1 (AUTHORIZE) -> Ventana modal nativa en Discord
       │  3. Código OAuth2 devuelto por socket
       ▼
[ Discord HTTP API ] (https://discord.com/api/v10/oauth2/token)
       │  4. Intercambio POST por access_token
       ▼
[ Discord Desktop Linux ] (/run/user/1000/discord-ipc-0)
       │  5. Frame Opcode 1 (AUTHENTICATE)
       │  6. Frame Opcode 1 (GET_SELECTED_VOICE_CHANNEL)
       ▼
[ Asistente Bun Local ] -> [ Navegador Web ] (Roster de participantes)
```

### 2. Defectos Confirmados vs. Hipótesis Evaluadas

| Área | Hipótesis Inicial | Evidencia Observada en Repositorio y Sistema | Veredicto |
| :--- | :--- | :--- | :--- |
| **Credenciales** | Variables de entorno faltantes o vacías. | Archivo `.env` presente con claves `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` y `PERMITTED_WEB_ORIGIN` pobladas con formatos esperados (ID numérico de 19 dígitos, secreto alfanumérico) `[S-003]`. | **DESCARTADA** (Variables presentes; su validez ante Discord API depende del Developer Portal). |
| **Proceso Discord** | Discord Desktop no está ejecutándose en Linux. | Proceso PID 24121 activo (`/home/j0k3r/.config/discord/app-1.0.162/Discord`) y socket Unix `/run/user/1000/discord-ipc-0` creado y respondiendo a handshakes `[S-009]`. | **DESCARTADA** (Discord Desktop está activo y escuchando en el socket local). |
| **Descubrimiento de Socket** | `findDiscordSocketPath` no encuentra la ruta. | `findDiscordSocketPath()` resuelve exitosamente `/run/user/1000/discord-ipc-0` mediante `$XDG_RUNTIME_DIR` `[S-002]`, `[S-009]`. | **DESCARTADA** (El descubrimiento local funciona correctamente). |
| **Protocolo IPC (AUTHORIZE)** | El comando `AUTHORIZE` sigue la especificación de Discord. | Discord Desktop devuelve error determinista `code: 5000, message: "Redirect URI cannot be used in the RPC OAuth2 Authorization flow"` cuando se envía `redirect_uri` `[S-009]`. | **CONFIRMADA (FALLO CRÍTICO)**. |
| **Ejecución del Asistente** | El daemon complementario arranca junto con el proyecto. | `scripts/dev.ts` únicamente arranca `src/lib/voice-server.ts` y `astro dev`. El puerto 4323 permanece cerrado tras `bun run dev` `[S-004]`, requiriendo ejecución manual documentada en `docs/discord-companion-setup.md` `[S-008]`. | **CONFIRMADA (FALLO OPERATIVO)**. |
| **Encabezados CORS / Origen** | Origen web autorizado coincide siempre con el navegador. | `.env` fija `http://localhost:4321`. Si el usuario navega en `http://127.0.0.1:4321`, el daemon emite `403` sin CORS headers y el navegador bloquea la consulta `[S-003]`. | **CONFIRMADA (FALLO DE CONFIGURACIÓN)**. |
| **Visibilidad del Error** | La interfaz muestra la causa exacta al usuario. | Las excepciones son interceptadas por bloques `catch` globales que muestran un mensaje genérico de verificación de script `[S-002]`, `[S-005]`. | **CONFIRMADA (DEFECTO DE OBSERVABILIDAD)**. |

---

## Evidence Review

### Evidencia 1: Error 5000 de Discord Desktop ante `redirect_uri` en `AUTHORIZE`

- **Ubicación:** `src/lib/discord-ipc.ts:323-331`
- **Código analizado:**
  ```ts
  const authPacket = encodeFrame(OPCODES.FRAME, {
    cmd: 'AUTHORIZE',
    args: {
      client_id: clientId,
      scopes: ['rpc', 'rpc.voice.read'],
      redirect_uri: REDIRECT_URI, // <--- Causa del fallo
    },
    nonce: pendingNonce,
  });
  ```
- **Respuesta real capturada del socket `/run/user/1000/discord-ipc-0`:**
  ```json
  {
    "cmd": "AUTHORIZE",
    "data": {
      "code": 5000,
      "message": "Redirect URI cannot be used in the RPC OAuth2 Authorization flow"
    },
    "evt": "ERROR",
    "nonce": "test-nonce-123"
  }
  ```
- **Comprobación experimental:** Al remover `redirect_uri` del objeto `args` y enviar únicamente `{ client_id, scopes }`, Discord Desktop procesa el paquete sin error y no emite rechazo, quedando en espera de la aprobación del usuario en la ventana emergente `[S-009]`.
- **Por qué las pruebas automáticas no detectaron el error:** El servidor mock implementado en `tests/discord-ipc.test.ts:167-175, 278` exigía explícitamente la presencia de `redirect_uri` y simulaba una respuesta exitosa, validando una asunción errónea del plan de implementación anterior `[S-006]`, `[S-007]`.

### Evidencia 2: Omisión del Asistente en `scripts/dev.ts`

- **Ubicación:** `scripts/dev.ts:1-49`
- **Código analizado:**
  ```ts
  // scripts/dev.ts arranca voice-server.ts en 4322 y astro dev en 4321
  if (!await readyResponse()) {
    voice = Bun.spawn(['bun', 'src/lib/voice-server.ts'], { ... });
  }
  // ...
  web = Bun.spawn(['bun', 'node_modules/astro/astro.js', 'dev', ...process.argv.slice(2)], { ... });
  ```
- **Hecho observado:** No existe ninguna referencia a `scripts/discord-companion.ts` ni al puerto `4323` en todo el orquestador de desarrollo `[S-004]`. Al ejecutar `bun run dev`, `ss -tulpn | grep 4323` no arroja ningún proceso a la escucha en el sistema, dependiendo de una segunda terminal que ejecute las instrucciones de `docs/discord-companion-setup.md` `[S-008]`.

### Evidencia 3: Bloqueo de CORS por Discrepancia Estricta de Origen

- **Ubicación:** `scripts/discord-companion.ts:45-57`
- **Código analizado:**
  ```ts
  const origin = req.headers.get('origin');
  if (!origin || origin === 'null' || origin !== permittedOrigin) {
    return Response.json(
      { error: 'Origin not allowed' },
      {
        status: 403,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  }
  ```
- **Hecho observado:** Si el usuario accede mediante `http://127.0.0.1:4321`, el navegador envía `Origin: http://127.0.0.1:4321`. Al no coincidir exactamente con `http://localhost:4321` (valor predeterminado en `.env`), el servidor retorna HTTP 403. Al omitirse `Access-Control-Allow-Origin` en dicha respuesta de error, el motor de seguridad del navegador lanza una excepción de red en `fetch` antes de que el código cliente pueda leer el cuerpo del error `[S-003]`, `[S-005]`.

### Evidencia 4: Enmascaramiento de Respuestas en Frontend y Socket

- **Ubicación:** `src/pages/index.astro:1851-1854`, `src/lib/discord-ipc.ts:339-344, 384-392`
- **Código en `src/pages/index.astro`:**
  ```ts
  } catch {
    turnStatus.textContent =
      '⚠️ No se pudo conectar con el asistente local (http://127.0.0.1:4323). Verificá que el script complementario esté corriendo en tu PC y que el origen web esté autorizado.';
  }
  ```
- **Hecho observado:** Cualquier error (caída del socket IPC, error 5000 de Discord, rechazo en el Developer Portal, o fallo de token exchange) se presenta con el mismo texto genérico, impidiendo al usuario determinar si el problema es de proceso apagado, de credenciales o de autorización `[S-005]`.

### Evidencia 5: Auditoría de Presencia de Variables de Entorno

- **Verificación:** Ejecución de inspección segura sobre claves en `.env` sin lectura ni exposición de valores secretos `[S-003]`.
  - `DISCORD_CLIENT_ID`: Presente (longitud 19 dígitos snowflake estándar).
  - `DISCORD_CLIENT_SECRET`: Presente (longitud 32 caracteres estándar).
  - `PERMITTED_WEB_ORIGIN`: Presente (`http://localhost:4321`).
- **Conclusión de configuración:** No faltan variables en el entorno de desarrollo local. El fallo no proviene de variables ausentes.

---

## Trade-offs and Risks

1. **Remoción de `redirect_uri` en IPC vs. Intercambio HTTP OAuth2:**
   - *Riesgo:* Confundir el comando IPC con el endpoint web de Discord. En el comando IPC `AUTHORIZE` (comunicación directa con Discord Desktop), `redirect_uri` está prohibido. En el intercambio HTTP POST subsiguiente contra `https://discord.com/api/v10/oauth2/token`, el parámetro `redirect_uri` es **estrictamente obligatorio** por la especificación OAuth2 de Discord `[S-001]`, `[S-002]`.
   - *Mitigación:* Remover `redirect_uri` únicamente en la llamada a `encodeFrame(OPCODES.FRAME, { cmd: 'AUTHORIZE', ... })` en la línea 328 de `src/lib/discord-ipc.ts`, preservándolo intacto en los parámetros del POST en la línea 381.

2. **Arranque Integrado en `scripts/dev.ts` vs. Ejecución en Terminal Separada:**
   - *Trade-off:* Arrancar `scripts/discord-companion.ts` dentro de `scripts/dev.ts` proporciona una experiencia transparente sin pasos manuales. Sin embargo, si las credenciales de Discord no están configuradas, el script de desarrollo podría fallar o emitir advertencias no deseadas para usuarios que no utilicen la integración de Discord.
   - *Mitigación:* Si se integra en `scripts/dev.ts`, debe realizarse de forma condicional/no bloqueante (comprobando si existen las variables `DISCORD_CLIENT_ID` y `DISCORD_CLIENT_SECRET`), de forma análoga al arranque de `voice-server.ts`.

3. **Flexibilidad de Orígenes Loopback:**
   - *Trade-off:* Restringir a un único origen estricto previene solicitudes no autorizadas, pero rompe el uso habitual entre `localhost` y `127.0.0.1`.
   - *Mitigación:* Permitir que `PERMITTED_WEB_ORIGIN` acepte ambos equivalentes locales cuando se opera en loopback (`http://localhost:4321` y `http://127.0.0.1:4321`).

---

## Alternatives Considered

1. **Eliminar `redirect_uri` de todo el flujo (incluyendo el POST de token):**
   - *Evaluación:* Descartada. La API HTTP de Discord (`/oauth2/token`) rechaza la petición con `400 Bad Request` (`invalid_grant` o `missing redirect_uri`) si se omite en el intercambio de código de autorización. La eliminación debe limitarse exclusivamente al socket IPC.
2. **Reemplazar la implementación con una librería externa (`@xhayper/discord-rpc`):**
   - *Evaluación:* Descartada. Viola la restricción estricta de alcance (cero dependencias externas adicionales en `package.json`). El codec nativo de 8 bytes y el transporte en `node:net` ya funcionan perfectamente; el único error radica en los parámetros del comando `AUTHORIZE`.
3. **Migrar a un Bot Centralizado con Gateway:**
   - *Evaluación:* Descartada por requerimientos del proyecto. Exige permisos de administración en los servidores de Discord para invitar el bot, mientras que la integración RPC opera directamente desde el cliente del usuario sin requerir permisos en el servidor.

---

## Unknowns and Limits

- **Validez de Credenciales en Discord Developer Portal:** Aunque las variables existen en `.env`, no es posible validar sin realizar tráfico de red externo si el Client Secret corresponde exactamente al Client ID, o si la cuenta del usuario en Discord Desktop está registrada como propietaria o tester de dicha aplicación en el portal de desarrolladores `[S-001]`, `[S-008]`.
- **Configuración de Redirects en el Portal:** El intercambio HTTP POST requiere que `http://127.0.0.1:4323` esté registrado en la sección "Redirects" de la aplicación en el portal (conforme se especifica en `docs/discord-companion-setup.md`) `[S-008]`. Si el usuario no configuró exactamente esa URI, el paso 3 fallará con `invalid_grant`.
- **Políticas de Private Network Access (PNA) del Navegador:** Diferentes versiones de Chromium aplican restricciones variables a llamadas directas entre contextos web y loopback, requiriendo el uso de túneles si la política del navegador es restrictiva `[S-008]`.

---

## Recommended Next Actions

Para subsanar el fallo de conexión de forma definitiva y con el menor cambio posible en el código:

1. **Corrección Focalizada en `src/lib/discord-ipc.ts` (Línea 324-331):**
   Modificar el paquete del comando `AUTHORIZE` para eliminar la propiedad `redirect_uri`:
   ```ts
   // Estado actual (falla con error 5000):
   const authPacket = encodeFrame(OPCODES.FRAME, {
     cmd: 'AUTHORIZE',
     args: {
       client_id: clientId,
       scopes: ['rpc', 'rpc.voice.read'],
       redirect_uri: REDIRECT_URI,
     },
     nonce: pendingNonce,
   });

   // Estado corregido:
   const authPacket = encodeFrame(OPCODES.FRAME, {
     cmd: 'AUTHORIZE',
     args: {
       client_id: clientId,
       scopes: ['rpc', 'rpc.voice.read'],
     },
     nonce: pendingNonce,
   });
   ```

2. **Actualización de la Suite de Pruebas Mock en `tests/discord-ipc.test.ts`:**
   - Remover la aserción y verificación de `args.redirect_uri` en el manejador mock de `AUTHORIZE` (líneas 190 y 278).
   - Agregar un caso de prueba negativo que verifique que el comando `AUTHORIZE` no envíe `redirect_uri` en el payload.

3. **Orquestación en `scripts/dev.ts`:**
   Agregar el arranque automático del proceso `scripts/discord-companion.ts` cuando las variables `DISCORD_CLIENT_ID` y `DISCORD_CLIENT_SECRET` estén definidas en el entorno, evitando la necesidad de ejecutar dos terminales independientes.

4. **Soporte de Equivalencia Loopback en `scripts/discord-companion.ts`:**
   Permitir que las peticiones provenientes de `http://127.0.0.1:4321` sean admitidas si `permittedOrigin` es `http://localhost:4321` (y viceversa), emitiendo siempre el origen correspondiente en las cabeceras CORS de respuesta.
