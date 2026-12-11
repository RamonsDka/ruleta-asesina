import { expect, test } from 'bun:test';

const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();

test('keeps winner names out of the elimination dialog', () => {
  const murder = page.slice(page.indexOf('id="murder-modal"'), page.indexOf('<!-- NUCLEAR FINALE'));
  expect(murder.includes('winners-announcement')).toBe(false);
  const finish = page.slice(page.indexOf('function finishSpin('), page.indexOf('// Automatic real-time synchronization'));
  expect(finish.includes('winnerList')).toBe(false);
});

test('opens the dedicated winner dialog only through the continue action', () => {
  expect(page.includes('id="winner-modal"')).toBe(true);
  expect(page.includes('id="winner-finish-btn"')).toBe(true);
  const continuation = page.slice(page.indexOf('function continueAfterMurder('), page.indexOf('function triggerNuclearFinale('));
  expect(continuation.includes('showWinnerModal()')).toBe(true);
  expect(page.includes("murderCloseBtn.addEventListener('click', continueAfterMurder)")).toBe(true);
});

test('keeps the visual threat before the game-over modal', () => {
  const finale = page.slice(page.indexOf('function triggerNuclearFinale('), page.indexOf('function closeNukeModal('));
  expect(finale).toContain("winnerModal.classList.add('winner-threat')");
  expect(finale).toContain('setTimeout(detonateFinale, 1500)');
  expect(finale).toContain("nukeModal.classList.remove('hidden')");
  expect(page).toContain('GAME OVER FOR EVERYONE');
});

test('shotgun spins before firing and holds the action lock through suspense', () => {
  const source = page.slice(page.indexOf('  function fireShotgun()'), page.indexOf('  function dischargeShotgun()'));
  let frame: ((now: number) => void) | undefined;
  let pending: (() => void) | undefined;
  let fired = false;
  let rotationAtFire = 0;
  const run = new Function('requestAnimationFrame', 'setTimeout', 'dischargeShotgun', 'drawWheel', 'playTickSound', `
    let isSpinning = false, isShuffling = false;
    let finalePhase = 'playing', currentRotation = 0, highlightedSliceIndex = null;
    const state = { isGameOver: false, slices: [1,2,3] };
    const hideWoundBanner = () => {}, renderUI = () => {}, showShotgunWeapon = () => {};
    const turnStatus = { textContent: '' }, wheelWrapper = { classList: { add() {}, remove() {} } };
    const cryptoRandomFloat = () => .5, performance = { now: () => 0 }, getSliceIndexAtRotation = () => 0;
    ${new Bun.Transpiler({ loader: 'ts' }).transformSync(source)}
    return { fireShotgun, locked: () => isSpinning, rotation: () => currentRotation };
  `);
  const harness = run((fn: (now: number) => void) => { frame = fn; }, (fn: () => void) => { pending = fn; },
    () => { fired = true; rotationAtFire = harness.rotation(); }, () => {}, () => {});
  harness.fireShotgun();
  expect(harness.locked()).toBe(true);
  expect(fired).toBe(false);
  frame!(1000);
  expect(harness.rotation()).toBeGreaterThan(0);
  expect(fired).toBe(false);
  frame!(5000);
  expect(harness.locked()).toBe(true);
  expect(fired).toBe(false);
  pending!();
  expect(fired).toBe(true);
  expect(rotationAtFire).toBe(harness.rotation());
  const discharge = page.slice(page.indexOf('  function dischargeShotgun()'), page.indexOf('  function spinWheel()'));
  expect(discharge).toContain('applyShotgunBlast(state, pellets, currentRotation)');
  expect(discharge.match(/showMurderModal\(/g)).toHaveLength(1);
});

test('shotgun weapon is visible during suspense, recoils and is removed after the blast', () => {
  expect(page).toContain('id="shotgun-weapon"');
  expect(page).toContain('showShotgunWeapon();');
  expect(page).toContain("weapon.classList.add('is-fired')");
  expect(page).toContain('weapon.hidden = true;');
  expect(page).toContain('@keyframes shotgunRecoil');
  expect(page).toContain('@keyframes shotgunPump');
});

test('plays the bundled closing laugh as a game sound effect', () => {
  const detonation = page.slice(page.indexOf('function detonateFinale('), page.indexOf('function closeNukeModal('));
  expect(page).toContain("new Audio('/audio/horror-laugh-long.mp3?v=6')");
  expect(detonation).toContain('finalLaughAudio.volume = sfxVolume');
  expect(detonation).toContain('finalLaughAudio.play()');
});
