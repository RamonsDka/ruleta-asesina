import { expect, test } from 'bun:test';

const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();

test('keeps winner names out of the elimination dialog and removes automatic kill-to-win narration', () => {
  const murder = page.slice(page.indexOf('id="murder-modal"'), page.indexOf('<!-- NUCLEAR FINALE'));
  expect(murder.includes('winners-announcement')).toBe(false);
  const finish = page.slice(page.indexOf('function finishSpin('), page.indexOf('// Automatic real-time synchronization'));
  expect(finish.includes('playWinnersAnnouncementVoice')).toBe(false);
  expect(finish.includes('winnerList')).toBe(false);
});

test('opens the dedicated winner dialog only through the continue action', () => {
  expect(page.includes('id="winner-modal"')).toBe(true);
  expect(page.includes('id="winner-finish-btn"')).toBe(true);
  const continuation = page.slice(page.indexOf('function continueAfterMurder('), page.indexOf('function triggerNuclearFinale('));
  expect(continuation.includes('showWinnerModal()')).toBe(true);
  expect(page.includes("murderCloseBtn.addEventListener('click', continueAfterMurder)")).toBe(true);
});

test('chains the threat to the explosion and English narration rather than detonating immediately', () => {
  const finale = page.slice(page.indexOf('function triggerNuclearFinale('), page.indexOf('function closeNukeModal('));
  expect(finale.includes("playPreparedVoice({ name: '', event: 'nuke' }, detonateFinale)")).toBe(true);
  expect(finale.includes("playPreparedVoice({ name: '', event: 'game-over' }")).toBe(true);
  expect(page.includes('GAME OVER FOR EVERYONE')).toBe(true);
});

test('shotgun spins before firing and holds the action lock through suspense', () => {
  const source = page.slice(page.indexOf('  function fireShotgun()'), page.indexOf('  function dischargeShotgun()'));
  let frame: ((now: number) => void) | undefined;
  let pending: (() => void) | undefined;
  let fired = false;
  let rotationAtFire = 0;
  const run = new Function('requestAnimationFrame', 'setTimeout', 'dischargeShotgun', 'drawWheel', 'playTickSound', `
    let isSpinning = false, isShuffling = false, isGeneratingResources = false, isImportingDiscord = false, isCollectingKick = false;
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

test('plays a prolonged laugh only after the English closing line finishes', () => {
  expect(page.includes("playPreparedVoice({ name: '', event: 'game-over' }, playFinalLaugh)")).toBe(true);
  expect(page.includes("function playFinalLaugh()")).toBe(true);
  expect(page.includes("new Audio('/audio/horror-laugh-long.mp3?v=6')")).toBe(true);
  expect(page.includes('finalLaughAudio.volume = voiceVolume')).toBe(true);
});
