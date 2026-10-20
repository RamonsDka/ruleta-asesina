import { getGenericVoiceResourcePlan, getVoiceClipKey } from '../src/lib/horror-voice';

const voiceOrigin = 'http://127.0.0.1:4322';
let voice: ReturnType<typeof Bun.spawn> | undefined;
let web: ReturnType<typeof Bun.spawn> | undefined;
let stopping = false;

function stop(code: number) {
  if (stopping) return;
  stopping = true;
  web?.kill();
  voice?.kill();
  process.exit(code);
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

async function readyResponse(): Promise<Response | null> {
  try { return await fetch(`${voiceOrigin}/ready`, { signal: AbortSignal.timeout(1500) }); }
  catch { return null; }
}

try {
  if (!await readyResponse()) {
    voice = Bun.spawn(['bun', 'src/lib/voice-server.ts'], { stdout: 'inherit', stderr: 'inherit' });
    void voice.exited.then(code => { if (!stopping) stop(code || 1); });
  }
  console.log('Preparing generic narration before starting Astro...');
  const deadline = Date.now() + 180000;
  while (true) {
    const response = await readyResponse();
    if (response?.status === 200) break;
    if (response && ![200, 202].includes(response.status)) throw new Error('Voice preparation failed; check the voice-server output.');
    if (Date.now() >= deadline) throw new Error('Generic voices were not ready within three minutes.');
    await Bun.sleep(500);
  }
  // Verify this process is serving the same phrase version, rather than an old dev server.
  for (const request of getGenericVoiceResourcePlan()) {
    const clip = getVoiceClipKey(request);
    const url = new URL('/speak', voiceOrigin);
    url.search = new URLSearchParams({ event: request.event, variant: String(request.variant ?? 0), clip }).toString();
    const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(8000) });
    if (response.status !== 200 || response.headers.get('X-Voice-Clip-Key') !== clip) {
      throw new Error('A stale voice server is running on port 4322. Restart it before starting dev.');
    }
  }
  console.log('Generic voices ready. Starting Astro.');
  web = Bun.spawn(['bun', 'node_modules/astro/astro.js', 'dev', ...process.argv.slice(2)], { stdout: 'inherit', stderr: 'inherit' });
  stop(await web.exited);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  stop(1);
}
