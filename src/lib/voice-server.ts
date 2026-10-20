import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildVoicePhrase, getGenericVoiceResourcePlan, getVoiceClipKey, inferVoiceGender, type VoiceEvent, type VoiceRequest } from './horror-voice';
import { VOICE_AUDIO_FILTER, VOICE_TTS_RATE } from './voice-synthesis';

const PLAYERS_AUDIO_DIR = join(tmpdir(), 'ruleta-asesina-voices');
mkdirSync(PLAYERS_AUDIO_DIR, { recursive: true });
const inFlight = new Map<string, Promise<string>>();

async function synthesizeClip(request: VoiceRequest): Promise<string> {
  const key = getVoiceClipKey(request);
  const outPath = join(PLAYERS_AUDIO_DIR, `${key}.mp3`);
  if (existsSync(outPath) && statSync(outPath).size > 16000) return outPath;
  const existing = inFlight.get(key);
  if (existing) return existing;

  const job = (async () => {
    const tmpRaw = `/tmp/tts-${key}-${Date.now()}.mp3`;
    const tmpOutput = `${outPath}.part.mp3`;
    try {
      const tts = Bun.spawn([
        '/home/j0k3r/.local/bin/uvx', 'edge-tts', '--voice', request.event === 'game-over' ? 'en-US-GuyNeural' : 'es-MX-JorgeNeural',
        VOICE_TTS_RATE, '--pitch=-18Hz', '--text', buildVoicePhrase(request), '--write-media', tmpRaw,
      ]);
      if (await tts.exited !== 0) throw new Error('No se pudo generar la voz neuronal');
      const ffmpeg = Bun.spawn([
        'ffmpeg', '-y', '-i', tmpRaw,
        '-af',
        VOICE_AUDIO_FILTER,
        '-ar', '44100', '-b:a', '128k', '-loglevel', 'error', tmpOutput,
      ]);
      if (await ffmpeg.exited !== 0 || Bun.file(tmpOutput).size < 16000) {
        throw new Error('No se pudo procesar la voz completa');
      }
      const probe = Bun.spawn(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', tmpOutput], { stdout: 'pipe' });
      const duration = Number(await new Response(probe.stdout).text());
      if (await probe.exited !== 0 || !Number.isFinite(duration) || duration < (request.event === 'game-over' ? 1 : 2)) {
        throw new Error('La voz generada está incompleta. Volvé a intentar.');
      }
      const { rename } = await import('node:fs/promises');
      await rename(tmpOutput, outPath);
      return outPath;
    } finally {
      await Bun.file(tmpRaw).unlink().catch(() => {});
      await Bun.file(tmpOutput).unlink().catch(() => {});
    }
  })();
  inFlight.set(key, job);
  try {
    return await job;
  } finally {
    inFlight.delete(key);
  }
}

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Expose-Headers': 'X-Voice-Clip-Key',
};

let genericReady = false;
let genericFailure: string | null = null;
async function prepareGenericVoices() {
  try {
    const requests = getGenericVoiceResourcePlan();
    for (let i = 0; i < requests.length; i += 3) {
      await Promise.all(requests.slice(i, i + 3).map(synthesizeClip));
      console.log(`Generic voices prepared: ${Math.min(i + 3, requests.length)}/${requests.length}`);
    }
    genericReady = true;
    console.log('Generic voices ready');
  } catch (error) {
    genericFailure = error instanceof Error ? error.message : 'Falló la preparación de voces genéricas';
    console.error('Generic voice preparation failed:', error);
  }
}

const events: VoiceEvent[] = ['start', 'nuke', 'game-over', 'spin', 'hit', 'last-life', 'kill', 'win'];
Bun.serve({
  hostname: '0.0.0.0',
  port: 4322,
  async fetch(req) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
    const url = new URL(req.url);
    if (url.pathname === '/ready') return Response.json({ ready: genericReady, error: genericFailure }, {
      status: genericFailure ? 503 : genericReady ? 200 : 202,
      headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
    });
    if (url.pathname !== '/speak') return new Response('Ruleta de la Muerte Voice Server OK', { headers: corsHeaders });
    const name = (url.searchParams.get('name') || 'Visitante').trim().slice(0, 90);
    const event = url.searchParams.get('event') as VoiceEvent;
    if (!events.includes(event)) return new Response('Evento de voz inválido', { status: 400, headers: corsHeaders });
    const requestedGender = url.searchParams.get('gender');
    const gender = requestedGender === 'masculine' || requestedGender === 'feminine' || requestedGender === 'neutral'
      ? requestedGender : inferVoiceGender(name);
    const variant = Number(url.searchParams.get('variant') ?? 0);
    const remainingLives = Number(url.searchParams.get('lives') ?? 2);
    if (!Number.isInteger(variant) || variant < 0 || variant > 5 || !Number.isInteger(remainingLives) || remainingLives < 0 || remainingLives > 5) {
      return new Response('Parámetros de voz inválidos', { status: 400, headers: corsHeaders });
    }
    const voiceRequest: VoiceRequest = { name, event, gender, variant, remainingLives, plural: url.searchParams.get('plural') === 'true' };
    const clipKey = getVoiceClipKey(voiceRequest);
    const requestedClip = url.searchParams.get('clip');
    if (requestedClip && requestedClip !== clipKey) {
      return new Response('La versión de la frase cambió. Recargá la página.', {
        status: 409, headers: { ...corsHeaders, 'Cache-Control': 'no-store' },
      });
    }
    try {
      // Return before Bun's idle deadline; the client polls the same deduplicated job.
      let timer: ReturnType<typeof setTimeout> | undefined;
      let path: string | null;
      try {
        path = await Promise.race([
          synthesizeClip(voiceRequest),
          new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), 6000); }),
        ]);
      } finally {
        clearTimeout(timer);
      }
      if (!path) return new Response('Generando voz', { status: 202, headers: { ...corsHeaders, 'Retry-After': '2', 'Cache-Control': 'no-store' } });
      return new Response(Bun.file(path), {
        headers: {
          ...corsHeaders, 'Content-Type': 'audio/mpeg', 'X-Voice-Clip-Key': clipKey,
          'Cache-Control': requestedClip ? 'public, max-age=86400, immutable' : 'no-store',
        },
      });
    } catch (error) {
      console.error('Voice generation failed:', error);
      return new Response('Error al generar el recurso de voz. Volvé a intentar.', { status: 500, headers: corsHeaders });
    }
  },
});
console.log('Voice server listening on http://0.0.0.0:4322');
void prepareGenericVoices();
