import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGameState, canStartSpin, replaceImportedParticipants } from '../src/lib/roulette';

const indexPath = join(import.meta.dir, '../src/pages/index.astro');
const indexContent = readFileSync(indexPath, 'utf-8');

function createKickImportHarness(fetchFn: (...args: any[]) => Promise<any>, initialText = '', browser: any = { speechSynthesis: null }) {
  let isSpinning = false;
  let isShuffling = false;
  let isGeneratingResources = false;
  let isImportingDiscord = false;
  let isCollectingKick = false;
  let kickPollInterval: any = null;
  let finalePhase = 'playing';
  let activeVoiceAudio: any = null;
  let generatedSignature: any = null;
  let currentRotation = 0;
  let highlightedSliceIndex: any = null;
  let hasPlayedWinnerVoiceThisRound = false;

  const winnerModal = { classList: { add() {} } };
  const murderModal = { classList: { add() {} } };
  const nukeModal = { classList: { add() {} } };
  const participantsInput = { value: initialText, disabled: false };
  const livesSelect = { value: '3', disabled: false };
  const winnersSelect = { value: '1', disabled: false };
  const turnStatus = { textContent: '', innerHTML: '' };
  const kickKeywordInput = { value: '!ruleta', disabled: false };
  const kickStatusBadge = {
    textContent: '0 en chat',
    style: { display: 'none' },
    classList: { add() {}, remove() {} },
  };
  const btnKickStart = { textContent: '🟢 Iniciar Convocatoria Kick', style: { display: 'inline-flex' }, disabled: false };
  const btnKickStop = { textContent: '🛑 Detener e Importar', style: { display: 'none' }, disabled: true };
  const btnImportKick = { textContent: '🟢 Que vengan los de Kick', disabled: false };
  const btnImportDiscord = { textContent: '🎧 Traer a los de la sala', disabled: false };

  let state = createGameState(participantsInput.value, 3, 1);
  const hideWoundBanner = () => {};
  const renderUI = () => {};

  const currentContent = readFileSync(indexPath, 'utf-8');
  const reloadSource = currentContent.slice(
    currentContent.indexOf('  function reloadFromInputs()'),
    currentContent.indexOf('  function updateWinnersGoalOnly()')
  );
  const kickStartSource = currentContent.slice(
    currentContent.indexOf('  async function startKickRollCall()'),
    currentContent.indexOf('  async function stopKickRollCallAndImport()')
  );
  const kickStopSource = currentContent.slice(
    currentContent.indexOf('  async function stopKickRollCallAndImport()'),
    currentContent.indexOf('  // Automatic real-time synchronization')
  );

  const transpiler = new Bun.Transpiler({ loader: 'ts' });
  const authorizationSource = currentContent.slice(
    currentContent.indexOf('  async function finishKickAuthorization()'),
    currentContent.indexOf('  async function startKickRollCall()')
  );
  const combined = `
    ${reloadSource}
    ${authorizationSource}
    ${kickStartSource}
    ${kickStopSource}
    return {
      getCollecting: () => isCollectingKick,
      setCollecting: (val) => { isCollectingKick = val; },
      getState: () => state,
      reloadFromInputs,
      startKickRollCall,
      finishKickAuthorization,
      stopKickRollCallAndImport,
      participantsInput,
      turnStatus,
      kickKeywordInput,
      kickStatusBadge,
      btnKickStart,
      btnKickStop,
      btnImportKick
    };
  `;
  const code = transpiler.transformSync(combined);

  const scope = {
    isSpinning,
    isShuffling,
    isGeneratingResources,
    isImportingDiscord,
    isCollectingKick,
    kickPollInterval,
    finalePhase,
    activeVoiceAudio,
    generatedSignature,
    currentRotation,
    highlightedSliceIndex,
    hasPlayedWinnerVoiceThisRound,
    winnerModal,
    murderModal,
    nukeModal,
    participantsInput,
    livesSelect,
    winnersSelect,
    turnStatus,
    kickKeywordInput,
    kickStatusBadge,
    btnKickStart,
    btnKickStop,
    btnImportKick,
    btnImportDiscord,
    state,
    hideWoundBanner,
    renderUI,
    fetch: fetchFn,
    createGameState,
    replaceImportedParticipants,
    canStartSpin,
    window: browser,
    fetch: fetchFn,
    clearInterval: () => {},
    setInterval: () => 123,
    AbortSignal: { timeout: () => undefined },
  };

  const fn = new Function(...Object.keys(scope), code);
  return fn(...Object.values(scope));
}

describe('MINI-004: Frontend Kick Roll-Call Integration', () => {
  describe('Markup & UI Controls', () => {
    test('contains editable keyword text input with default value and placeholder', () => {
      const inputMatch = indexContent.match(/<input[^>]*id="kick-keyword-input"[^>]*>/);
      expect(inputMatch).not.toBeNull();
      const tag = inputMatch![0];
      expect(tag).toContain('type="text"');
      expect(tag).toContain('value="!ruleta"');
      expect(tag).toContain('Palabra clave');
    });

    test('contains Kick status badge and start/stop roll-call action buttons', () => {
      expect(indexContent).toMatch(/id="kick-status-badge"/);
      expect(indexContent).toMatch(/id="btn-kick-start"/);
      expect(indexContent).toMatch(/id="btn-kick-stop"/);
    });

    test('contains Kick signature green styling and active pulse animation', () => {
      expect(indexContent).toMatch(/\.kick-keyword-input|\.btn-kick-start|\.kick-status-badge/);
      expect(indexContent).toMatch(/#53fc18|#00e701/);
    });
  });

  describe('State Management & Action Guarding', () => {
    test('declares isCollectingKick and wires it into state guards', () => {
      expect(indexContent).toContain('let isCollectingKick = false');
      // Guarding game lifecycle functions
      expect(indexContent).toMatch(/function reloadFromInputs\(\)[\s\S]*?isCollectingKick/);
      expect(indexContent).toMatch(/function updateWinnersGoalOnly\(\)[\s\S]*?isCollectingKick/);
      expect(indexContent).toMatch(/function animateShuffle\(\)[\s\S]*?isCollectingKick/);
      expect(indexContent).toMatch(/function triggerNuclearFinale\(\)[\s\S]*?isCollectingKick/);
      expect(indexContent).toMatch(/function spinWheel\(\)[\s\S]*?isCollectingKick/);
      expect(indexContent).toMatch(/function generateAllVoiceResources\(\)[\s\S]*?isCollectingKick/);
    });

    test('communicates with Kick companion on port 4324 for start, status polling, and stop', () => {
      expect(indexContent).toContain('127.0.0.1:4324/rollcall/start');
      expect(indexContent).toContain('127.0.0.1:4324/rollcall/status');
      expect(indexContent).toContain('127.0.0.1:4324/rollcall/stop');
      expect(indexContent).toMatch(/No se pudo conectar con el asistente de Kick/);
      expect(indexContent).toMatch(/bun scripts\/kick-companion\.ts/);
    });
  });

  describe('Behavioral Roll-Call Flow & Companion Communication', () => {
    test('startKickRollCall initiates collection, updates UI and sets isCollectingKick lock', async () => {
      let postedUrl = '';
      let postedBody: any = null;

      const harness = createKickImportHarness(async (url: string, init?: any) => {
        if (url.endsWith('/auth/status')) return { ok: true, json: async () => ({ subscribed: true }) };
        postedUrl = url;
        postedBody = JSON.parse(init?.body || '{}');
        return {
          ok: true,
          json: async () => ({ success: true, keyword: '!ruleta' }),
        };
      });

      expect(harness.getCollecting()).toBe(false);

      await harness.startKickRollCall();

      expect(postedUrl).toBe('http://127.0.0.1:4324/rollcall/start');
      expect(postedBody).toEqual({ keyword: '!ruleta' });
      expect(harness.getCollecting()).toBe(true);
      expect(harness.btnKickStart.style.display).toBe('none');
      expect(harness.btnKickStop.style.display).toBe('inline-flex');
      expect(harness.btnKickStop.disabled).toBe(false);
      expect(harness.turnStatus.textContent).toContain('Convocatoria Kick iniciada');
    });

    test('stopKickRollCallAndImport populates roster with single tagged entries and reloads wheel', async () => {
      const harness = createKickImportHarness(async () => {
        return {
          ok: true,
          json: async () => ({
            success: true,
            count: 2,
            members: ['Alice (kick)', 'Bob (kick)'],
          }),
        };
      });

      harness.setCollecting(true);
      expect(harness.getCollecting()).toBe(true);

      await harness.stopKickRollCallAndImport();

      expect(harness.getCollecting()).toBe(false);
      expect(harness.participantsInput.value).toBe('Alice (kick)\nBob (kick)');
      expect(harness.getState().participants).toHaveLength(2);
      expect(harness.turnStatus.textContent).toContain('Se importaron 2 participantes de Kick (una entrada por usuario)');
      expect(harness.btnKickStart.style.display).toBe('inline-flex');
      expect(harness.btnKickStop.style.display).toBe('none');
    });

    test('preserves Discord roster and panel values through Kick OAuth redirect', async () => {
      const saved = new Map<string, string>();
      let destination = '';
      const browser = {
        speechSynthesis: null,
        location: { search: '', pathname: '/', assign: (url: string) => { destination = url; } },
        history: { replaceState() {} },
        sessionStorage: {
          setItem: (key: string, value: string) => saved.set(key, value),
          getItem: (key: string) => saved.get(key) ?? null,
          removeItem: (key: string) => saved.delete(key),
        },
      };
      const before = createKickImportHarness(async (url: string) => ({
        ok: true, json: async () => url.endsWith('/auth/status')
          ? { subscribed: false } : { authorizationUrl: 'https://id.kick.com/oauth/authorize' },
      }), 'Manual\nAlice (discord)', browser);
      await before.startKickRollCall();
      expect(destination).toBe('https://id.kick.com/oauth/authorize');
      expect(saved.size).toBe(1);
      browser.location.search = '?code=test-code&state=test-state';
      const after = createKickImportHarness(async () => ({ ok: true, json: async () => ({ success: true }) }), '', browser);
      await after.finishKickAuthorization();
      expect(after.participantsInput.value).toBe('Manual\nAlice (discord)');
      expect(after.getState().participants).toHaveLength(2);
      expect(after.getState().initialLives).toBe(3);
      expect(saved.size).toBe(0);
    });

    test('Kick refresh replaces only Kick and deduplicates tagged names', async () => {
      const harness = createKickImportHarness(async () => ({
        ok: true, json: async () => ({ success: true, count: 3, members: ['Alice (kick)', 'Alice (kick)', 'Bob (kick)'] }),
      }), 'Manual\nAlice (discord)\nOld (kick)');
      harness.setCollecting(true);
      await harness.stopKickRollCallAndImport();
      expect(harness.participantsInput.value).toBe('Manual\nAlice (discord)\nAlice (kick)\nBob (kick)');
      expect(harness.getState().participants).toHaveLength(4);
      expect(harness.getState().initialLives).toBe(3);
      expect(harness.turnStatus.textContent).toContain('Se importaron 2 participantes');
      harness.setCollecting(true);
      await harness.stopKickRollCallAndImport();
      expect(harness.getState().participants).toHaveLength(4);
    });

    test('failed Kick import preserves every source and manual entries', async () => {
      const original = 'Manual\nAlice (discord)\nOld (kick)';
      const harness = createKickImportHarness(async () => {
        throw new Error('Connection refused');
      }, original);
      harness.setCollecting(true);
      await harness.stopKickRollCallAndImport();
      expect(harness.participantsInput.value).toBe(original);
      expect(harness.getState().participants).toHaveLength(3);
      expect(harness.getCollecting()).toBe(false);
    });

    test('empty Kick refresh removes only Kick entries', async () => {
      const harness = createKickImportHarness(async () => ({
        ok: true, json: async () => ({ success: true, count: 0, members: [] }),
      }), 'Manual\nAlice (discord)\nOld (kick)');
      harness.setCollecting(true);
      await harness.stopKickRollCallAndImport();
      expect(harness.participantsInput.value).toBe('Manual\nAlice (discord)');
      expect(harness.getState().participants).toHaveLength(2);
    });

    test('stopKickRollCallAndImport warns when 0 chatters registered', async () => {
      const harness = createKickImportHarness(async () => {
        return {
          ok: true,
          json: async () => ({
            success: true,
            count: 0,
            members: [],
          }),
        };
      }, 'Original\nParticipants');

      harness.setCollecting(true);
      await harness.stopKickRollCallAndImport();

      expect(harness.getCollecting()).toBe(false);
      // Original participants preserved
      expect(harness.participantsInput.value).toBe('Original\nParticipants');
      expect(harness.turnStatus.textContent).toContain('Ningún espectador escribió la palabra clave');
    });

    test('surfaces friendly connection error when companion is offline', async () => {
      const harness = createKickImportHarness(async () => {
        throw new Error('Connection refused');
      });

      await harness.startKickRollCall();

      expect(harness.getCollecting()).toBe(false);
      expect(harness.turnStatus.textContent).toContain('No se pudo conectar con el asistente de Kick (http://127.0.0.1:4324)');
      expect(harness.turnStatus.textContent).toContain('bun scripts/kick-companion.ts');
    });
  });
});
