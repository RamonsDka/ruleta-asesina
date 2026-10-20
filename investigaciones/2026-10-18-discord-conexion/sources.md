# Sources

## Source Index

### S-001: Discord Developer Documentation: RPC over IPC Specification
- Family: PRIMARY
- URL or locator: `https://raw.githubusercontent.com/discord/discord-api-docs/main/developers/topics/rpc.mdx`
- Date/version: 2026-05-05 (commits through PR #8246, #8264)
- Access method: Inspección de documentación oficial y repositorio de especificaciones de Discord
- Used for: Especificación del protocolo binario de 8 bytes Little-Endian, opcodes de IPC, comando `AUTHORIZE` y restricciones de parámetros en el flujo local de RPC.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Confirma que el comando IPC `AUTHORIZE` se procesa localmente en Discord Desktop y no utiliza ni admite el parámetro `redirect_uri`.

### S-002: Implementación Local: src/lib/discord-ipc.ts
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/ruleta-asesina/src/lib/discord-ipc.ts`
- Date/version: Workspace local (2026-10-18)
- Access method: Lectura estática directa del código fuente
- Used for: Análisis del codec binario, lógica de descubrimiento de sockets Linux (`getLinuxSocketCandidates`, `findDiscordSocketPath`), payload del paquete `AUTHORIZE` (líneas 323-331), intercambio OAuth2 HTTP POST (líneas 369-400) y gestión de errores.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Ubicación exacta del defecto de protocolo donde se incluye erróneamente `redirect_uri` dentro del comando IPC `AUTHORIZE`.

### S-003: Demonio Local Complementario: scripts/discord-companion.ts
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/ruleta-asesina/scripts/discord-companion.ts`
- Date/version: Workspace local (2026-10-18)
- Access method: Lectura estática directa del código fuente
- Used for: Análisis del servidor Bun HTTP en loopback (`127.0.0.1:4323`), validación estricta de encabezados `Origin`, configuración de cabeceras CORS/PNA, y manejo del endpoint `/roster`.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Evidencia la validación estricta de igualdad `origin !== permittedOrigin` y la emisión de HTTP 403 sin cabeceras CORS, impidiendo la comunicación cruzada entre `localhost` y `127.0.0.1`.

### S-004: Orquestador de Entorno de Desarrollo: scripts/dev.ts
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/ruleta-asesina/scripts/dev.ts`
- Date/version: Workspace local (2026-10-18)
- Access method: Lectura estática directa del código fuente
- Used for: Verificación de los servicios levantados durante el comando estándar `bun run dev` (`dev` en `package.json`).
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Demuestra que el script de desarrollo arranca el servidor de voz (`src/lib/voice-server.ts`) y Astro dev, pero omite completamente el servicio complementario `scripts/discord-companion.ts`.

### S-005: Frontend de la Aplicación: src/pages/index.astro
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/ruleta-asesina/src/pages/index.astro`
- Date/version: Workspace local (2026-10-18)
- Access method: Lectura estática directa del código fuente
- Used for: Análisis del botón `#btn-import-discord`, ciclo de vida de `isImportingDiscord`, llamada `fetch('http://127.0.0.1:4323/roster')` (línea 1821) y tratamiento de errores en `#turn-status`.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Identifica cómo los errores de red y CORS son capturados de forma genérica en el bloque `catch` sin discriminar la causa raíz subyacente.

### S-006: Suites de Pruebas Unitarias y de Integración con Mocks
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/ruleta-asesina/tests/discord-ipc.test.ts`, `/home/j0k3r/ruleta-asesina/tests/discord-companion.test.ts`, `/home/j0k3r/ruleta-asesina/tests/discord-import.test.ts`
- Date/version: Workspace local (2026-10-18)
- Access method: Lectura de código y ejecución con `bun test`
- Used for: Evaluación de las aserciones de prueba sobre `redirect_uri` en el servidor mock (`tests/discord-ipc.test.ts:167-175, 219`) y validación de la suite automatizada.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Demuestra que la suite de pruebas simuladas validaba erróneamente la presencia obligatoria de `redirect_uri` en el comando `AUTHORIZE`, ocultando el fallo frente a clientes reales de Discord Desktop.

### S-007: Especificaciones Previas y Auditoría de Cambios
- Family: IMPLEMENTATION
- URL or locator: `/home/j0k3r/ruleta-asesina/openspec/changes/discord-voice-import/plan.md`, `apply.md`, `verify.md`
- Date/version: 2026-10-17 / 2026-10-18
- Access method: Lectura directa de artefactos OpenSpec
- Used for: Trazabilidad del requisito erróneo "Protocol Consistency for redirect_uri" introducido en la especificación MINI-002.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Revela el origen conceptual de la inconsistencia con la API real de Discord Desktop.

### S-008: Guía Operativa de Configuración del Asistente Local
- Family: SECONDARY
- URL or locator: `/home/j0k3r/ruleta-asesina/docs/discord-companion-setup.md`
- Date/version: 2026-10-17
- Access method: Lectura estática directa del documento
- Used for: Verificación de las instrucciones suministradas al usuario sobre ejecución independiente de terminales, paso de variables de entorno y configuración en el Developer Portal de Discord.
- Usefulness: SUPPORTING
- Confidence impact: MEDIUM
- Notes: Confirma la discrepancia entre el flujo manual documentado y el flujo habitual del usuario mediante `bun run dev`.

### S-009: Verificación Activa en Runtime Local contra Discord Desktop
- Family: IMPLEMENTATION
- URL or locator: Socket Unix local `/run/user/1000/discord-ipc-0` (PID 24121 Discord Desktop)
- Date/version: 2026-10-18
- Access method: Prueba local controlada de paquetes binarios IPC sin tráfico de red externo
- Used for: Reproducción y confirmación concluyente del error devuelto por Discord Desktop.
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Al enviar `AUTHORIZE` con `redirect_uri`, Discord devuelve de forma determinista `{"cmd":"AUTHORIZE","data":{"code":5000,"message":"Redirect URI cannot be used in the RPC OAuth2 Authorization flow"},"evt":"ERROR"}`. Al omitir `redirect_uri`, Discord procesa la solicitud sin error y abre el modal de autorización.
