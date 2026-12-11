---
name: ruleta-asesina
description: "Trigger: instalar, ejecutar, probar o mantener la Ruleta Asesina; cambiar reglas, giros, vidas, participantes o resultados."
---

# Ruleta Asesina

## Instalación y ejecución

1. Desde la raíz del repositorio, instalá las dependencias con `bun install`. Necesitás Bun y un navegador; la partida no usa servicios de voz, Discord ni Kick.
2. Si el servidor de la ruleta no está corriendo, ejecutá `bun run dev`. Abrí `http://127.0.0.1:4321/` en el navegador.
3. Cerrá la bienvenida y cargá dos nombres ficticios, uno por línea. Elegí una vida y un ganador. Al pulsar **Girar por turno**, una persona queda sin vidas. Pulsá **Continuar** en el aviso de eliminación y comprobá que se anuncia a la otra como ganadora. No dependas de cuál sale elegida.

## Mantenimiento

- [`src/lib/roulette.ts`](../../src/lib/roulette.ts) tiene las reglas: participantes, sectores, vidas, resultados y ganadores. Una vida equivale a un sector. En un giro normal se quitan el sector alcanzado y una vida; al llegar a cero, se registra la eliminación.
- [`src/pages/index.astro`](../../src/pages/index.astro) conecta los controles con el estado del juego, dibuja la rueda y muestra las animaciones y los avisos. Al cambiar un efecto de la interfaz, verificá que la aguja siga señalando el mismo sector que se usa para resolver el giro.

Mantené las reglas en el módulo de la ruleta y usá las funciones existentes desde la página. No vuelvas a agregar las integraciones que este fork quitó.

## Pruebas

Ejecutá `bun test` desde la raíz. Si cambiás una regla, agregá o actualizá una prueba de esa transición en `tests/` con entradas controladas. Para cambios de controles o animaciones, repetí la partida corta en el navegador y verificá los corazones, el aviso de eliminación y el ganador.
