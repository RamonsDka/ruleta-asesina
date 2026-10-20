export interface Participant {
  id: string;
  name: string;
  lives: number;
  maxLives: number;
  color: string;
  eliminated: boolean;
  eliminatedAtTurn: number | null;
}

export interface WheelSlice {
  sliceId: string;
  participantId: string;
  name: string;
  color: string;
  lifeIndex: number;
}

export interface GameState {
  initialLives: number;
  winnersCount: number;
  participants: Participant[];
  slices: WheelSlice[];
  turn: number;
  lastOutcome: SpinOutcome | null;
  isGameOver: boolean;
  nuked: boolean;
  winners: Participant[];
}

export interface SpinOutcome {
  participantId: string;
  participantName: string;
  remainingLives: number;
  assassinated: boolean;
  turn: number;
}

export const DARK_PALETTE = [
  '#1e3a8a', // deep sapphire steel
  '#065f46', // dark forest emerald
  '#581c87', // royal obsidian violet
  '#92400e', // antique bronze amber
  '#155e75', // abyssal slate cyan
  '#7f1d1d', // dried arterial burgundy
  '#3730a3', // midnight indigo
  '#3f6212', // dark olive moss
  '#831843', // deep plum wine
  '#475569', // forged gunmetal
];

export function clampLives(lives: number): number {
  if (!Number.isFinite(lives)) return 1;
  return Math.min(5, Math.max(1, Math.round(lives)));
}

export function clampWinners(winners: number): number {
  if (!Number.isFinite(winners)) return 1;
  return Math.min(10, Math.max(1, Math.round(winners)));
}

export function sortParticipantsForRoster(participants: Participant[]): Participant[] {
  return [...participants].sort((a, b) => {
    // Alive participants always appear above eliminated participants
    if (a.eliminated !== b.eliminated) {
      return a.eliminated ? 1 : -1;
    }

    // If both are eliminated, sort by order of assassination (turn they died)
    if (a.eliminated && b.eliminated) {
      const orderA = a.eliminatedAtTurn ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.eliminatedAtTurn ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) {
        return orderA - orderB;
      }
      return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    }

    // Both alive: fewest lives first, then alphabetical A-Z
    if (a.lives !== b.lives) {
      return a.lives - b.lives;
    }
    return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
  });
}

export function sortParticipantsForModal(participants: Participant[]): Participant[] {
  return [...participants].sort((a, b) => {
    // Alive participants always appear above eliminated participants
    if (a.eliminated !== b.eliminated) {
      return a.eliminated ? 1 : -1;
    }

    // If both are eliminated, sort by order of assassination (turn they died)
    if (a.eliminated && b.eliminated) {
      const orderA = a.eliminatedAtTurn ?? Number.MAX_SAFE_INTEGER;
      const orderB = b.eliminatedAtTurn ?? Number.MAX_SAFE_INTEGER;
      if (orderA !== orderB) {
        return orderA - orderB;
      }
      return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
    }

    // Both alive: MOST lives first (b.lives - a.lives), then alphabetical A-Z
    if (a.lives !== b.lives) {
      return b.lives - a.lives;
    }
    return a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });
  });
}

export function shuffleSlices(
  slices: WheelSlice[],
  rng: () => number = cryptoRandomFloat
): WheelSlice[] {
  const copy = [...slices];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function parseParticipants(rawText: string): string[] {
  return rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function replaceImportedParticipants(
  rawText: string,
  members: string[],
  source: 'discord' | 'kick',
): { text: string; count: number } {
  const suffix = ` (${source})`;
  const sourceTag = new RegExp(`\\s*\\(${source}\\)$`, 'i');
  const preserved = parseParticipants(rawText).filter(name => !sourceTag.test(name));
  const unique = new Map<string, string>();
  for (const member of members) {
    const name = member.replace(/[\r\n]+/g, ' ').trim().replace(sourceTag, '').trim();
    if (name && !unique.has(name)) unique.set(name, name);
  }
  const imported = [...unique.values()].map(name => name + suffix);
  return { text: [...preserved, ...imported].join('\n'), count: imported.length };
}

export function getParticipantsSignature(participants: Participant[]): string {
  if (participants.length === 0) return '';
  return participants.map((p) => p.name.trim().toLowerCase()).join('|');
}

export function canStartSpin(
  state: GameState,
  generatedSignature: string | null,
  isGenerating: boolean
): boolean {
  if (isGenerating || state.isGameOver || state.slices.length === 0) {
    return false;
  }
  const currentSig = getParticipantsSignature(state.participants);
  return currentSig.length > 0 && generatedSignature === currentSig;
}

export function buildWheelSlices(participants: Participant[]): WheelSlice[] {
  const maxLives = participants.reduce((max, p) => Math.max(max, p.lives), 0);
  const slices: WheelSlice[] = [];

  for (let round = 0; round < maxLives; round++) {
    for (const p of participants) {
      if (p.lives > round) {
        slices.push({
          sliceId: `${p.id}-life-${round + 1}`,
          participantId: p.id,
          name: p.name,
          color: p.color,
          lifeIndex: round + 1,
        });
      }
    }
  }

  return slices;
}

export function createGameState(rawText: string, initialLives = 1, winnersCount = 1): GameState {
  const safeLives = clampLives(initialLives);
  const safeWinners = clampWinners(winnersCount);
  const names = parseParticipants(rawText);

  const participants: Participant[] = names.map((name, idx) => ({
    id: `p-${idx}-${name.toLowerCase().replace(/[^a-z0-9]+/gi, '-')}`,
    name,
    lives: safeLives,
    maxLives: safeLives,
    color: DARK_PALETTE[idx % DARK_PALETTE.length],
    eliminated: false,
    eliminatedAtTurn: null,
  }));

  return {
    initialLives: safeLives,
    winnersCount: safeWinners,
    participants,
    slices: buildWheelSlices(participants),
    turn: 0,
    lastOutcome: null,
    isGameOver: false,
    nuked: false,
    winners: [],
  };
}

export function nukeAllSurvivors(state: GameState): GameState {
  let nukeOrder = state.turn + 1;
  const updatedParticipants = state.participants.map((p) => ({
    ...p,
    lives: 0,
    eliminated: true,
    eliminatedAtTurn: p.eliminatedAtTurn ?? nukeOrder++,
  }));

  return {
    ...state,
    participants: updatedParticipants,
    slices: [],
    isGameOver: true,
    nuked: true,
    winners: [],
  };
}

export interface SpinPhysicsProfile {
  totalRadians: number;
  durationMs: number;
  s1: number;
  s2: number;
  w1: number;
  w2: number;
  tailPower: number;
}

export function cryptoRandomFloat(): number {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    const buf = new Uint32Array(1);
    globalThis.crypto.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

export function getSliceIndexAtRotation(rotation: number, sliceCount: number): number {
  if (sliceCount <= 0) return -1;
  const twoPi = Math.PI * 2;
  const arc = twoPi / sliceCount;
  const normalized = (((-rotation) % twoPi) + twoPi) % twoPi;
  return Math.floor(normalized / arc) % sliceCount;
}

export function generateRandomSpinProfile(
  rng: () => number = cryptoRandomFloat
): SpinPhysicsProfile {
  // Continuous random impulse between 6.0 and 13.4 full revolutions (including fractional radians)
  const turns = 6.0 + rng() * 7.4;
  const totalRadians = turns * Math.PI * 2;

  // Duration scales with impulse + independent friction variation (between 8600ms and 13200ms)
  const baseDuration = 8600 + ((turns - 6.0) / 7.4) * 3200;
  const jitter = rng() * 1400;
  const durationMs = Math.round(baseDuration + jitter);

  // Randomize deceleration inflection points and creep velocities per spin
  const s1 = 0.28 + rng() * 0.1; // 0.28 .. 0.38
  const s2 = 0.78 + rng() * 0.09; // 0.78 .. 0.87
  const w1 = 0.11 + rng() * 0.07; // 0.11 .. 0.18
  const w2 = 0.025 + rng() * 0.022; // 0.025 .. 0.047
  const tailPower = 1.25 + rng() * 0.55; // 1.25 .. 1.80

  return {
    totalRadians,
    durationMs,
    s1,
    s2,
    w1,
    w2,
    tailPower,
  };
}

export interface PelletImpact { x: number; y: number }

export function generateShotgunPellets(random = cryptoRandomFloat): PelletImpact[] {
  const angle = random() * Math.PI * 2;
  const distance = Math.sqrt(random()) * .85;
  const center = { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
  return Array.from({ length: 12 }, () => {
    const a = random() * Math.PI * 2;
    const radius = Math.sqrt(random()) * .22;
    return { x: center.x + Math.cos(a) * radius, y: center.y + Math.sin(a) * radius };
  });
}

export function applyShotgunBlast(state: GameState, pellets: PelletImpact[], rotation: number) {
  const hitIds = new Set<string>();
  if (!state.isGameOver && state.slices.length) {
    for (const pellet of pellets) {
      if (!Number.isFinite(pellet.x) || !Number.isFinite(pellet.y) || Math.hypot(pellet.x, pellet.y) > 1) continue;
      const angle = ((Math.atan2(pellet.y, pellet.x) - rotation + Math.PI / 2) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
      const index = Math.min(state.slices.length - 1, Math.floor(angle / (Math.PI * 2) * state.slices.length));
      hitIds.add(state.slices[index].participantId);
    }
  }
  if (state.isGameOver) return { state, victims: [] as Participant[] };
  const turn = state.turn + 1;
  const participants = state.participants.map(p => hitIds.has(p.id)
    ? { ...p, lives: 0, eliminated: true, eliminatedAtTurn: turn } : p);
  const survivors = participants.filter(p => !p.eliminated);
  const isGameOver = survivors.length <= state.winnersCount;
  return {
    state: { ...state, participants, slices: state.slices.filter(s => !hitIds.has(s.participantId)), turn,
      lastOutcome: null, isGameOver, winners: isGameOver ? survivors : [] },
    victims: participants.filter(p => hitIds.has(p.id)),
  };
}

export function applySpinHit(state: GameState, sliceIndex: number): GameState {
  if (sliceIndex < 0 || sliceIndex >= state.slices.length || state.isGameOver) {
    return state;
  }

  const hitSlice = state.slices[sliceIndex];
  const nextTurn = state.turn + 1;
  let updatedTarget: Participant | null = null;

  const updatedParticipants = state.participants.map((p) => {
    if (p.id !== hitSlice.participantId) return p;
    const nextLives = Math.max(0, p.lives - 1);
    const isNowDead = nextLives === 0;
    const updated: Participant = {
      ...p,
      lives: nextLives,
      eliminated: isNowDead,
      eliminatedAtTurn: isNowDead ? nextTurn : p.eliminatedAtTurn,
    };
    updatedTarget = updated;
    return updated;
  });

  if (!updatedTarget) return state;

  const target = updatedTarget as Participant;
  const aliveParticipants = updatedParticipants.filter((p) => !p.eliminated);
  const reachedWinners =
    updatedParticipants.length > 0 &&
    aliveParticipants.length <= state.winnersCount &&
    aliveParticipants.length > 0;

  return {
    ...state,
    participants: updatedParticipants,
    slices: state.slices.filter((_, idx) => idx !== sliceIndex),
    turn: nextTurn,
    lastOutcome: {
      participantId: target.id,
      participantName: target.name,
      remainingLives: target.lives,
      assassinated: target.eliminated,
      turn: nextTurn,
    },
    isGameOver: reachedWinners || aliveParticipants.length === 0,
    winners: reachedWinners ? aliveParticipants : [],
  };
}
