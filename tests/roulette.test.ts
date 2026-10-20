import { describe, expect, test } from 'bun:test';
import {
  applySpinHit,
  applyShotgunBlast,
  generateShotgunPellets,
  canStartSpin,
  clampLives,
  clampWinners,
  createGameState,
  generateRandomSpinProfile,
  getParticipantsSignature,
  getSliceIndexAtRotation,
  nukeAllSurvivors,
  parseParticipants,
  replaceImportedParticipants,
  shuffleSlices,
  sortParticipantsForModal,
  sortParticipantsForRoster,
} from '../src/lib/roulette';

describe('Ruleta Asesina core mechanics', () => {
  test('parses participant lines automatically ignoring blank lines and trimming spaces', () => {
    const raw = '  Juan \n\n Maria\nPedro  \n   ';
    expect(parseParticipants(raw)).toEqual(['Juan', 'Maria', 'Pedro']);
  });

  test('source imports coexist, refresh independently and deduplicate exact names while preserving case-distinct users', () => {
    const discord = replaceImportedParticipants('Manual\nManual', [' Alice ', 'alice', 'Alice', 'Bob'], 'discord');
    expect(discord).toEqual({ text: 'Manual\nManual\nAlice (discord)\nalice (discord)\nBob (discord)', count: 3 });
    const kick = replaceImportedParticipants(discord.text, ['Alice (kick)', 'ALICE (KICK)', 'Alice (kick)', 'Carlos (kick)'], 'kick');
    expect(kick.text).toBe('Manual\nManual\nAlice (discord)\nalice (discord)\nBob (discord)\nAlice (kick)\nALICE (kick)\nCarlos (kick)' );
    const refreshed = replaceImportedParticipants(kick.text, ['Bob'], 'discord');
    expect(refreshed.text).toBe('Manual\nManual\nAlice (kick)\nALICE (kick)\nCarlos (kick)\nBob (discord)');
    expect(replaceImportedParticipants(refreshed.text, ['Bob'], 'discord')).toEqual(refreshed);
    expect(replaceImportedParticipants(refreshed.text, [], 'kick').text).toBe('Manual\nManual\nBob (discord)');
  });

  test('source imports only treat a terminal platform tag as ownership', () => {
    const result = replaceImportedParticipants('Group (discord) guest\nOld (DISCORD)\nOther (kick)', ['New\nName', '', '  '], 'discord');
    expect(result).toEqual({ text: 'Group (discord) guest\nOther (kick)\nNew Name (discord)', count: 1 });
  });

  test('shotgun resolves geometric impacts simultaneously, including repeated hits and misses', () => {
    const state = createGameState('A\nB\nC\nD', 1, 3);
    const result = applyShotgunBlast(state, [{ x: .3, y: -.3 }, { x: .4, y: -.4 }, { x: -.3, y: .3 }, { x: 2, y: 0 }], 0);
    expect(result.victims.map(p => p.name)).toEqual(['A', 'C']);
    expect(result.state.participants.filter(p => p.eliminated)).toHaveLength(2);
    expect(result.state.winners.map(p => p.name)).toEqual(['B', 'D']);
    expect(state.participants.every(p => p.lives === 1)).toBe(true);
  });

  test('shotgun can eliminate everyone without protecting the winner target', () => {
    const state = createGameState('A\nB', 1, 1);
    const result = applyShotgunBlast(state, [{ x: .5, y: 0 }, { x: -.5, y: 0 }], 0);
    expect(result.victims).toHaveLength(2);
    expect(result.state.isGameOver).toBe(true);
    expect(result.state.winners).toEqual([]);
    expect(result.state.slices).toEqual([]);
    expect(applyShotgunBlast(state, [{ x: 2, y: 2 }], 0).victims).toEqual([]);
  });

  test('shotgun removes every life of an impacted participant and respects wheel rotation', () => {
    const state = createGameState('A\nB', 3, 1);
    const shot = [{ x: .3, y: -.5 }];
    const first = applyShotgunBlast(state, shot, 0);
    expect(first.victims[0].name).toBe('A');
    expect(first.victims[0].lives).toBe(0);
    expect(first.state.slices.every(s => s.name === 'B')).toBe(true);
    expect(applyShotgunBlast(state, shot, Math.PI).victims[0].name).toBe('B');
  });

  test('shotgun spread creates multiple independent pellet positions', () => {
    const pellets = generateShotgunPellets();
    expect(pellets.length).toBeGreaterThan(4);
    expect(new Set(pellets.map(p => `${p.x},${p.y}`)).size).toBe(pellets.length);
    expect(pellets.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
    // All pellets stay in one compact cluster, not scattered across the whole wheel.
    for (const a of pellets) for (const b of pellets) {
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThanOrEqual(.44);
    }
  });

  test('clamps lives strictly between 1 and 5', () => {
    expect(clampLives(0)).toBe(1);
    expect(clampLives(3)).toBe(3);
    expect(clampLives(9)).toBe(5);
  });

  test('repeats each participant in the wheel as many times as lives they have', () => {
    const state = createGameState('Ana\nBeto', 3);
    expect(state.participants).toHaveLength(2);
    expect(state.slices).toHaveLength(6);

    const anaSlices = state.slices.filter((s) => s.name === 'Ana');
    const betoSlices = state.slices.filter((s) => s.name === 'Beto');
    expect(anaSlices).toHaveLength(3);
    expect(betoSlices).toHaveLength(3);
  });

  test('interleaves slices when multiple participants have multiple lives for fair visual distribution', () => {
    const state = createGameState('Ana\nBeto', 2);
    expect(state.slices.map((s) => s.name)).toEqual(['Ana', 'Beto', 'Ana', 'Beto']);
  });

  test('removes one life and one wheel entry on spin hit without assassinating if lives remain', () => {
    const initial = createGameState('Ana\nBeto', 2);
    // Index 0 corresponds to Ana's first life
    const next = applySpinHit(initial, 0);

    const ana = next.participants.find((p) => p.name === 'Ana')!;
    expect(ana.lives).toBe(1);
    expect(ana.eliminated).toBe(false);
    expect(next.slices).toHaveLength(3);
    expect(next.slices.filter((s) => s.name === 'Ana')).toHaveLength(1);
    expect(next.lastOutcome).toEqual({
      participantId: ana.id,
      participantName: 'Ana',
      remainingLives: 1,
      assassinated: false,
      turn: 1,
    });
  });

  test('triggers assassination when a participant loses their last life (0 lives left)', () => {
    let state = createGameState('Ana\nBeto', 2);
    // First hit on Ana
    const firstAnaIndex = state.slices.findIndex((s) => s.name === 'Ana');
    state = applySpinHit(state, firstAnaIndex);
    expect(state.lastOutcome?.assassinated).toBe(false);

    // Second hit on Ana -> 0 lives -> assassinated!
    const secondAnaIndex = state.slices.findIndex((s) => s.name === 'Ana');
    state = applySpinHit(state, secondAnaIndex);

    const ana = state.participants.find((p) => p.name === 'Ana')!;
    expect(ana.lives).toBe(0);
    expect(ana.eliminated).toBe(true);
    expect(state.slices.filter((s) => s.name === 'Ana')).toHaveLength(0);
    expect(state.lastOutcome).toEqual({
      participantId: ana.id,
      participantName: 'Ana',
      remainingLives: 0,
      assassinated: true,
      turn: 2,
    });
  });

  test('clamps winners count strictly between 1 and 10', () => {
    expect(clampWinners(0)).toBe(1);
    expect(clampWinners(4)).toBe(4);
    expect(clampWinners(15)).toBe(10);
  });

  test('sorts alive participants from fewest to most lives (then A-Z), and puts dead participants at the bottom in assassination order', () => {
    let state = createGameState('Zoe\nAna\nCarlos\nBeto\nDario', 2, 1);

    // Kill Dario first (2 hits -> assassinated on turn 2)
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Dario'));
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Dario'));

    // Kill Beto second (2 hits -> assassinated on turn 4)
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Beto'));
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Beto'));

    // Wound Zoe once (1 life left)
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Zoe'));

    const sorted = sortParticipantsForRoster(state.participants);
    // Alive first: Zoe (1 life), then Ana (2 lives) & Carlos (2 lives) in A-Z order
    // Dead at the bottom in assassination order: Dario (killed 1st), then Beto (killed 2nd)
    expect(sorted.map((p) => `${p.name}:${p.lives}`)).toEqual([
      'Zoe:1',
      'Ana:2',
      'Carlos:2',
      'Dario:0',
      'Beto:0',
    ]);
  });

  test('shuffles wheel slices preserving all elements', () => {
    const state = createGameState('Ana\nBeto\nCarlos\nDario', 2);
    // Deterministic fake RNG to ensure order changes predictably
    let seed = 0.15;
    const rng = () => {
      seed = (seed + 0.37) % 1;
      return seed;
    };
    const shuffled = shuffleSlices(state.slices, rng);
    expect(shuffled).toHaveLength(state.slices.length);
    expect(shuffled.map((s) => s.sliceId).sort()).toEqual(
      state.slices.map((s) => s.sliceId).sort()
    );
    expect(shuffled.map((s) => s.sliceId)).not.toEqual(state.slices.map((s) => s.sliceId));
  });

  test('detects winners when remaining alive participants reach winnersCount', () => {
    let state = createGameState('Ana\nBeto\nCarlos', 1, 2);
    expect(state.winnersCount).toBe(2);
    expect(state.isGameOver).toBe(false);

    // Eliminate Ana (1 life -> 0 lives), leaving 2 alive (Beto & Carlos) which matches winnersCount=2
    const anaIdx = state.slices.findIndex((s) => s.name === 'Ana');
    state = applySpinHit(state, anaIdx);

    expect(state.isGameOver).toBe(true);
    expect(state.winners.map((w) => w.name)).toEqual(['Beto', 'Carlos']);
  });

  test('nukeAllSurvivors kills every remaining participant and clears slices and winners', () => {
    let state = createGameState('Ana\nBeto', 1, 1);
    const anaIdx = state.slices.findIndex((s) => s.name === 'Ana');
    state = applySpinHit(state, anaIdx);
    expect(state.isGameOver).toBe(true);
    expect(state.winners.map((w) => w.name)).toEqual(['Beto']);

    const nukedState = nukeAllSurvivors(state);
    expect(nukedState.nuked).toBe(true);
    expect(nukedState.slices).toHaveLength(0);
    expect(nukedState.winners).toHaveLength(0);
    expect(nukedState.participants.every((p) => p.lives === 0 && p.eliminated)).toBe(true);
  });

  test('getSliceIndexAtRotation resolves exact slice beneath the top pointer', () => {
    // With 4 slices, each slice is PI/2 radians wide.
    // At rotation = -0.1 rad, slice 0 has moved slightly counter-clockwise, so slice 0 is under the top pointer.
    expect(getSliceIndexAtRotation(-0.1, 4)).toBe(0);
    // At rotation = -(PI/2 + 0.1), slice 1 is under the top pointer.
    expect(getSliceIndexAtRotation(-(Math.PI / 2 + 0.1), 4)).toBe(1);
    // At rotation = -(3*PI/2 + 0.1), slice 3 is under the top pointer.
    expect(getSliceIndexAtRotation(-(1.5 * Math.PI + 0.1), 4)).toBe(3);
  });

  test('generateRandomSpinProfile produces distinct randomized spin physics across spins', () => {
    const p1 = generateRandomSpinProfile();
    const p2 = generateRandomSpinProfile();

    expect(p1.totalRadians).toBeGreaterThan(5.5 * Math.PI * 2);
    expect(p1.totalRadians).toBeLessThan(13.5 * Math.PI * 2);
    expect(p1.durationMs).toBeGreaterThanOrEqual(8500);
    expect(p1.durationMs).toBeLessThanOrEqual(13500);
    expect(p1.totalRadians).not.toBe(p2.totalRadians);
    expect(p1.durationMs).not.toBe(p2.durationMs);
  });

  test('applySpinHit removes only the hit slice and preserves shuffled slice order', () => {
    let state = createGameState('Ana\nBeto\nCarlos', 2);
    state = {
      ...state,
      slices: [
        state.slices[5],
        state.slices[2],
        state.slices[0],
        state.slices[4],
        state.slices[1],
        state.slices[3],
      ],
    };
    const expectedRemainingIds = state.slices.filter((_, idx) => idx !== 1).map((s) => s.sliceId);
    const next = applySpinHit(state, 1);
    expect(next.slices.map((s) => s.sliceId)).toEqual(expectedRemainingIds);
  });

  test('sortParticipantsForModal sorts alive participants from most to fewest lives (then A-Z), and dead at the end in assassination order', () => {
    let state = createGameState('Zoe\nAna\nCarlos\nBeto\nDario', 3, 1);

    // Kill Dario first (3 hits -> turn 3)
    for (let i = 0; i < 3; i++) {
      state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Dario'));
    }

    // Kill Beto second (3 hits -> turn 6)
    for (let i = 0; i < 3; i++) {
      state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Beto'));
    }

    // Wound Zoe twice (1 life left) and Carlos once (2 lives left); Ana still has 3 lives
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Zoe'));
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Zoe'));
    state = applySpinHit(state, state.slices.findIndex((s) => s.name === 'Carlos'));

    const modalSorted = sortParticipantsForModal(state.participants);
    // Alive from most lives to fewest: Ana (3), Carlos (2), Zoe (1)
    // Dead at the end in assassination order: Dario (killed 1st), Beto (killed 2nd)
    expect(modalSorted.map((p) => `${p.name}:${p.lives}`)).toEqual([
      'Ana:3',
      'Carlos:2',
      'Zoe:1',
      'Dario:0',
      'Beto:0',
    ]);
  });

  test('canStartSpin blocks spinning until resources are generated for the current participant list', () => {
    const state = createGameState('Ana\nBeto\nCarlos', 2, 1);
    const sig = getParticipantsSignature(state.participants);

    // Blocked when resources have not been generated yet
    expect(canStartSpin(state, null, false)).toBe(false);
    // Blocked while generation is in progress
    expect(canStartSpin(state, sig, true)).toBe(false);
    // Allowed once generatedSignature matches current participants
    expect(canStartSpin(state, sig, false)).toBe(true);

    // If a new participant is added to the textarea, signature changes and spin is blocked again
    const updatedState = createGameState('Ana\nBeto\nCarlos\nNuevo', 2, 1);
    expect(canStartSpin(updatedState, sig, false)).toBe(false);
  });
});
