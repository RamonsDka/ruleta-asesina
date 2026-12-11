<div align="center">
  <img src="assets/portada.png" width="100%" alt="Ruleta Asesina: una rueda de seis sectores con un corazón en el centro">
  <br>
  <sub>Ilustración para este fork, hecha a partir del diseño de la rueda.</sub>
  <br>
  <b>Ruleta de eliminación para partidas locales en el navegador.</b>
  <br>
  Fork del juego de <a href="https://github.com/j0k3r-dev-rgl/ruleta-asesina">j0k3r-dev-rgl</a> que conserva solo la ruleta.
  <br><br>
  <a href="package.json"><img alt="Interfaz: Astro" src="https://img.shields.io/badge/interfaz-Astro-ff8fc3?style=for-the-badge&amp;labelColor=1a1020"></a>
  <a href="#instalación"><img alt="Entorno: Bun" src="https://img.shields.io/badge/entorno-Bun-c77dff?style=for-the-badge&amp;labelColor=1a1020"></a>
  <a href="#skill-para-agentes"><img alt="Skill para agentes incluida" src="https://img.shields.io/badge/skill-incluida-7ee0a0?style=for-the-badge&amp;labelColor=1a1020"></a>
  <br><br>
  <a href="#instalación"><b>Instalá la ruleta</b></a> ·
  <a href="#cómo-jugar">Jugá una partida</a>
</div>

---

<p align="center">
  <a href="assets/rueda.png"><img src="assets/rueda.png" width="92%" alt="Rueda con seis sectores de colores. El panel muestra el turno 0, seis participantes con una vida cada uno y la meta de un ganador."></a>
  <br>
  <sub>Captura de la app en el servidor local, antes del primer giro. Los nombres son ficticios.</sub>
</p>

> [!IMPORTANT]
> El 10 de diciembre de 2026 se comprobó con Chromium 159 en Linux, sobre el servidor local del fork (base `9acd923`), que la lista carga la rueda y que un giro con dos participantes de una vida anuncia al ganador tras confirmar la eliminación.
> La prueba usó nombres ficticios. No se repitió la instalación ni se activó el final de la partida después del anuncio.

<p align="center">
  <a href="#qué-hace">Qué hace</a> · <a href="#instalación">Instalación</a> ·
  <a href="#cómo-jugar">Cómo jugar</a> · <a href="#skill-para-agentes">Skill para agentes</a> ·
  <a href="#pruebas">Pruebas</a> · <a href="#créditos">Créditos</a> · <a href="#licencia">Licencia</a>
</p>

## Qué hace

Cargá los nombres de quienes juegan y elegí cuántas vidas tiene cada participante y cuántos ganadores querés. La rueda tiene un sector por cada vida. En cada giro normal, la aguja marca quién pierde una vida. Al quedarse sin vidas, esa persona sale de la rueda.

<table>
  <tr>
    <td width="50%" valign="top"><a href="assets/bienvenida.png"><img src="assets/bienvenida.png" alt="Pantalla de bienvenida con una calavera, el título Ruleta de la Muerte y el botón Sí, entrar a morir"></a><br><sub>Inicio de la app local, antes de cargar la lista.</sub></td>
    <td width="50%" valign="top"><a href="assets/ganador.png"><img src="assets/ganador.png" alt="Cartel Tenemos ganador con un trofeo, el nombre Cometa y el botón Finalizar juego"></a><br><sub>Resultado de un giro real entre Cometa y Faro, después de cerrar el aviso de eliminación.</sub></td>
  </tr>
</table>

## Instalación

Necesitás Git, [Bun](https://bun.sh/) y un navegador. Cloná el fork e instalá las dependencias desde la raíz:

```sh
git clone https://github.com/RamonsDka/ruleta-asesina.git
cd ruleta-asesina
bun install
```

## Cómo jugar

```sh
bun run dev
```

Abrí `http://127.0.0.1:4321/`. Vas a ver la pantalla de bienvenida de la *Ruleta de la Muerte*.

1. Entrá y escribí un nombre por línea en **Lista de participantes**. Para probar una partida de un giro, usá `Cometa` y `Faro`.
2. Dejá **1 vida** y **1 ganador**. Pulsá **Girar por turno**: cuando la rueda se detenga, se abrirá el aviso de eliminación de uno de los dos.
3. Pulsá **Continuar** para ver el nombre de quien ganó.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/ronda-oscura.svg">
    <img src="assets/ronda-clara.svg" width="460" alt="El elegido pierde una vida y sale de la rueda si no le quedan vidas. Si se alcanza la meta, se anuncian los ganadores.">
  </picture>
  <br>
  <sub>Giro que termina en eliminación. Si todavía hay más participantes que plazas de ganador, se sigue jugando. <a href="assets/src/ronda.mmd">Fuente Mermaid</a>.</sub>
</p>

## Skill para agentes

Pedile a tu agente que lea [la skill de Ruleta Asesina](skills/ruleta-asesina/SKILL.md) antes de tocar la app. La guía explica cómo levantarla, probar un giro y encontrar las reglas del juego en [`src/lib/roulette.ts`](src/lib/roulette.ts) y la interfaz en [`src/pages/index.astro`](src/pages/index.astro).

## Pruebas

Desde la raíz del proyecto, ejecutá la suite de Bun:

```sh
bun test
```

## Créditos

Gracias a [j0k3r-dev-rgl](https://github.com/j0k3r-dev-rgl) por crear [la Ruleta Asesina original](https://github.com/j0k3r-dev-rgl/ruleta-asesina). Este fork conserva solo la ruleta y elimina el servidor de voz y las integraciones de Discord y Kick.

## Licencia

El repositorio original no publica una licencia. Los derechos de la obra original pertenecen a su autor, j0k3r-dev-rgl. Este fork sigue los términos del repositorio original y no agrega una licencia ni otorga permisos adicionales.
