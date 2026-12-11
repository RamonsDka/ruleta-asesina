import { expect, test } from 'bun:test';
import * as roulette from '../src/lib/roulette';

const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();
const script = new Bun.Transpiler({ loader: 'ts' }).transformSync(
  page.match(/<script>([\s\S]*?)<\/script>/)![1].replace(/^  import [\s\S]*?;\n/gm, ''),
);

function browser() {
  const requests: string[] = [];
  const audio: { src: string; loop: boolean; volume: number; playCount: number }[] = [];
  const frames: FrameRequestCallback[] = [];
  const timers: (() => void)[] = [];
  const handlers = new Map<string, () => void>();
  const elements = new Map<string, ReturnType<typeof makeElement>>();
  const context = new Proxy({ createRadialGradient: () => ({ addColorStop() {} }) }, {
    get: (target, key) => Reflect.get(target, key) ?? (() => {}),
  });
  function makeElement(id = '') {
    const tag = page.match(new RegExp(`<[^>]+\\bid="${id}"[^>]*>`))?.[0] ?? '';
    const classes = new Set(tag.match(/\bclass="([^"]*)"/)?.[1].split(' ') ?? []);
    return {
      textContent: '', innerHTML: '', style: {}, hidden: /\bhidden\b/.test(tag),
      disabled: /\bdisabled\b/.test(tag), value: tag.match(/\bvalue="([^"]*)"/)?.[1] ?? (id === 'participants-input' ? '' : '1'),
      width: 760, height: 760, currentTime: 0,
      classList: {
        add: (...names: string[]) => names.forEach(name => classes.add(name)),
        remove: (...names: string[]) => names.forEach(name => classes.delete(name)),
        contains: (name: string) => classes.has(name),
        toggle: (name: string, enabled: boolean) => enabled ? classes.add(name) : classes.delete(name),
      },
      addEventListener: (name: string, fn: () => void) => handlers.set(`${id}:${name}`, fn),
      getContext: () => id === 'blood-canvas' ? null : context,
      querySelector: (selector: string) => element(selector),
      append() {}, appendChild() {}, setAttribute() {}, focus() {},
    };
  }
  function element(id: string) {
    if (!elements.has(id)) elements.set(id, makeElement(id));
    return elements.get(id)!;
  }
  const globals = {
    ...roulette,
    document: {
      getElementById: element, querySelector: element, createElement: () => makeElement(),
      head: { append: (script: HTMLScriptElement) => requests.push(script.src) },
    },
    window: { addEventListener() {} },
    Audio: class {
      preload = '';
      loop = false;
      volume = 1;
      currentTime = 0;
      playCount = 0;
      constructor(public src: string) { audio.push(this); }
      pause() {}
      play() { this.playCount++; return Promise.resolve(); }
    },
    fetch: async (url: string) => { requests.push(url); return new Response(null, { status: 404 }); },
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
    performance: { now: () => 0 },
    setTimeout: (callback: () => void) => timers.push(callback),
    clearTimeout() {},
  };
  new Function(...Object.keys(globals), script)(...Object.values(globals));
  function event(id: string, name = 'click') { handlers.get(`${id}:${name}`)!(); }
  function roster(value: string) {
    element('participants-input').value = value;
    event('participants-input', 'input');
  }
  return { element, event, roster, requests, audio, frames, timers };
}

for (const id of ['spin-btn', 'center-spin-btn']) {
  test(`${id} rejects an empty roster and spins immediately after entering names`, () => {
    const { element, event, roster, frames, timers } = browser();
    expect(element(id).disabled).toBe(true);
    event(id);
    expect(frames).toHaveLength(0);
    expect(element('stat-turn').textContent).toBe('0');
    expect(element('stat-slices').textContent).toBe('0');
    expect(element('turn-status').textContent).toBe('Escribí al menos un participante en la lista para activar la ruleta.');

    roster('Ana\nBeto\nCarlos');
    expect(element(id).disabled).toBe(false);
    expect(element(id).classList.contains('hidden')).toBe(false);
    expect(element('.center-text').textContent).toBe('GIRAR');
    expect(element('turn-status').textContent).toBe('Ruleta lista: 3 jugadores · 3 sectores · Meta: 1 ganador(es).');
    event(id);
    expect(element('spin-frame').hidden).toBe(false);
    expect(element('spin-btn').disabled).toBe(true);
    expect(element('center-spin-btn').disabled).toBe(true);
    frames.shift()!(60_000);
    timers.shift()!();
    expect(element('stat-turn').textContent).toBe('1');
    expect(element('stat-alive').textContent).toBe('2/3');
    expect(element('roster-summary').textContent).toBe('2 vivos · 1 💀');
    expect(element('murder-modal').classList.contains('hidden')).toBe(false);
  });
}

test('renders without preparation or participant-import controls and makes no service requests', () => {
  const { requests, element, event, roster, audio } = browser();
  expect(requests).toEqual([]);
  expect(page).not.toMatch(/id="(?:generate-main-btn|sidebar-generate-btn|btn-import-discord|btn-kick-start|kick-keyword-input|vol-voice)"/);
  expect(page).not.toMatch(/GENERAR RECURSOS|!ruleta|tratamiento de voz/i);
  const music = audio.find(track => track.src === '/audio/music-01.mp3')!;
  expect(music.loop).toBe(true);
  expect(music.playCount).toBe(0);
  event('welcome-enter-btn');
  expect(music.playCount).toBe(1);
  expect(music.volume).toBe(0.35);
  expect(audio.every(track => track.src.startsWith('/audio/'))).toBe(true);
  element('vol-music').value = '0';
  event('vol-music', 'input');
  expect(music.volume).toBe(0);
  roster('Ana\nBeto');
  event('spin-btn');
  expect(requests).toEqual([]);
});

test('retains lives, winner goal, shuffle, roster and reset controls', () => {
  const { element, event, roster, frames, timers } = browser();
  roster('Ana\nBeto\nCarlos');
  element('lives-select').value = '2';
  event('lives-select', 'change');
  element('winners-select').value = '2';
  event('winners-select', 'change');
  expect(element('stat-slices').textContent).toBe('6');
  expect(element('stat-winners-goal').textContent).toBe('2 🏆');
  expect(element('shotgun-btn').disabled).toBe(false);
  event('shuffle-btn');
  frames.shift()!(1000);
  expect(element('stat-slices').textContent).toBe('6');
  expect(element('stat-turn').textContent).toBe('0');
  event('open-roster-modal-btn');
  expect(element('roster-modal').classList.contains('hidden')).toBe(false);
  event('close-roster-modal-btn');
  expect(element('roster-modal').classList.contains('hidden')).toBe(true);
  event('spin-btn');
  frames.shift()!(60_000);
  timers.shift()!();
  expect(element('stat-slices').textContent).toBe('5');
  event('reset-btn');
  expect(element('stat-slices').textContent).toBe('6');
  expect(element('stat-turn').textContent).toBe('0');
  expect(element('stat-winners-goal').textContent).toBe('2 🏆');
});

test('continues from elimination to winners and game over without waiting for narration', () => {
  const { element, event, roster, frames, timers, requests } = browser();
  roster('Ana\nBeto');
  event('spin-btn');
  frames.shift()!(60_000);
  timers.shift()!();
  expect(element('murder-modal').classList.contains('hidden')).toBe(false);
  expect(element('winner-modal').classList.contains('hidden')).toBe(true);
  event('murder-close-btn');
  expect(element('winner-modal').classList.contains('hidden')).toBe(false);
  expect(['Ana', 'Beto']).toContain(element('winners-names').textContent);
  event('winner-finish-btn');
  expect(element('winner-finish-btn').disabled).toBe(true);
  expect(element('nuke-modal').classList.contains('hidden')).toBe(true);
  timers.shift()!(); // Clear the elimination animation.
  timers.shift()!(); // Finish the visual threat.
  expect(element('winner-modal').classList.contains('hidden')).toBe(true);
  expect(element('nuke-modal').classList.contains('hidden')).toBe(false);
  expect(element('stat-alive').textContent).toBe('0/2');
  expect(requests).toEqual([]);
  event('nuke-close-btn');
  expect(element('nuke-modal').classList.contains('hidden')).toBe(true);
  expect(element('stat-alive').textContent).toBe('2/2');
});
