import { expect, test } from 'bun:test';
import { VOICE_AUDIO_FILTER } from '../src/lib/voice-synthesis';

test('shortens long pauses while preserving a natural short pause and spoken material', async () => {
  const proc = Bun.spawn([
    'ffmpeg', '-hide_banner', '-f', 'lavfi',
    '-i', 'aevalsrc=if(between(t\\,0\\,0.8)+between(t\\,2\\,2.8)\\,0.1*sin(2*PI*440*t)\\,0):d=3.8:s=44100',
    '-af', `${VOICE_AUDIO_FILTER},silencedetect=noise=-38dB:d=0.25`, '-f', 'null', '-',
  ], { stdout: 'ignore', stderr: 'pipe' });
  const log = await new Response(proc.stderr).text();
  expect(await proc.exited).toBe(0);
  const pauses = [...log.matchAll(/silence_duration: ([\d.]+)/g)].map(m => Number(m[1]));
  expect(pauses.every(pause => pause < 0.6)).toBe(true);
  const duration = [...log.matchAll(/time=(\d+):(\d+):([\d.]+)/g)].at(-1);
  const seconds = Number(duration?.[1]) * 3600 + Number(duration?.[2]) * 60 + Number(duration?.[3]);
  expect(seconds).toBeGreaterThan(1.6);
  expect(seconds).toBeLessThan(2.5);
});
