import { afterEach, expect, test } from 'bun:test';
import { setupBackgroundMusic } from '../src/lib/background-music';

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
afterEach(() => {
  globalThis.window = originalWindow;
  globalThis.document = originalDocument;
});

function harness(loaded = true) {
  let options: any;
  let playCount = 0;
  let volume = -1;
  const calls: string[] = [];
  let playlist: unknown;
  const scripts: any[] = [];
  const player = {
    playVideo() { playCount++; },
    setVolume(value: number) { volume = value; },
    stopVideo() { calls.push('stop'); },
    loadPlaylist(value: unknown) { calls.push('load'); playlist = value; },
    setLoop(value: boolean) { calls.push(`loop:${value}`); },
  };
  const Player = function (_container: unknown, settings: unknown) { options = settings; return player; };
  const scope: any = loaded ? { YT: { Player } } : {};
  globalThis.window = scope;
  globalThis.document = {
    createElement: () => ({}),
    head: { append: (script: unknown) => scripts.push(script) },
  } as unknown as Document;
  const status = { textContent: '' } as HTMLElement;
  const music = setupBackgroundMusic({} as HTMLElement, 0.35, status);
  return {
    music, status, scripts, scope, player, calls,
    get playlist() { return playlist; },
    ready: () => options.events.onReady({ target: player }),
    event: (name: string, data?: number) => options.events[name]({ target: player, data }),
    load() { scope.YT = { Player }; scope.onYouTubeIframeAPIReady(); },
    get options() { return options; },
    get playCount() { return playCount; },
    get volume() { return volume; },
  };
}

test('plays La Purga only once during the welcome, without a playlist or radio', () => {
  const h = harness();
  expect(h.options.videoId).toBe('GBdGo3YgKdc');
  expect(h.options.playerVars.loop).toBe(0);
  expect(h.options.playerVars.playlist).toBeUndefined();
  expect(h.options.playerVars.autoplay).toBe(0);
  expect(h.playCount).toBe(0);
  h.music.play();
  expect(h.playCount).toBe(0);
  h.ready();
  expect(h.playCount).toBe(1);
  expect(h.volume).toBe(35);
  h.event('onStateChange', 0);
  h.music.play();
  expect(h.playCount).toBe(1);
});

test('stops the welcome and plays only the second video in a loop when the game starts', () => {
  const h = harness();
  h.ready();
  h.music.play();
  h.music.startGame();
  expect(h.calls).toEqual(['stop', 'load', 'loop:true']);
  expect(h.playlist).toEqual({ playlist: ['LxZrXaBr9zs'], index: 0, startSeconds: 0 });
  h.event('onStateChange', 1);
  expect(h.status.textContent).toContain('Saw');
  h.music.startGame();
  expect(h.calls).toHaveLength(3);
});

test('entering before the API is ready skips the welcome and never starts it later', () => {
  const h = harness(false);
  h.music.play();
  h.music.startGame();
  h.load();
  h.ready();
  expect(h.playCount).toBe(0);
  expect(h.calls).toEqual(['stop', 'load', 'loop:true']);
  expect(h.playlist).toEqual({ playlist: ['LxZrXaBr9zs'], index: 0, startSeconds: 0 });
});

test('preserves the music slider including volume changes before readiness and mute', () => {
  const h = harness();
  h.music.setVolume(0.6);
  h.ready();
  expect(h.volume).toBe(60);
  h.music.setVolume(0);
  expect(h.volume).toBe(0);
  h.music.setVolume(2);
  expect(h.volume).toBe(100);
  h.music.setVolume(Number.NaN);
  expect(h.volume).toBe(0);
});

test('loads the iframe API and retains a play request made before it arrives', () => {
  const h = harness(false);
  expect(h.scripts).toHaveLength(1);
  expect(h.scripts[0].src).toBe('https://www.youtube.com/iframe_api');
  h.music.play();
  h.load();
  h.ready();
  expect(h.playCount).toBe(1);
});

test('reports autoplay blocking and embedding errors instead of claiming playback', () => {
  const h = harness();
  h.ready();
  h.event('onAutoplayBlocked');
  expect(h.status.textContent).toContain('clic');
  h.music.play();
  expect(h.playCount).toBe(1);
  h.event('onError', 101);
  expect(h.status.textContent).toContain('101');
  expect(h.status.textContent).toContain('YouTube');
  h.event('onStateChange', 1);
  expect(h.status.textContent).toContain('reproduciendo');
});

test('reports an unavailable API script without breaking the game', () => {
  const h = harness(false);
  h.scripts[0].onerror();
  expect(h.status.textContent).toContain('No se pudo');
  expect(() => h.music.play()).not.toThrow();
});

test('wires an invisible non-interactive player and retries playback on user interaction', async () => {
  const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();
  expect(page).toContain('id="youtube-music-player"');
  expect(page).toContain('id="music-status"');
  expect(page).not.toContain('id="bg-music-audio"');
  expect(page).not.toContain('id="bg-music-next-audio"');
  expect(page).toMatch(/\.youtube-music\s*\{[^}]*opacity:\s*0/s);
  expect(page).toMatch(/\.youtube-music\s*\{[^}]*pointer-events:\s*none/s);
  expect(page).toContain("window.addEventListener('pointerdown', ensureBackgroundMusic");
  const enter = page.slice(page.indexOf("welcomeEnterBtn.addEventListener('click'"), page.indexOf('// Initialize the welcome'));
  expect(enter).toContain('backgroundMusic.startGame()');
});
