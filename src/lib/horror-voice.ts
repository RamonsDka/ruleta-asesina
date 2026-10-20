export type VoiceGender = 'masculine' | 'feminine' | 'neutral';
export type VoiceGenderChoice = 'auto' | VoiceGender;
export type VoiceEvent = 'start' | 'nuke' | 'game-over' | 'spin' | 'hit' | 'last-life' | 'kill' | 'win';

export interface VoiceRequest {
  name: string;
  event: VoiceEvent;
  gender?: VoiceGender;
  remainingLives?: number;
  variant?: number;
  plural?: boolean;
}

// Deliberately conservative: unfamiliar or ambiguous names remain neutral.
const feminineNames = new Set('ana maria valentina sofia camila lucia martina julieta paula carolina laura victoria florencia agustina catalina josefina antonella rocio belen natalia gabriela silvia patricia veronica alejandra claudia daniela andrea dolores pilar mercedes'.split(' '));
const masculineNames = new Set('juan jose luis lucas matias nicolas martin santiago mateo tomas pedro pablo diego carlos miguel alejandro sebastian facundo agustin federico gabriel daniel manuel marcos franco lautaro rodrigo javier guillermo ricardo roberto andres'.split(' '));

export function normalizeVoiceName(name: string): string {
  return name.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

export function inferVoiceGender(name: string): VoiceGender {
  const normalized = normalizeVoiceName(name);
  if (normalized.startsWith('maria jose')) return 'feminine';
  if (normalized.startsWith('jose maria')) return 'masculine';
  const first = normalized.split(' ')[0];
  if (feminineNames.has(first)) return 'feminine';
  if (masculineNames.has(first)) return 'masculine';
  return 'neutral';
}

export function resolveVoiceGender(name: string, choice: VoiceGenderChoice = 'auto'): VoiceGender {
  return choice === 'auto' ? inferVoiceGender(name) : choice;
}

export const SPIN_PHRASES = [
  'Comienza la cacería, escucho sus corazones y voy por mi próxima víctima.',
  'Gira, gira. Corran, todas las puertas de esta casa llevan hacia mí.',
  '¿Quién está temblando? La ruleta ya está siguiendo tu rastro.',
  'No te escondas, me encanta cuando intentas escapar. Ya voy por ti.',
  'Escuchen esos pasos, la próxima víctima está en esta habitación.',
  'Una vuelta más, puedo oler tu miedo. Ya casi te alcanzo.',
];

export function voiceVariantCount(event: VoiceEvent): number {
  return event === 'spin' ? SPIN_PHRASES.length : event === 'last-life' || event === 'kill' ? 2 : 1;
}

export function createShuffledPicker<T>(values: readonly T[], rng: () => number = Math.random): () => T {
  let deck: T[] = [];
  let previous: T | undefined;
  return () => {
    if (!values.length) throw new Error('Cannot shuffle an empty list');
    if (!deck.length) {
      deck = [...values];
      for (let i = deck.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [deck[i], deck[j]] = [deck[j], deck[i]];
      }
      const last = deck.length - 1;
      if (deck.length > 1 && deck[last] === previous) [deck[0], deck[last]] = [deck[last], deck[0]];
    }
    previous = deck.pop()!;
    return previous;
  };
}

export function voiceEventForHit(remainingLives: number): VoiceEvent {
  return remainingLives <= 0 ? 'kill' : remainingLives === 1 ? 'last-life' : 'hit';
}

export function buildVoicePhrase(request: VoiceRequest): string {
  const name = request.name.trim().slice(0, 90).replace(/\bj0k3r\b/gi, 'Joker');
  const gender = request.gender ?? inferVoiceGender(request.name);
  const variant = Math.abs(Math.trunc(request.variant ?? 0)) % voiceVariantCount(request.event);
  const wounded = gender === 'feminine' ? 'herida' : gender === 'masculine' ? 'herido' : 'con una herida más';
  const eliminated = gender === 'feminine' ? 'eliminada' : gender === 'masculine' ? 'eliminado' : 'mi próxima víctima';
  if (request.event === 'start') return 'Entraron por voluntad propia, ahora la casa decide quién sale. Que comience la cacería.';
  if (request.event === 'nuke') return '¿Pensaste que iba a terminar acá? Ganaste, pero una muerte más lenta. Nadie sobrevive a esta ruleta. Nos vamos todos al infierno.';
  if (request.event === 'game-over') return 'Game over for everyone.';
  if (request.event === 'spin') return SPIN_PHRASES[variant];
  if (request.event === 'last-life') {
    return [
      `${name}, cuidado, solo te queda una vida. La próxima vez que te encuentre será la última.`,
      `${name}, estás ${wounded}. Una sola vida te separa de la oscuridad. No mires atrás, ya estoy cerca.`,
    ][variant];
  }
  if (request.event === 'hit') {
    const lives = Math.min(4, Math.max(2, Math.trunc(request.remainingLives ?? 2)));
    return `${name}, estás ${wounded}. Te quedan ${lives} vidas, disfruta cada latido mientras puedas.`;
  }
  if (request.event === 'kill') {
    return [
      `${name}, has sido ${eliminated}. Tu último latido acaba de apagarse, esta casa nunca olvida a sus víctimas.`,
      `${name}, se acabó. La ruleta te ha encontrado y ya no te quedan vidas. Ahora formas parte de esta casa.`,
    ][variant];
  }
  if (request.plural) {
    return `Los sobrevivientes son ${name}. Felicidades por sobrevivir a esta ruleta, pero nadie está a salvo aquí. La casa todavía tiene hambre.`;
  }
  const winner = gender === 'feminine' ? 'la ganadora' : gender === 'masculine' ? 'el ganador' : 'quien sobrevive';
  return `${name}, eres ${winner}. Felicidades por sobrevivir a esta ruleta, pero nadie está a salvo aquí. La casa todavía tiene hambre.`;
}

export function getVoiceClipKey(request: VoiceRequest): string {
  // Versioned phrase hash prevents stale clips and slug collisions after corrections.
  const text = `horror-v5:${buildVoicePhrase(request)}`;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `horror-v5-${(hash >>> 0).toString(16)}`;
}

export function getVoiceUrl(request: VoiceRequest, pageUrl: string): string {
  const url = new URL(pageUrl);
  url.port = '4322';
  url.pathname = '/speak';
  url.hash = '';
  url.search = new URLSearchParams({
    name: request.name, event: request.event, gender: request.gender ?? inferVoiceGender(request.name),
    variant: String(request.variant ?? 0), lives: String(request.remainingLives ?? 2),
    plural: String(request.plural ?? false), clip: getVoiceClipKey(request),
  }).toString();
  return url.href;
}

export function isVoiceResponseCurrent(request: VoiceRequest, response: Response): boolean {
  return response.status === 200
    && response.headers.get('X-Voice-Clip-Key') === getVoiceClipKey(request)
    && (response.headers.get('Content-Type') ?? '').startsWith('audio/mpeg');
}

export function getGenericVoiceResourcePlan(): VoiceRequest[] {
  return [
    ...SPIN_PHRASES.map((_, variant): VoiceRequest => ({ name: '', event: 'spin', variant })),
    { name: '', event: 'start' }, { name: '', event: 'nuke' }, { name: '', event: 'game-over' },
  ];
}

export function getVoiceResourcePlan(name: string, gender: VoiceGender, initialLives: number): VoiceRequest[] {
  const requests: VoiceRequest[] = [];
  const add = (event: VoiceEvent, remainingLives?: number) => {
    for (let variant = 0; variant < voiceVariantCount(event); variant++) {
      requests.push({ name, gender, event, remainingLives, variant });
    }
  };
  add('kill');
  add('win');
  if (initialLives > 1) add('last-life', 1);
  for (let lives = 2; lives < initialLives; lives++) add('hit', lives);
  return requests;
}
