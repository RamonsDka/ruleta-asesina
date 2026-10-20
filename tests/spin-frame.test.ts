import { expect, test } from 'bun:test';

const page = await Bun.file(new URL('../src/pages/index.astro', import.meta.url)).text();

function spinHarness(blocked = false) {
  const frames: FrameRequestCallback[] = [];
  const results: (() => void)[] = [];
  const spinFrame = { hidden: true };
  const wheelClasses = new Set<string>();
  const wheelWrapper = {
    classList: {
      add: (name: string) => wheelClasses.add(name),
      remove: (name: string) => wheelClasses.delete(name),
    },
  };
  const context = {
    isSpinning: blocked,
    isShuffling: false,
    finalePhase: 'playing',
    canStartSpin: () => true,
    state: { slices: ['A', 'B'] },
    generatedSignature: '',
    isGeneratingResources: false,
    spinFrame,
    wheelWrapper,
    highlightedSliceIndex: null,
    hideWoundBanner() {},
    renderUI() {},
    generateRandomSpinProfile: () => ({ totalRadians: 12, durationMs: 1000 }),
    currentRotation: 0,
    performance: { now: () => 0 },
    nextSpinVariant: () => 0,
    playPreparedVoice() {},
    SPIN_PHRASES: ['Spin'],
    turnStatus: { textContent: '' },
    suspenseEaseOut: (elapsed: number) => elapsed,
    getSliceIndexAtRotation: () => 0,
    playTickSound() {},
    daggerPointer: { classList: { add() {}, remove() {} }, offsetWidth: 0 },
    drawWheel() {},
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
    setTimeout: (callback: () => void) => results.push(callback),
    finishSpin() {},
  };
  const source = page.slice(page.indexOf('  function spinWheel()'), page.indexOf('  function finishSpin('));
  const script = new Bun.Transpiler({ loader: 'ts' }).transformSync(source);
  const spin = new Function(...Object.keys(context), `${script}; return spinWheel;`)(...Object.values(context));
  return { spin, frames, results, spinFrame, wheelClasses };
}

test('provides an initially hidden, non-interactive animated frame around the wheel', () => {
  const image = page.match(/<img\b[^>]*id="spin-frame"[^>]*>/s)?.[0];
  expect(image).toBeDefined();
  expect(image).toContain('src="/gifs/calabera-llamas.png"');
  expect(image).toMatch(/\bhidden\b/);
  expect(image).toContain('alt=""');
  expect(image).toContain('aria-hidden="true"');
  expect(page).toMatch(/\.wheel-spin-frame\s*\{[^}]*pointer-events:\s*none/s);
  expect(page).toMatch(/\.wheel-spin-frame\[hidden\]\s*\{\s*display:\s*none/s);
});

test('shows the frame only during motion and hides it before the result delay', () => {
  const { spin, frames, results, spinFrame, wheelClasses } = spinHarness();
  expect(wheelClasses.has('is-spinning')).toBe(false);
  spin();
  expect(spinFrame.hidden).toBe(false);
  expect(wheelClasses.has('is-spinning')).toBe(true);
  frames.shift()!(500);
  expect(spinFrame.hidden).toBe(false);
  expect(wheelClasses.has('is-spinning')).toBe(true);
  expect(results).toHaveLength(0);
  frames.shift()!(1000);
  expect(spinFrame.hidden).toBe(true);
  expect(wheelClasses.has('is-spinning')).toBe(false);
  expect(results).toHaveLength(1);
});

test('does not display the frame when a spin is rejected', () => {
  const { spin, frames, spinFrame, wheelClasses } = spinHarness(true);
  spin();
  expect(spinFrame.hidden).toBe(true);
  expect(wheelClasses.has('is-spinning')).toBe(false);
  expect(frames).toHaveLength(0);
});

test('keeps the full-size wheel during motion with the pointer anchored at the top', () => {
  const ring = page.match(/\.wheel-outer-ring\s*\{([^}]+)\}/s)?.[1] ?? '';
  expect(ring).toMatch(/width:\s*100%/);
  expect(ring).toMatch(/height:\s*100%/);
  expect(ring).toMatch(/top:\s*0/);
  expect(ring).toMatch(/transform-origin:\s*top center/);
  expect(ring).toMatch(/transition:\s*transform\s+0\.65s/);
  expect(page).not.toMatch(/\.wheel-wrapper\.is-spinning\s+\.wheel-outer-ring\s*\{/s);
  const frame = page.match(/\.wheel-spin-frame\s*\{([^}]+)\}/s)?.[1] ?? '';
  expect(frame).toMatch(/inset:\s*0/);
  expect(frame).toMatch(/width:\s*100%/);
  expect(frame).toMatch(/height:\s*100%/);
  expect(frame).toMatch(/transform:\s*scale\(1\.2\)/);
  expect(frame).toMatch(/transform-origin:\s*center center/);
  expect(frame).not.toMatch(/mask|clip-path/);
  expect(page).toMatch(/\.wheel-arena\s*\{[^}]*overflow:\s*hidden/s);
  expect(page).not.toContain('wheel-scene');
  expect(page).not.toContain('wheelArena.scroll');
  expect(page).toMatch(/\.wheel-wrapper\s*\{[^}]*width:\s*min\(100cqw,\s*98cqh\)/s);
});

test('preserves the supplied transparent animation as an animated PNG', async () => {
  const asset = Bun.file(new URL('../public/gifs/calabera-llamas.png', import.meta.url));
  expect(await asset.exists()).toBe(true);
  if (!await asset.exists()) return;
  const bytes = Buffer.from(await asset.arrayBuffer());
  expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  const control = bytes.indexOf(Buffer.from('acTL'));
  expect(control).toBeGreaterThan(0);
  expect(bytes.readUInt32BE(control + 4)).toBe(60);
  expect(bytes.readUInt32BE(control + 8)).toBe(0);
});
