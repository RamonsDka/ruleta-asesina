import { expect, test } from 'bun:test';
import { join } from 'node:path';

const audioDir = new URL('../public/audio/', import.meta.url).pathname;
async function decode(name: string) {
  const process = Bun.spawn(['ffmpeg', '-v', 'error', '-i', join(audioDir, name), '-f', 's16le', '-ar', '44100', '-ac', '1', '-'], { stdout: 'pipe', stderr: 'pipe' });
  const bytes = new Uint8Array(await new Response(process.stdout).arrayBuffer());
  expect(await process.exited).toBe(0);
  return new Int16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 2);
}

test('extends the original welcome without changing its spoken opening and supplies a long closing laugh', async () => {
  const original = await decode('welcome-horror.mp3');
  const extended = await decode('welcome-horror-extended.mp3');
  const laugh = await decode('horror-laugh-long.mp3');
  expect(extended.length / 44100).toBeGreaterThan(original.length / 44100 + 3);
  expect(laugh.length / 44100).toBeGreaterThan(5);
  expect(laugh.length / 44100).toBeLessThan(10);
  // The first seven seconds must stay the original speech, not a new TTS rendition.
  let correlation = 0, sourceEnergy = 0, extendedEnergy = 0;
  for (let i = 4410; i < 7 * 44100; i++) {
    correlation += original[i] * extended[i];
    sourceEnergy += original[i] ** 2;
    extendedEnergy += extended[i] ** 2;
  }
  expect(correlation / Math.sqrt(sourceEnergy * extendedEnergy)).toBeGreaterThan(0.98);
});

test('does not let each repeated laugh die away before the next one starts', async () => {
  const laugh = await decode('horror-laugh-long.mp3');
  const extended = await decode('welcome-horror-extended.mp3');
  const sampleRate = 44100;
  const window = Math.round(0.02 * sampleRate);
  const step = Math.round(0.005 * sampleRate);

  for (const [audio, start] of [[laugh, 0.1], [extended, 7.35]] as const) {
    // Retain natural syllable pauses (~135 ms), but reject the old ~300 ms
    // phrase-end dropouts. Only the final 30 ms anti-click fade is excluded.
    const end = audio.length - Math.round(0.03 * sampleRate);
    let dipStart: number | null = null;
    let longestDip = 0;
    for (let i = Math.round(start * sampleRate); i + window <= end; i += step) {
      let energy = 0;
      for (let j = i; j < i + window; j++) energy += audio[j] ** 2;
      const db = 20 * Math.log10(Math.sqrt(energy / window) / 32768);
      if (db < -20) {
        dipStart ??= i;
        longestDip = Math.max(longestDip, (i + window - dipStart) / sampleRate);
      } else {
        dipStart = null;
      }
    }
    expect(longestDip).toBeLessThan(0.17);
  }
});

test('uses the original welcome laugh voice and sustains volume through the ending', async () => {
  const original = await decode('welcome-horror.mp3');
  const laugh = await decode('horror-laugh-long.mp3');
  const extended = await decode('welcome-horror-extended.mp3');
  let cross = 0, sourceEnergy = 0, laughEnergy = 0;
  const offset = Math.round(7.35 * 44100);
  for (let i = 4410; i < 0.6 * 44100; i++) {
    cross += original[offset + i] * laugh[i];
    sourceEnergy += original[offset + i] ** 2;
    laughEnergy += laugh[i] ** 2;
  }
  expect(cross / Math.sqrt(sourceEnergy * laughEnergy)).toBeGreaterThan(0.95);
  // Both playback paths must end with the same laugh, not the discarded preview.
  let tailCross = 0, tailEnergy = 0, closingEnergy = 0;
  const tailOffset = extended.length - laugh.length;
  for (let i = 44100; i < laugh.length; i++) {
    tailCross += extended[tailOffset + i] * laugh[i];
    tailEnergy += extended[tailOffset + i] ** 2;
    closingEnergy += laugh[i] ** 2;
  }
  expect(tailCross / Math.sqrt(tailEnergy * closingEnergy)).toBeGreaterThan(0.98);

  for (const audio of [laugh, extended]) {
    const rms = (start: number, end: number) => {
      const samples = audio.slice(Math.round(start * 44100), Math.round(end * 44100));
      return Math.sqrt(samples.reduce((sum, value) => sum + value ** 2, 0) / samples.length);
    };
    const duration = audio.length / 44100;
    const laughStart = audio === extended ? 7.35 : 0.1;
    for (let start = laughStart; start + 0.2 < duration - 0.02; start += 0.05) {
      expect(20 * Math.log10(rms(start, start + 0.2) / 32768)).toBeGreaterThan(-28);
    }
    expect(20 * Math.log10(rms(duration - 0.4, duration - 0.02) / rms(duration - 1, duration - 0.5))).toBeGreaterThan(-2);
  }
});
