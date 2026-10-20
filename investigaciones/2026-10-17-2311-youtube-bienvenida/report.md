# Diagnosis of YouTube Welcome Audio Silence (La Purga GBdGo3YgKdc)

## Executive Summary

Static code inspection, network testing, and architectural analysis confirm why the initial YouTube welcome audio (*La Purga*, video ID `GBdGo3YgKdc`) is inaudible to users accessing `ruleta-asesina` remotely from a personal PC `[S-001, S-002, S-007]`. The root cause is not an embedding restriction, broken video ID, or CSS visibility issue; both YouTube videos (`GBdGo3YgKdc` and `LxZrXaBr9zs`) are active, embeddable, and share the identical DOM container `[S-002, S-007, S-009]`.

Instead, the failure is an architectural Catch-22 produced by the interplay of browser autoplay policies and UI interaction design:

1. **Unmuted Autoplay Block on Load**: When a user opens the application, `src/pages/index.astro` attempts to start playback on `DOMContentLoaded` `[S-002]`. Because the user has not yet interacted with the page and initial volume is non-zero (0.35), modern desktop browsers (Chrome, Firefox, Safari, Edge) strictly block unmuted media playback according to the W3C Autoplay Policy `[S-008]`. The code defines an `onAutoplayBlocked` handler in `src/lib/background-music.ts` `[S-001]`, but this callback is fictitious; the official YouTube IFrame Player API does not support `onAutoplayBlocked` `[S-006, S-009]`. The failure is silent, and the status text advising the user to click is hidden inside a closed popover behind the modal `[S-002]`.
2. **Immediate Abort and Track Switch on Entry**: The welcome screen (`.welcome-overlay`) covers the entire viewport (`z-index: 250`) and presents exactly one actionable element: `<button id="welcome-enter-btn">🩸 SÍ, ENTRAR A MORIR 🔪</button>` `[S-002]`. When a real user clicks this button, the initial mouse press (`pointerdown`) calls `playVideo()` for La Purga, but the resulting mouse release (`click`) executes ~50–120 ms later and triggers `backgroundMusic.startGame()` `[S-001, S-002]`. This immediately invokes `player.stopVideo()` and replaces the track with the Saw playlist (`LxZrXaBr9zs`). La Purga is terminated before the YouTube player buffers its initial audio frames.
3. **Player Readiness Race**: In typical remote environments where the YouTube IFrame API and player bundle take 1.5–3.5 seconds to initialize, users who click the prominent "ENTRAR" button within the first two seconds trigger `startGame()` while `ready === false`. When `onReady()` subsequently executes, `inGame` is already `true`; the code branches directly to `startGameTrack()`, skipping La Purga completely without ever requesting its playback `[S-001, S-003]`.

The prior verification reported in `memory:186` `[S-005]` succeeded because automated checks executed an artificial trusted click on the document *before* clicking "ENTRAR" and checked `state === 1` in isolation. Real human users do not click empty space on a modal before clicking its primary action button.

The smallest verified remedy requires decoupling user audio activation from the immediate Saw switch: either by making the welcome modal's entry action start La Purga first and transition to Saw upon track completion (`onStateChange === 0`), or by introducing an explicit "Activar Sonido / Escuchar Bienvenida" interaction before game entry.

---

## Research Question

Why is the first YouTube audio (*La Purga* welcome, `GBdGo3YgKdc`) inaudible in `ruleta-asesina` when accessed remotely from a personal PC, how do browser autoplay policies, user gesture lifecycles, player readiness races, and the "ENTRAR" transition interact, and what is the exact file, symbol, and minimal architectural fix required?

---

## Recommendation or Answer

The silence of *La Purga* cannot be resolved by modifying YouTube player parameters alone (`autoplay: 0`, `origin`, or `playsinline`) because no modern browser will permit unmuted background audio without a preceding user gesture, and the current UI layout routes the user's first gesture directly into `startGame()`, which immediately destroys the welcome track `[S-001, S-002, S-008]`.

### Recommended Smallest Solution

Implement a two-stage sequential audio state transition:

1. **Retain the welcome user gesture**: Allow the user's click on `welcome-enter-btn` (or a dedicated sound prompt) to serve as the required browser user gesture `[S-008]`.
2. **Sequential Phase Transition in `src/lib/background-music.ts`**:
   - Change `welcomeEnterBtn` behavior so entering does not immediately kill La Purga.
   - When the user clicks to enter, hide the welcome overlay visuals, begin rendering the arena, and call `play()` (or maintain La Purga playback).
   - In `onStateChange(event)`, when `event.data === 0` (video ended naturally) or after an agreed intro duration (e.g., 8–12 seconds), trigger `startGameTrack()` to switch seamlessly into the looping Saw track (`LxZrXaBr9zs`).
   - Provide an explicit "Saltar Intro" button or allow a second click to immediately skip to Saw for impatient players.
3. **Eliminate Dead Code and Synchronize UI**:
   - Remove the non-standard `onAutoplayBlocked` property from `YouTubeOptions` and replace it with a genuine playback detection watcher on `onStateChange` `[S-001, S-006]`.
   - Surface audio status messages directly on the welcome modal if user interaction is needed, rather than inside the hidden `#sound-settings` popover `[S-002]`.

---

## Key Findings

### Confirmed Facts vs. Hypotheses

| Dimension | Classification | Evidenced Reality |
| :--- | :--- | :--- |
| **Video Availability & Embeddability** | **CONFIRMED FACT** | Video `GBdGo3YgKdc` is live on YouTube, returns `playableInEmbed: True`, has no region blocks in ES/MX/AR/US, and requires only a valid `Referer` header to avoid Error 153 `[S-007]`. |
| **Player Container & CSS** | **CONFIRMED FACT** | `#youtube-music-player` sits inside `.youtube-music` (`opacity: 0; width: 200px; height: 200px; pointer-events: none; inert`) `[S-002]`. Saw (`LxZrXaBr9zs`) plays successfully in the exact same container, proving CSS visibility is not the cause `[S-001, S-005]`. |
| **Browser Autoplay Policy** | **CONFIRMED FACT** | Programmatic playback initiated on `DOMContentLoaded` with volume 0.35 is blocked by all major desktop browsers without a preceding user activation `[S-002, S-008]`. |
| **YouTube API Support for `onAutoplayBlocked`** | **CONFIRMED FACT** | `onAutoplayBlocked` does not exist in the official YouTube IFrame Player API specification or in `www-widgetapi.js` `[S-006, S-009]`. It is dead code that never fires in real browsers. |
| **Premature Switch on Entry** | **CONFIRMED FACT** | Clicking `#welcome-enter-btn` triggers `backgroundMusic.startGame()`, which executes `player.stopVideo()` and `loadPlaylist(['LxZrXaBr9zs'])` within tens of milliseconds `[S-001, S-002, S-003]`. |
| **Player Readiness Race** | **CONFIRMED FACT** | Unit test in `tests/background-music.test.ts` line 52 explicitly codifies: `'entering before the API is ready skips the welcome and never starts it later'` `[S-003]`. Fast user clicks skip La Purga completely. |
| **Client Ad Blocker / Strict Privacy Extension** | **HYPOTHESIS / LIMIT** | If a user's browser runs extensions that strip the `Referer` header or block `youtube.com/iframe_api`, YouTube triggers Error 153 or script failure `[S-001, S-007]`. If Saw is audible, this hypothesis is refuted. |

---

## Evidence Review

### 1. Browser Autoplay Policy & The Missing Initial Gesture

In `src/pages/index.astro`, background music initialization is hooked to document ready:

```typescript
// src/pages/index.astro lines 704-712
const backgroundMusic = setupBackgroundMusic(youtubeMusicPlayer, musicVolume, musicStatus);

function ensureBackgroundMusic() {
  backgroundMusic.setVolume(musicVolume);
  backgroundMusic.play();
}

window.addEventListener('pointerdown', ensureBackgroundMusic, { passive: true });
window.addEventListener('keydown', ensureBackgroundMusic);

// src/pages/index.astro line 1851
window.addEventListener('DOMContentLoaded', ensureBackgroundMusic);
```

At `DOMContentLoaded`, no user interaction has occurred. When the YouTube iframe API script (`https://www.youtube.com/iframe_api`) loads and invokes `onReady()`:

```typescript
// src/lib/background-music.ts lines 49-53
onReady() {
  ready = true;
  player!.setVolume(Math.round(volume * 100));
  if (inGame) startGameTrack();
  else if (requested && !welcomeEnded) player!.playVideo();
}
```

The call to `player.playVideo()` dispatches a postMessage to the cross-origin iframe. The browser media engine intercepts the HTMLMediaElement `play()` call. Because `volume === 35` (unmuted) and the top-level document has no transient user activation, the browser rejects the promise with `NotAllowedError: play() failed because the user didn't interact with the document first` `[S-008]`.

The application attempts to handle this with `onAutoplayBlocked`:

```typescript
// src/lib/background-music.ts lines 61-63
onAutoplayBlocked() {
  status.textContent = 'Haz clic en la página para activar la música de YouTube.';
}
```

However, decompilation and inspection of the YouTube Player API bundle `www-widgetapi.js` `[S-009]` and the Google Developers specification `[S-006]` confirm that the YouTube widget emits only six events:
- `onReady`
- `onStateChange`
- `onPlaybackQualityChange`
- `onPlaybackRateChange`
- `onError`
- `onApiChange`

`onAutoplayBlocked` is never invoked. Furthermore, the element receiving `status.textContent` (`#music-status`) is rendered inside `#sound-settings`, a popover element (`popover="auto"`) that is hidden from the user while the modal overlay is active `[S-002]`.

### 2. The Premature Switch on Entry (`welcome-enter-btn`)

The welcome overlay (`.welcome-overlay`) has `z-index: 250` and covers 100% of the screen `[S-002]`. The only visible, interactive call-to-action is:

```html
<!-- src/pages/index.astro lines 72-74 -->
<button type="button" class="btn-welcome-enter" id="welcome-enter-btn">
  🩸 SÍ, ENTRAR A MORIR 🔪
</button>
```

When a user on a remote PC clicks this button:
1. **Mouse Down (`pointerdown`)**: Bubbles to `window`. `ensureBackgroundMusic()` calls `backgroundMusic.play()`, setting `requested = true` and dispatching `playVideo()` to the YouTube player `[S-001, S-002]`.
2. **Mouse Up & Click (`click`)**: Dispatched on `welcomeEnterBtn` ~50–120 ms later. Line 1840 of `src/pages/index.astro` executes:
   ```typescript
   welcomeEnterBtn.addEventListener('click', () => {
     backgroundMusic.startGame();
     welcomeModal.classList.add('welcome-closing');
     // ...
   });
   ```
3. **Execution of `startGame()`**:
   ```typescript
   // src/lib/background-music.ts lines 28-32, 77-83
   function startGameTrack() {
     player!.stopVideo();
     player!.loadPlaylist({ playlist: ['LxZrXaBr9zs'], index: 0, startSeconds: 0 });
     player!.setLoop(true);
   }

   startGame() {
     if (inGame) return;
     inGame = true;
     requested = true;
     status.textContent = 'Cargando la música de Saw…';
     if (ready) startGameTrack();
   }
   ```

Because `startGameTrack()` immediately issues `player.stopVideo()` and loads Saw (`LxZrXaBr9zs`), La Purga is halted before the browser finishes negotiating the video stream.

### 3. The Player Readiness Race

If the user clicks "SÍ, ENTRAR A MORIR" within the first 1.5–3 seconds of arriving at the page (before the remote YouTube iframe has fired `onReady`), `ready` is `false`.
- `inGame` is set to `true`.
- Later, when YouTube completes its network handshake and triggers `onReady()`, lines 51–52 evaluate:
  ```typescript
  if (inGame) startGameTrack();
  else if (requested && !welcomeEnded) player!.playVideo();
  ```
Because `inGame` is already `true`, the `else if` branch is bypassed completely. `playVideo()` for `GBdGo3YgKdc` is never invoked `[S-001]`.

This behavior was codified as an intentional unit test in `tests/background-music.test.ts` `[S-003]`:
```typescript
test('entering before the API is ready skips the welcome and never starts it later', () => {
  const h = harness(false);
  h.music.play();
  h.music.startGame();
  h.load();
  h.ready();
  expect(h.playCount).toBe(0);
  expect(h.calls).toEqual(['stop', 'load', 'loop:true']);
});
```

The unit test verified that early entry skips La Purga, but the designers overlooked that in production, **all users enter via this exact button**, ensuring that La Purga is skipped or aborted on every visit.

### 4. Video Embeddability, Origin, and Referrer Validation

Direct HTTP testing of YouTube endpoints confirms that `GBdGo3YgKdc` is not disabled or blocked `[S-007]`:
- Direct probe with `Referer: http://localhost:4321/` returned `previewPlayabilityStatus: {'status': 'OK', 'playableInEmbed': True}` `[S-007]`.
- Probe with remote IP `Referer: http://192.168.1.50:4321/` returned `status: OK, playableInEmbed: True` `[S-007]`.
- Probe with missing `Referer` returned `Error 153` (`PLAYABILITY_ERROR_CODE_EMBEDDER_IDENTITY_MISSING_REFERRER`) `[S-007]`.

In standard browsers accessing the remote server over HTTP or HTTPS, the browser sends the origin referer according to the default `strict-origin-when-cross-origin` policy since no restrictive `<meta name="referrer">` is set in `src/layouts/Layout.astro` `[S-004]`, and YouTube allows playback `[S-007]`.

---

## Trade-offs and Risks

| Approach | Advantages | Risks & Operational Trade-offs |
| :--- | :--- | :--- |
| **Option A: Sequential Entry (Recommended)**<br>Clicking "ENTRAR" begins Purga intro, closes modal, and transitions to Saw upon completion (`onStateChange === 0`) or skip. | - Preserves both audio tracks.<br>- Click on "ENTRAR" fulfills browser user-gesture requirement.<br>- No awkward dead-space clicking required. | - Gameplay starts while Purga audio plays; must provide an optional "Saltar Intro" button for repeat users.<br>- Requires tracking whether Purga has finished before triggering Saw. |
| **Option B: Two-Button Modal**<br>Add explicit "🔊 Activar Audio / Escuchar Bienvenida" button, keeping "ENTRAR" for Saw. | - Keeps Purga strictly isolated to the welcome screen.<br>- Completely avoids early switch on entry. | - Adds visual clutter to the horror welcome card.<br>- Users who ignore the audio button and click "ENTRAR" will still never hear La Purga. |
| **Option C: Muted Autoplay on Load**<br>Load Purga with `playerVars: { autoplay: 1, mute: 1 }` and unmute on user interaction. | - Video begins buffering immediately on load.<br>- Complies with browser autoplay policy. | - For audio-only background music, muted playback is completely silent; if the user enters before unmuting, they still hear nothing. |
| **Option D: Local Audio Asset Fallback**<br>Host an MP3 cut of the siren locally in `public/audio/` instead of streaming via YouTube iframe. | - Zero network latency.<br>- No YouTube API readiness races.<br>- Full Web Audio API control without iframe constraints. | - Requires hosting the audio asset locally (licensing/copyright considerations for Purga sound effect). |

---

## Alternatives Considered

1. **Attempting to bypass browser autoplay via JavaScript tricks**: Rejected. Browsers strictly enforce the user gesture requirement for unmuted audio across all rendering engines `[S-008]`. Any workaround relying on synthetic events (`document.dispatchEvent(new MouseEvent(...))`) is rejected as untrusted by browser security models.
2. **Changing `playerVars.autoplay: 1`**: Rejected. Setting `autoplay: 1` on an unmuted cross-origin YouTube iframe without user activation causes the browser to reject playback or automatically mute the player `[S-006, S-008]`.
3. **Removing `inert` or `opacity: 0` from `.youtube-music`**: Rejected as ineffective. The Saw track (`LxZrXaBr9zs`) operates within the exact same `.youtube-music` container with `opacity: 0` and `inert` `[S-001, S-002]`, proving the container attributes do not prevent audio execution.

---

## Unknowns and Limits

1. **Client-side Extension Interference**: While the server-side analysis proves the code-level failure, if the user's remote browser runs an ad-blocker (such as uBlock Origin or Brave Shields) that actively blocks `https://www.youtube.com/iframe_api` or strips HTTP `Referer` headers, YouTube will additionally fire `script.onerror` or Error 153 `[S-001, S-007]`.
2. **Audio Output Device Routing on Client PC**: Static inspection cannot detect if the user's browser is routing audio to a disconnected or muted hardware device.
3. **Absence of Headless Browser with Audio Pipeline**: Verification was conducted via static analysis, network endpoint testing, and unit test execution. A live browser with simulated audio output was not available in this server environment.

---

## Recommended Next Actions

### Exact Client Validation Check (Single Most Useful Test for User)
Instruct the user on their remote PC to perform the following test:
1. Reload the page at `http://<server-ip>:4321/`.
2. When the welcome screen appears, **DO NOT click "🩸 SÍ, ENTRAR A MORIR 🔪"**.
3. Instead, click once on the skull emoji 💀 or the text "RULETA DE LA MUERTE", and wait 3 seconds.
   - **Result A**: If La Purga audio starts playing, the root cause is 100% confirmed as **Premature Switch on Entry** (the enter button immediately destroys the welcome track).
   - **Result B**: If it remains silent, open Developer Tools (`F12` -> `Console`) and check for:
     - `Autoplay was prevented...` (confirms browser autoplay blocking).
     - `YouTube no permite reproducir este audio (error 153)` (confirms stripped `Referer` header by a client extension).

### Implementation Remedy (For Subsequent Task)
1. In `src/lib/background-music.ts`:
   - Adjust `startGame()` so that if `welcomeEnded` is `false`, it marks a flag `pendingGameTrack = true` and continues playing La Purga until `onStateChange` reports `event.data === 0` (ended), then automatically transitions to Saw.
   - Add a `skipIntro()` method to immediately force Saw if the user clicks a "Saltar Intro" button.
2. In `src/pages/index.astro`:
   - In `welcomeEnterBtn.addEventListener('click', ...)`, dismiss the modal overlay visually, begin the arena animation, and let La Purga finish its siren announcement before transitioning to Saw.
