import { describe, expect, test } from 'bun:test';
import {
  buildVoicePhrase, createShuffledPicker, getVoiceClipKey, getVoiceResourcePlan,
  inferVoiceGender, resolveVoiceGender, SPIN_PHRASES, voiceEventForHit,
  getVoiceUrl, isVoiceResponseCurrent, getGenericVoiceResourcePlan,
} from '../src/lib/horror-voice';

describe('haunted house narration', () => {
  test('infers familiar names conservatively and honors corrections', () => {
    expect(inferVoiceGender('  Sofía Pérez ')).toBe('feminine');
    expect(inferVoiceGender('Matías')).toBe('masculine');
    expect(inferVoiceGender('María José')).toBe('feminine');
    expect(inferVoiceGender('José María')).toBe('masculine');
    expect(inferVoiceGender('Alex')).toBe('neutral');
    expect(inferVoiceGender('j0k3r')).toBe('neutral');
    expect(inferVoiceGender('Usuarioa')).toBe('neutral');
    expect(resolveVoiceGender('Andrea', 'masculine')).toBe('masculine');
    expect(resolveVoiceGender('Ana', 'neutral')).toBe('neutral');
  });

  test('uses the correct event for zero, one, and multiple remaining lives', () => {
    expect(voiceEventForHit(0)).toBe('kill');
    expect(voiceEventForHit(1)).toBe('last-life');
    expect(voiceEventForHit(2)).toBe('hit');
    const phrase = buildVoicePhrase({ name: 'Ana', event: 'last-life' });
    expect(phrase).toContain('solo te queda una vida');
    expect(phrase).not.toContain('Te quedan 2');
    expect(buildVoicePhrase({ name: 'Ana', event: 'hit', remainingLives: 3 })).toContain('Te quedan 3 vidas');
  });

  test('matches grammatical treatment without changing the narrator', () => {
    expect(buildVoicePhrase({ name: 'Ana', event: 'kill' })).toContain('eliminada');
    expect(buildVoicePhrase({ name: 'Lucas', event: 'kill' })).toContain('eliminado');
    expect(buildVoicePhrase({ name: 'Alex', event: 'kill' })).not.toMatch(/eliminad[oa]/);
    expect(buildVoicePhrase({ name: 'Ana', event: 'win' })).toContain('la ganadora');
    expect(buildVoicePhrase({ name: 'Lucas', event: 'win' })).toContain('el ganador');
    expect(buildVoicePhrase({ name: 'Ana', event: 'win', plural: true })).toContain('Los sobrevivientes');
    expect(buildVoicePhrase({ name: 'Ana', event: 'win' })).toContain('nadie está a salvo aquí');
  });

  test('prepares all reachable life warnings and variants, without unused hit clips', () => {
    const suddenDeath = getVoiceResourcePlan('Ana', 'feminine', 1);
    expect(suddenDeath.some(r => r.event === 'last-life' || r.event === 'hit')).toBe(false);
    const plan = getVoiceResourcePlan('Ana', 'feminine', 5);
    expect(plan.filter(r => r.event === 'last-life')).toHaveLength(2);
    expect(plan.filter(r => r.event === 'kill')).toHaveLength(2);
    expect(plan.filter(r => r.event === 'hit').map(r => r.remainingLives)).toEqual([2, 3, 4]);
  });

  test('invalidates cached audio after gender or life-count changes and avoids name slug collisions', () => {
    const base = { name: 'Andrea', event: 'hit' as const, remainingLives: 2 };
    expect(getVoiceClipKey({ ...base, gender: 'feminine' })).not.toBe(getVoiceClipKey({ ...base, gender: 'masculine' }));
    expect(getVoiceClipKey(base)).not.toBe(getVoiceClipKey({ ...base, remainingLives: 3 }));
    expect(getVoiceClipKey({ ...base, name: 'Ána' })).not.toBe(getVoiceClipKey({ ...base, name: 'Ana' }));
  });

  test('keeps generic announcements separate from participant preparation', () => {
    const generic = getGenericVoiceResourcePlan();
    expect(generic.filter(r => r.event === 'spin')).toHaveLength(6);
    expect(generic.map(r => r.event)).not.toContain('welcome');
    expect(generic.map(r => r.event)).toContain('start');
    expect(generic.map(r => r.event)).toContain('nuke');
    expect(generic.every(r => r.name === '')).toBe(true);
    expect(generic.map(r => r.event)).toContain('game-over');
    expect(new Set(generic.map(getVoiceClipKey)).size).toBe(9);
    const personal = getVoiceResourcePlan('Ana', 'feminine', 5);
    expect(personal.every(r => r.name === 'Ana')).toBe(true);
    expect(personal.every(r => !generic.some(g => g.event === r.event))).toBe(true);
  });

  test('uses natural punctuation and a new cache version for the faster narration', () => {
    const requests = [...getGenericVoiceResourcePlan(), ...getVoiceResourcePlan('Ana', 'feminine', 5)];
    for (const request of requests) {
      expect(buildVoicePhrase(request)).not.toMatch(/\.{3}|…/);
      expect(getVoiceClipKey(request)).toStartWith('horror-v5-');
    }
  });

  test('versions voice URLs by the exact phrase so legacy browser cache cannot replace a spin announcement', () => {
    const request = { name: '', event: 'spin' as const, variant: 0 };
    const url = new URL(getVoiceUrl(request, 'http://192.168.0.100:4321/?old=true#arena'));
    expect(url.origin).toBe('http://192.168.0.100:4322');
    expect(url.pathname).toBe('/speak');
    expect(url.hash).toBe('');
    expect(url.searchParams.get('clip')).toBe(getVoiceClipKey(request));
    expect(url.searchParams.get('event')).toBe('spin');
    expect(url.searchParams.get('old')).toBeNull();
    expect(getVoiceUrl({ ...request, variant: 1 }, url.href)).not.toBe(url.href);
    const outcome = { name: 'Andrea', event: 'kill' as const, gender: 'masculine' as const };
    expect(getVoiceUrl(outcome, url.href)).not.toBe(getVoiceUrl({ ...outcome, gender: 'feminine' }, url.href));
  });

  test('rejects legacy or mismatched voice responses even if they contain a valid MP3', () => {
    const request = { name: '', event: 'spin' as const, variant: 0 };
    const legacy = new Response('old elimination audio', { headers: { 'Content-Type': 'audio/mpeg' } });
    expect(isVoiceResponseCurrent(request, legacy)).toBe(false);
    const wrongClip = new Response('wrong audio', { headers: {
      'Content-Type': 'audio/mpeg', 'X-Voice-Clip-Key': getVoiceClipKey({ name: 'Jugador', event: 'kill' }),
    } });
    expect(isVoiceResponseCurrent(request, wrongClip)).toBe(false);
    const correct = new Response('current spin audio', { headers: {
      'Content-Type': 'audio/mpeg', 'X-Voice-Clip-Key': getVoiceClipKey(request),
    } });
    expect(isVoiceResponseCurrent(request, correct)).toBe(true);
    const pending = new Response('Generando voz', { status: 202 });
    expect(isVoiceResponseCurrent(request, pending)).toBe(false);
  });

  test('provides six distinct hunter lines and never repeats at cycle boundaries', () => {
    expect(SPIN_PHRASES).toHaveLength(6);
    expect(new Set(SPIN_PHRASES).size).toBe(6);
    const pick = createShuffledPicker(SPIN_PHRASES, () => 0);
    let previous = '';
    for (let cycle = 0; cycle < 3; cycle++) {
      const heard: string[] = [];
      for (let i = 0; i < 6; i++) {
        const phrase = pick();
        expect(phrase).not.toBe(previous);
        previous = phrase;
        heard.push(phrase);
      }
      expect(new Set(heard).size).toBe(6);
    }
  });

  test('uses the requested final threat followed by a separate English game-over announcement', () => {
    expect(buildVoicePhrase({ name: '', event: 'nuke' })).toBe('¿Pensaste que iba a terminar acá? Ganaste, pero una muerte más lenta. Nadie sobrevive a esta ruleta. Nos vamos todos al infierno.');
    expect(buildVoicePhrase({ name: '', event: 'game-over' })).toBe('Game over for everyone.');
  });

  test('leaves only YouTube at startup without the welcome or entrance narration', async () => {
    const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();
    expect(page).not.toContain('welcome-horror-audio');
    expect(page).not.toContain('playWelcomeHorrorVoice');
    expect(page).not.toContain('welcome-voice-btn');
    expect(page).not.toContain("playPreparedVoice({ name: '', event: 'start' })");
    expect(page).toContain('id="youtube-music-player"');
  });

  test('wires last-life warnings, manual treatment and generated spin clips into the game', async () => {
    const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();
    expect(page.includes('voiceEventForHit(outcome.remainingLives)')).toBe(true);
    expect(page.includes('voice-gender-choice')).toBe(true);
    expect(page.includes("event: 'spin'")).toBe(true);
    expect(page.includes('getVoiceResourcePlan')).toBe(true);
    expect(page.includes('toPlayerSlug')).toBe(false);
    const buttonHandler = page.slice(page.indexOf('async function generateAllVoiceResources()'), page.indexOf('function playPreparedVoice('));
    expect(buttonHandler.includes('SPIN_PHRASES')).toBe(false);
    expect(buttonHandler.includes('getGenericVoiceResourcePlan')).toBe(false);
    expect(page.includes('void loadGenericVoices()')).toBe(true);
  });
});
