import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canStartSpin, createGameState, replaceImportedParticipants } from '../src/lib/roulette';

const indexPath = join(import.meta.dir, '../src/pages/index.astro');
const indexContent = readFileSync(indexPath, 'utf-8');

function createImportHarness(fetchFn: (...args: any[]) => Promise<any>, initialText = '') {
  let isSpinning = false;
  let isShuffling = false;
  let isGeneratingResources = false;
  let isImportingDiscord = false;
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
  const btnImportDiscord = { textContent: '🎧 Traer a los de la sala', disabled: false };

  let state = createGameState(participantsInput.value, 3, 1);
  const hideWoundBanner = () => {};
  const renderUI = () => {};

  const currentContent = readFileSync(indexPath, 'utf-8');
  const reloadSource = currentContent.slice(
    currentContent.indexOf('  function reloadFromInputs()'),
    currentContent.indexOf('  function updateWinnersGoalOnly()')
  );
  const importSource = currentContent.slice(
    currentContent.indexOf('  async function importDiscordVoiceRoster()'),
    currentContent.indexOf('  // Automatic real-time synchronization')
  );

  const transpiler = new Bun.Transpiler({ loader: 'ts' });
  const combined = `
    ${reloadSource}
    ${importSource}
    return {
      getImporting: () => isImportingDiscord,
      getState: () => state,
      reloadFromInputs,
      importDiscordVoiceRoster,
      participantsInput,
      turnStatus,
      btnImportDiscord
    };
  `;
  const code = transpiler.transformSync(combined);

  const scope = {
    isSpinning,
    isShuffling,
    isGeneratingResources,
    isImportingDiscord,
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
    btnImportDiscord,
    state,
    hideWoundBanner,
    renderUI,
    createGameState,
    replaceImportedParticipants,
    canStartSpin,
    window: { speechSynthesis: null },
    fetch: fetchFn,
    AbortSignal: { timeout: () => undefined },
  };

  const fn = new Function(...Object.keys(scope), code);
  return fn(...Object.values(scope));
}

describe('MINI-001 & MINI-004: Frontend Action Buttons & Import Layout', () => {
  test('participants textarea initializes empty without hardcoded names', () => {
    // Should match <textarea id="participants-input" ...></textarea> with only whitespace/empty inside
    const textareaMatch = indexContent.match(/<textarea[^>]*id="participants-input"[^>]*>([\s\S]*?)<\/textarea>/);
    expect(textareaMatch).not.toBeNull();
    const content = textareaMatch![1].trim();
    expect(content).toBe('');
    expect(content).not.toContain('j0k3r');
    expect(content).not.toContain('Valentina');
  });

  test('contains Discord import action button with exact ID and text', () => {
    expect(indexContent).toMatch(/<button[^>]*id="btn-import-discord"[^>]*>\s*🎧 Traer a los de la sala\s*<\/button>/);
  });

  test('contains Kick roll-call panel with keyword input and start/stop controls', () => {
    expect(indexContent).toMatch(/<input[^>]*id="kick-keyword-input"[^>]*>/);
    expect(indexContent).toMatch(/<button[^>]*id="btn-kick-start"[^>]*>[\s\S]*?Iniciar Convocatoria Kick[\s\S]*?<\/button>/);
    expect(indexContent).toMatch(/<button[^>]*id="btn-kick-stop"[^>]*>[\s\S]*?Detener e Importar[\s\S]*?<\/button>/);
    expect(indexContent).not.toMatch(/id="btn-import-kick"/);
  });

  test('contains dark horror / forged-steel styles for import buttons', () => {
    expect(indexContent).toMatch(/\.btn-import-discord\s*\{/);
    expect(indexContent).toMatch(/\.btn-kick-start\s*\{/);
    expect(indexContent).toMatch(/\.import-buttons-row\s*\{/);
  });
});

describe('MINI-004: Frontend Import Flow & Inflight Guarding', () => {
  test('wires btn-import-discord event listener and guards against concurrent operations', () => {
    expect(indexContent).toContain('btnImportDiscord');
    expect(indexContent).toContain('isImportingDiscord');
    // Button disabled when busy (spinning, shuffling, generating, or importing)
    expect(indexContent).toMatch(/isImportingDiscord/);
    expect(indexContent).toContain("fetch('http://127.0.0.1:4323/roster'");
  });

  test('uses bounded fetch timeout of at least 100 seconds to prevent premature cancellation', () => {
    // Must exceed 90s stage sum
    const timeoutMatch = indexContent.match(/127\.0\.0\.1:4323\/roster[\s\S]*?AbortSignal\.timeout\((\d+)\)/);
    expect(timeoutMatch).not.toBeNull();
    const timeoutVal = Number(timeoutMatch![1]);
    expect(timeoutVal).toBeGreaterThanOrEqual(100000);
  });

  test('handles successful import: replaces only its source, reloads wheel, displays success message', () => {
    expect(indexContent).toContain("replaceImportedParticipants(participantsInput.value, data.members, 'discord')");
    expect(indexContent).toContain('reloadFromInputs()');
    expect(indexContent).toMatch(/Se importaron \$\{.*\} participantes de/);
  });

  test('handles empty roster: preserves existing textarea and warns user', () => {
    expect(indexContent).toMatch(/no tiene participantes para importar/);
  });

  test('handles failure or connection error: preserves textarea and shows guidance', () => {
    expect(indexContent).toMatch(/No se pudo conectar con el asistente local/);
  });

  test('guards wheel spin, shuffle, generation, and reset during pending import', () => {
    // Check that isImportingDiscord guards actions
    const scriptPart = indexContent.slice(indexContent.indexOf('<script>'));
    expect(scriptPart).toContain('isImportingDiscord');
    expect(scriptPart).toMatch(/if\s*\([^)]*isImportingDiscord[^)]*\)\s*return/);
  });

  test('behavioral: successful import response rebuilds state and wheel slices without being blocked by import lock', async () => {
    const harness = createImportHarness(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        channelName: 'Sala VIP',
        members: ['Alice', 'Bob', 'Carlos'],
      }),
    }), '');

    expect(harness.getState().slices).toHaveLength(0);
    expect(harness.getState().participants).toHaveLength(0);

    await harness.importDiscordVoiceRoster();

    // Textarea must be populated with newline-separated roster
    expect(harness.participantsInput.value).toBe('Alice (discord)\nBob (discord)\nCarlos (discord)');
    // Wheel state must be rebuilt with all slices (3 participants * 3 lives = 9 slices)
    expect(harness.getState().participants).toHaveLength(3);
    expect(harness.getState().participants.map((p: any) => p.name)).toEqual(['Alice (discord)', 'Bob (discord)', 'Carlos (discord)']);
    expect(harness.getState().slices).toHaveLength(9);
    // Success feedback rendered
    expect(harness.turnStatus.textContent).toContain('Se importaron 3 participantes de "Sala VIP"');
    // Lock released
    expect(harness.getImporting()).toBe(false);
    expect(harness.btnImportDiscord.textContent).toBe('🎧 Traer a los de la sala');
  });

  test('behavioral: Discord refresh replaces only Discord and deduplicates its new roster', async () => {
    const harness = createImportHarness(async () => ({
      ok: true, json: async () => ({ success: true, members: ['Alice', 'Alice', ' Bob ', 'Bob (discord)'] }),
    }), 'Manual\nOld (discord)\nAlice (kick)');
    await harness.importDiscordVoiceRoster();
    expect(harness.participantsInput.value).toBe('Manual\nAlice (kick)\nAlice (discord)\nBob (discord)');
    expect(harness.getState().participants).toHaveLength(4);
    expect(harness.getState().initialLives).toBe(3);
    expect(harness.turnStatus.textContent).toContain('Se importaron 2 participantes');
    await harness.importDiscordVoiceRoster();
    expect(harness.getState().participants).toHaveLength(4);
  });

  test('behavioral: empty Discord refresh removes only old Discord members', async () => {
    const harness = createImportHarness(async () => ({
      ok: true, json: async () => ({ success: true, members: [] }),
    }), 'Manual\nOld (discord)\nAlice (kick)');
    await harness.importDiscordVoiceRoster();
    expect(harness.participantsInput.value).toBe('Manual\nAlice (kick)');
    expect(harness.getState().participants).toHaveLength(2);
  });

  test('behavioral: failed import or network error preserves previous state and resets lock', async () => {
    const harness = createImportHarness(async () => {
      throw new Error('Connection refused');
    }, 'Existing 1\nExisting 2');

    expect(harness.getState().participants).toHaveLength(2);
    expect(harness.getState().slices).toHaveLength(6);

    await harness.importDiscordVoiceRoster();

    // Previous textarea and state must remain untouched
    expect(harness.participantsInput.value).toBe('Existing 1\nExisting 2');
    expect(harness.getState().participants).toHaveLength(2);
    expect(harness.getState().slices).toHaveLength(6);
    expect(harness.turnStatus.textContent).toContain('No se pudo conectar con el asistente local');
    expect(harness.getImporting()).toBe(false);
  });

  test('behavioral: empty voice room preserves previous state and warns user', async () => {
    const harness = createImportHarness(async () => ({
      ok: true,
      json: async () => ({
        success: true,
        channelName: 'Sala Vacía',
        members: [],
      }),
    }), 'Existing 1\nExisting 2');

    expect(harness.getState().slices).toHaveLength(6);

    await harness.importDiscordVoiceRoster();

    expect(harness.participantsInput.value).toBe('Existing 1\nExisting 2');
    expect(harness.getState().slices).toHaveLength(6);
    expect(harness.turnStatus.textContent).toContain('no tiene participantes para importar');
    expect(harness.getImporting()).toBe(false);
  });

  test('behavioral: lock guards reloadFromInputs during inflight import fetch', async () => {
    let resolveFetch: (val: any) => void;
    const fetchPromise = new Promise((resolve) => {
      resolveFetch = resolve;
    });

    const harness = createImportHarness(() => fetchPromise as any, 'Initial');
    expect(harness.getState().participants).toHaveLength(1);

    const importPromise = harness.importDiscordVoiceRoster();

    // While fetch is pending, isImportingDiscord must be true
    expect(harness.getImporting()).toBe(true);

    // Any call to reloadFromInputs during fetch must be rejected by guard
    harness.participantsInput.value = 'Hacked During Inflight';
    harness.reloadFromInputs();
    // State must still reflect 'Initial', not 'Hacked During Inflight'
    expect(harness.getState().participants.map((p: any) => p.name)).toEqual(['Initial']);

    // Complete the fetch with empty room
    resolveFetch!({
      ok: true,
      json: async () => ({ success: true, channelName: 'Empty', members: [] }),
    });

    await importPromise;
    expect(harness.getImporting()).toBe(false);
  });
});
