# Sources

## Source Index

### S-001: Background Music Controller Implementation
- Family: IMPLEMENTATION
- URL or locator: `src/lib/background-music.ts`
- Date/version: Current repository state (2026-10)
- Access method: Direct file read via `read` tool
- Used for: Audio lifecycle analysis, `setupBackgroundMusic`, `createPlayer`, `startGameTrack`, `onReady`, `onStateChange`, `onAutoplayBlocked`, `onError`, `play`, `startGame`, `setVolume`
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Implements YouTube IFrame Player wrapper. Reveals `autoplay: 0`, unmuted initial volume, race condition on `inGame` inside `onReady`, immediate `player.stopVideo()` inside `startGameTrack()`, and reliance on unsupported `onAutoplayBlocked` callback.

### S-002: Welcome Overlay Markup and Event Wiring
- Family: IMPLEMENTATION
- URL or locator: `src/pages/index.astro`
- Date/version: Current repository state (2026-10)
- Access method: Direct file read and text search via `read` and `bash` tools
- Used for: Analysis of DOM elements `#youtube-music-player`, `#welcome-modal`, `#welcome-enter-btn`, `#music-status`, event listeners for `DOMContentLoaded`, `pointerdown`, `keydown`, `welcomeEnterBtn.click`, and CSS styling `.youtube-music` and `.welcome-overlay`
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Confirms `.welcome-overlay` is a full-viewport blocking modal (`z-index: 250`) whose only interactive button is `#welcome-enter-btn`. Confirms `ensureBackgroundMusic` is fired on `DOMContentLoaded` (unmuted autoplay without gesture) and attached to `pointerdown`. Confirms `#music-status` is hidden inside a closed popover (`#sound-settings`).

### S-003: Unit Test Suite for Background Music
- Family: IMPLEMENTATION
- URL or locator: `tests/background-music.test.ts`
- Date/version: Current repository state (2026-10)
- Access method: Direct file read and execution via `bun test`
- Used for: Verification of expected behavior, mock harness contract, readiness race test `'entering before the API is ready skips the welcome and never starts it later'`
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Demonstrates that the test harness mocks `scope.YT.Player` in-memory with synthetic events (`h.event('onAutoplayBlocked')`). Verifies that entering before API readiness intentionally skips La Purga completely (`playCount === 0`).

### S-004: Root Layout and Document Shell
- Family: IMPLEMENTATION
- URL or locator: `src/layouts/Layout.astro`
- Date/version: Current repository state (2026-10)
- Access method: Direct file read via `read` tool
- Used for: Document-level metadata, viewport settings, stylesheet configuration, and verification of Referrer-Policy
- Usefulness: SUPPORTING
- Confidence impact: HIGH
- Notes: Confirms no custom `<meta name="referrer">` tag is set. Browsers default to `strict-origin-when-cross-origin`.

### S-005: Historical Architecture Decision Record
- Family: IMPLEMENTATION
- URL or locator: `memory:186`
- Date/version: 2026-10-18 01:24:45
- Access method: `memory_get` tool
- Used for: Contextual history of YouTube player integration, replacement of Kevin MacLeod tracks, rationale for Saw looping on enter, and mention of prior "Chrome 153 trusted-click checks"
- Usefulness: CONTEXT
- Confidence impact: MEDIUM
- Notes: Historical memory notes that prior validation used "trusted-click checks" that verified La Purga state 1 before entry. In manual or automated testing, clicking the document before clicking "ENTRAR" bypassed the immediate termination flaw.

### S-006: Official YouTube IFrame Player API Specification
- Family: PRIMARY
- URL or locator: `https://developers.google.com/youtube/iframe_api_reference`
- Date/version: Current API documentation (retrieved 2026-10)
- Access method: Primary reference analysis and script inspection
- Used for: Verification of valid player events, parameter behavior (`autoplay`, `origin`, `enablejsapi`), error codes (2, 5, 100, 101, 150), and verification that `onAutoplayBlocked` does not exist in the official API
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Standard YouTube events are strictly: `onReady`, `onStateChange`, `onPlaybackQualityChange`, `onPlaybackRateChange`, `onError`, `onApiChange`. YouTube provides no `onAutoplayBlocked` event; blocked playback silently fails or leaves state in `unstarted` (-1) or `paused` (2).

### S-007: YouTube Embed Playability & Referer Verification (`GBdGo3YgKdc` & `LxZrXaBr9zs`)
- Family: PRIMARY
- URL or locator: `https://www.youtube.com/embed/GBdGo3YgKdc` and `https://www.youtube.com/embed/LxZrXaBr9zs`
- Date/version: Tested 2026-10-18
- Access method: HTTP GET requests with custom User-Agent, Origin, and Referer headers via Python script
- Used for: Verifying video status, embeddability, region restrictions, and behavior with/without Referer header
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Confirmed `GBdGo3YgKdc` returns `previewPlayabilityStatus: {'status': 'OK', 'playableInEmbed': True}` when called with a valid `Referer`. Omitting `Referer` produces Error 153 (`PLAYABILITY_ERROR_CODE_EMBEDDER_IDENTITY_MISSING_REFERRER`). Video is embeddable across ES, MX, AR, and US.

### S-008: W3C / WHATWG Autoplay Policy and Transient User Activation Specs
- Family: RESEARCH
- URL or locator: `https://developer.chrome.com/blog/autoplay/`, `https://html.spec.whatwg.org/multipage/interaction.html#tracking-user-activation`
- Date/version: Modern specification (Chrome 66+, WebKit 2018+, Gecko 2019+)
- Access method: Technical documentation review
- Used for: Evaluation of browser-enforced unmuted autoplay restrictions, transient activation lifetimes, and cross-origin iframe autoplay delegation rules
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Browsers strictly prohibit unmuted audio playback without a preceding user gesture (click, tap, keypress). A programmatic call on `DOMContentLoaded` or inside `onReady` without an active user gesture promise throws a `DOMException` or halts playback silently.

### S-009: YouTube Widget API Library (`www-widgetapi.js`)
- Family: PRIMARY
- URL or locator: `https://www.youtube.com/s/player/0229cd64/www-widgetapi.vflset/www-widgetapi.js`
- Date/version: Version 2.20261016.01.00
- Access method: Direct download and regex inspection via Python script
- Used for: Verifying iframe generation attributes (`allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"`), origin handling, and listener dispatching
- Usefulness: MATERIAL
- Confidence impact: HIGH
- Notes: Confirmed that the API injects `allow="... autoplay ..."` on the iframe. Does not contain any listener or trigger for `onAutoplayBlocked`. Does not evaluate `opacity: 0` or `IntersectionObserver`.
