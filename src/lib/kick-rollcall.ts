export type RollCallState = 'idle' | 'collecting' | 'stopped';

export interface KickChatSender {
  username?: string | null;
  user_id?: string | number;
  [key: string]: any;
}

export interface KickChatMessage {
  content?: string | null;
  sender?: KickChatSender | null;
  message_id?: string;
  [key: string]: any;
}

export interface RollCallSession {
  state: RollCallState;
  keyword: string;
  chatters: Map<string, string>; // exact username -> preserved display name
}

/**
 * Sanitizes a Kick chatter username: strips newlines/CR, trims whitespace, clamps to 32 chars.
 */
export function sanitizeKickUsername(name: string): string {
  if (!name) return '';
  return name.replace(/[\r\n]+/g, ' ').trim().slice(0, 32);
}

/**
 * Creates a new roll-call session in idle state.
 */
export function createRollCallSession(): RollCallSession {
  return {
    state: 'idle',
    keyword: '',
    chatters: new Map(),
  };
}

/**
 * Starts a roll-call session: sets state to 'collecting', stores trimmed keyword, and clears prior participants.
 */
export function startRollCall(session: RollCallSession, keyword: string): void {
  session.state = 'collecting';
  session.keyword = (keyword || '').trim();
  session.chatters.clear();
}

/**
 * Processes an incoming chat message.
 * Only processes if state is 'collecting'.
 * Sanitizes username, checks case-insensitive keyword match, and registers new chatter.
 * Returns true if a new chatter was registered, false otherwise.
 */
export function processChatMessage(
  session: RollCallSession,
  message: KickChatMessage
): boolean {
  if (session.state !== 'collecting') {
    return false;
  }

  if (!session.keyword) {
    return false;
  }

  const rawContent = message?.content || '';
  if (!rawContent.toLowerCase().includes(session.keyword.toLowerCase())) {
    return false;
  }

  const rawUsername = message?.sender?.username || '';
  const sanitized = sanitizeKickUsername(rawUsername);
  if (!sanitized) {
    return false;
  }

  const key = sanitized;
  if (session.chatters.has(key)) {
    return false; // Already registered in this session
  }

  session.chatters.set(key, sanitized);
  return true;
}

/**
 * Stops roll-call collection: transitions state to 'stopped'.
 */
export function stopRollCall(session: RollCallSession): void {
  session.state = 'stopped';
}

/**
 * Returns an array of unique registered chatters preserving their original display casing.
 */
export function getUniqueChatters(session: RollCallSession): string[] {
  return Array.from(session.chatters.values());
}

/**
 * Generates the import roster for Ruleta Asesina.
 * Each unique chatter appears once with a Kick source label; lives are managed by the panel.
 */
export function generateImportRoster(session: RollCallSession): string[] {
  return getUniqueChatters(session).map(chatter => `${chatter} (kick)`);
}

/**
 * Resets a roll-call session back to idle with an empty participant set.
 */
export function resetRollCall(session: RollCallSession): void {
  session.state = 'idle';
  session.keyword = '';
  session.chatters.clear();
}
