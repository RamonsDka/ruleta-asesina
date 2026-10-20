import { describe, expect, test } from 'bun:test';
import {
  createRollCallSession,
  startRollCall,
  stopRollCall,
  resetRollCall,
  processChatMessage,
  getUniqueChatters,
  generateImportRoster,
  type KickChatMessage,
} from '../src/lib/kick-rollcall';

describe('MINI-002: Kick Roll-Call State Machine & Deduplication Logic', () => {
  test('initializes session in idle state with empty chatter list', () => {
    const session = createRollCallSession();
    expect(session.state).toBe('idle');
    expect(session.keyword).toBe('');
    expect(getUniqueChatters(session)).toEqual([]);
    expect(generateImportRoster(session)).toEqual([]);
  });

  test('startRollCall transitions state to collecting, stores keyword, and resets previous chatters', () => {
    const session = createRollCallSession();
    startRollCall(session, '  !Ruleta  ');
    expect(session.state).toBe('collecting');
    expect(session.keyword).toBe('!Ruleta');
    expect(getUniqueChatters(session)).toEqual([]);
  });

  test('case-insensitive keyword matching registers chatter on exact or substring matches', () => {
    const session = createRollCallSession();
    startRollCall(session, '!ruleta');

    const msg1: KickChatMessage = {
      content: '¡Quiero entrar !RULETA por favor!',
      sender: { username: 'Coscu' },
    };
    const registered1 = processChatMessage(session, msg1);
    expect(registered1).toBe(true);
    expect(getUniqueChatters(session)).toEqual(['Coscu']);

    const msg2: KickChatMessage = {
      content: '!ruleta',
      sender: { username: 'Spreen' },
    };
    const registered2 = processChatMessage(session, msg2);
    expect(registered2).toBe(true);
    expect(getUniqueChatters(session)).toEqual(['Coscu', 'Spreen']);
  });

  test('messages without the keyword are ignored and return false', () => {
    const session = createRollCallSession();
    startRollCall(session, '!ruleta');

    const msg: KickChatMessage = {
      content: 'Hola qué tal el stream?',
      sender: { username: 'Lurker' },
    };
    const registered = processChatMessage(session, msg);
    expect(registered).toBe(false);
    expect(getUniqueChatters(session)).toEqual([]);
  });

  test('repeated messages from the same chatter during one session are deduplicated', () => {
    const session = createRollCallSession();
    startRollCall(session, '!ruleta');

    const msgA1: KickChatMessage = {
      content: '!ruleta',
      sender: { username: 'Duketo' },
    };
    const msgA2: KickChatMessage = {
      content: 'vamos !ruleta dale que quiero ganar',
      sender: { username: 'Duketo' },
    };
    const msgA3: KickChatMessage = {
      content: '!RULETA SPAM',
      sender: { username: 'Duketo' },
    };

    expect(processChatMessage(session, msgA1)).toBe(true);
    expect(processChatMessage(session, msgA2)).toBe(false); // already registered
    expect(processChatMessage(session, msgA3)).toBe(false);

    expect(getUniqueChatters(session)).toHaveLength(1);
    expect(getUniqueChatters(session)[0]).toBe('Duketo'); // preserves initial casing
  });

  test('preserves users distinguished only by username case', () => {
    const session = createRollCallSession();
    startRollCall(session, '!ruleta');
    expect(processChatMessage(session, { content: '!RULETA', sender: { username: 'David' } })).toBe(true);
    expect(processChatMessage(session, { content: '!ruleta', sender: { username: 'david' } })).toBe(true);
    expect(processChatMessage(session, { content: '!ruleta', sender: { username: 'David' } })).toBe(false);
    expect(getUniqueChatters(session)).toEqual(['David', 'david']);
  });

  test('sanitizes username: strips CRLF, trims whitespace, clamps to 32 characters', () => {
    const session = createRollCallSession();
    startRollCall(session, '!ruleta');

    const msg: KickChatMessage = {
      content: '!ruleta',
      sender: {
        username: '   SuperLongUsernameThatExceedsThirtyTwoCharactersAndHasNewlines\r\n\t  ',
      },
    };

    processChatMessage(session, msg);
    const chatters = getUniqueChatters(session);
    expect(chatters).toHaveLength(1);
    expect(chatters[0].length).toBeLessThanOrEqual(32);
    expect(chatters[0]).not.toMatch(/[\r\n]/);
    expect(chatters[0]).toBe('SuperLongUsernameThatExceedsThir');
  });

  test('messages received when state is idle or stopped are ignored', () => {
    const session = createRollCallSession();
    const msg: KickChatMessage = {
      content: '!ruleta',
      sender: { username: 'EarlyBird' },
    };

    // Idle
    expect(processChatMessage(session, msg)).toBe(false);
    expect(getUniqueChatters(session)).toEqual([]);

    // Collecting
    startRollCall(session, '!ruleta');
    expect(processChatMessage(session, msg)).toBe(true);

    // Stopped
    stopRollCall(session);
    expect(session.state).toBe('stopped');

    const msg2: KickChatMessage = {
      content: '!ruleta',
      sender: { username: 'LateBird' },
    };
    expect(processChatMessage(session, msg2)).toBe(false);
    expect(getUniqueChatters(session)).toEqual(['EarlyBird']);
  });

  test('generateImportRoster produces one tagged entry per unique chatter', () => {
    const session = createRollCallSession();
    startRollCall(session, '!ruleta');

    processChatMessage(session, { content: '!ruleta', sender: { username: 'Alice' } });
    processChatMessage(session, { content: '!ruleta', sender: { username: 'Bob' } });
    processChatMessage(session, { content: '!ruleta', sender: { username: 'Charlie' } });

    stopRollCall(session);

    const roster = generateImportRoster(session);
    expect(roster).toEqual(['Alice (kick)', 'Bob (kick)', 'Charlie (kick)']);
    expect(roster.length).toBe(3);
  });

  test('resetRollCall resets session back to idle with empty participants', () => {
    const session = createRollCallSession();
    startRollCall(session, '!ruleta');
    processChatMessage(session, { content: '!ruleta', sender: { username: 'Alice' } });
    stopRollCall(session);

    expect(getUniqueChatters(session)).toHaveLength(1);

    resetRollCall(session);
    expect(session.state).toBe('idle');
    expect(session.keyword).toBe('');
    expect(getUniqueChatters(session)).toEqual([]);
    expect(generateImportRoster(session)).toEqual([]);
  });
});
