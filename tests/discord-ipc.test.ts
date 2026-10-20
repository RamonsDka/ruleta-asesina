import { describe, expect, test } from 'bun:test';
import * as net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  OPCODES,
  MAX_PAYLOAD_SIZE,
  encodeFrame,
  decodeFrames,
  getLinuxSocketCandidates,
  sanitizeDisplayName,
  extractMemberName,
  fetchVoiceChannelRoster,
  type DiscordVoiceState,
} from '../src/lib/discord-ipc';

describe('Discord IPC Codec & Framing', () => {
  test('encodes frame with 8-byte LE header and UTF-8 JSON', () => {
    const payload = { v: 1, client_id: '123456789' };
    const encoded = encodeFrame(OPCODES.HANDSHAKE, payload);

    expect(encoded).toBeInstanceOf(Uint8Array);
    const view = Buffer.from(encoded.buffer, encoded.byteOffset, encoded.byteLength);
    const opcode = view.readUInt32LE(0);
    const length = view.readUInt32LE(4);
    const jsonStr = view.subarray(8, 8 + length).toString('utf-8');

    expect(opcode).toBe(0); // OPCODES.HANDSHAKE
    expect(length).toBe(Buffer.byteLength(JSON.stringify(payload)));
    expect(JSON.parse(jsonStr)).toEqual(payload);
  });

  test('decodes single complete frame', () => {
    const payload = { cmd: 'DISPATCH', evt: 'READY', data: { v: 1 } };
    const encoded = encodeFrame(OPCODES.FRAME, payload);
    const { frames, remainder } = decodeFrames(Buffer.from(encoded));

    expect(frames).toHaveLength(1);
    expect(frames[0].opcode).toBe(OPCODES.FRAME);
    expect(frames[0].payload).toEqual(payload);
    expect(remainder.length).toBe(0);
  });

  test('decodes multiple frames received in single chunk', () => {
    const payload1 = { cmd: 'DISPATCH', evt: 'READY' };
    const payload2 = { cmd: 'AUTHORIZE', data: { code: 'test-code-123' } };

    const chunk = Buffer.concat([
      Buffer.from(encodeFrame(OPCODES.FRAME, payload1)),
      Buffer.from(encodeFrame(OPCODES.FRAME, payload2)),
    ]);

    const { frames, remainder } = decodeFrames(chunk);
    expect(frames).toHaveLength(2);
    expect(frames[0].payload).toEqual(payload1);
    expect(frames[1].payload).toEqual(payload2);
    expect(remainder.length).toBe(0);
  });

  test('handles fragmented TCP chunks and retains remainder for subsequent reassembly', () => {
    const payload = { cmd: 'AUTHORIZE', nonce: 'abc-123', data: { code: 'long-secret-code' } };
    const full = Buffer.from(encodeFrame(OPCODES.FRAME, payload));

    // Split in half
    const part1 = full.subarray(0, 14);
    const part2 = full.subarray(14);

    const step1 = decodeFrames(part1);
    expect(step1.frames).toHaveLength(0);
    expect(step1.remainder).toEqual(part1);

    const step2 = decodeFrames(Buffer.concat([step1.remainder, part2]));
    expect(step2.frames).toHaveLength(1);
    expect(step2.frames[0].payload).toEqual(payload);
    expect(step2.remainder.length).toBe(0);
  });

  test('enforces 64 KB maximum payload limit on decoding', () => {
    const oversizedHeader = Buffer.alloc(8);
    oversizedHeader.writeUInt32LE(OPCODES.FRAME, 0);
    oversizedHeader.writeUInt32LE(MAX_PAYLOAD_SIZE + 1, 4);

    expect(() => decodeFrames(oversizedHeader)).toThrow(/exceeds maximum allowed size/);
  });

  test('enforces 64 KB maximum payload limit on encoding', () => {
    const largeObj = { data: 'x'.repeat(MAX_PAYLOAD_SIZE + 10) };
    expect(() => encodeFrame(OPCODES.FRAME, largeObj)).toThrow(/exceeds maximum allowed size/);
  });
});

describe('Linux Socket Discovery', () => {
  test('generates socket candidate paths in strict priority order for index 0..9', () => {
    const mockEnv = {
      XDG_RUNTIME_DIR: '/run/user/1000',
    };
    const candidates = getLinuxSocketCandidates(mockEnv);

    // Each index 0..9 must have the 5 paths in exact order
    expect(candidates[0]).toBe('/run/user/1000/discord-ipc-0');
    expect(candidates[1]).toBe('/tmp/discord-ipc-0');
    expect(candidates[2]).toBe('/run/user/1000/snap.discord/discord-ipc-0');
    expect(candidates[3]).toBe('/run/user/1000/app/com.discordapp.Discord/discord-ipc-0');
    expect(candidates[4]).toBe('/run/user/1000/app/dev.vencord.Vesktop/discord-ipc-0');

    // Index 1 follows
    expect(candidates[5]).toBe('/run/user/1000/discord-ipc-1');
    expect(candidates[6]).toBe('/tmp/discord-ipc-1');

    expect(candidates).toHaveLength(50); // 10 indices * 5 locations
  });

  test('falls back gracefully when XDG_RUNTIME_DIR is unset', () => {
    const candidates = getLinuxSocketCandidates({});
    expect(candidates[0]).toBe('/tmp/discord-ipc-0');
    expect(candidates[1]).toBe('/tmp/discord-ipc-1');
  });
});

describe('Display Name Sanitization & Member Preservation', () => {
  test('follows precedence: nick > global_name > username', () => {
    expect(extractMemberName({
      nick: 'ServerNick',
      user: { global_name: 'GlobalName', username: 'Username' },
    })).toBe('ServerNick');

    expect(extractMemberName({
      nick: null,
      user: { global_name: 'GlobalName', username: 'Username' },
    })).toBe('GlobalName');

    expect(extractMemberName({
      nick: null,
      user: { global_name: null, username: 'Username' },
    })).toBe('Username');
  });

  test('sanitizes display names: strips newlines, trims whitespace, clamps to 32 chars', () => {
    const dirty = '  Dangerous\nName\r\nWith\nNewlines  ';
    expect(sanitizeDisplayName(dirty)).toBe('Dangerous Name With Newlines');

    const longName = 'A'.repeat(50);
    const sanitized = sanitizeDisplayName(longName);
    expect(sanitized).toHaveLength(32);
    expect(sanitized).toBe('A'.repeat(32));
  });

  test('preserves bot accounts and duplicate display names without speculative filtering', () => {
    const voiceStates: DiscordVoiceState[] = [
      { nick: 'Player 1', user: { username: 'p1', global_name: null, bot: false } },
      { nick: 'MusicBot', user: { username: 'music', global_name: null, bot: true } },
      { nick: 'Player 1', user: { username: 'p1_alt', global_name: null, bot: false } },
    ];

    const roster = voiceStates.map(extractMemberName);
    expect(roster).toHaveLength(3);
    expect(roster).toEqual(['Player 1', 'MusicBot', 'Player 1']);
  });
});

describe('Mock Discord IPC Server Integration', () => {
  test('omits redirect_uri from IPC authorization, preserves it in token exchange and extracts members', async () => {
    const socketPath = join(tmpdir(), `test-discord-ipc-${Date.now()}-${Math.random().toString(36).slice(2)}.sock`);
    let authorizeArgs: Record<string, unknown> | undefined;
    let tokenRedirectUri = '';

    // Mock Discord IPC Unix domain socket server
    const server = net.createServer((socket) => {
      let buffer = Buffer.alloc(0);

      socket.on('data', (data) => {
        buffer = Buffer.concat([buffer, data]);
        const { frames, remainder } = decodeFrames(buffer);
        buffer = remainder;

        for (const frame of frames) {
          if (frame.opcode === OPCODES.HANDSHAKE) {
            // Step 1: Handshake -> return READY
            const readyPayload = {
              cmd: 'DISPATCH',
              evt: 'READY',
              data: { v: 1, config: { api_endpoint: '//discord.com/api' }, user: { id: 'u123' } },
            };
            socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, readyPayload)));
          } else if (frame.opcode === OPCODES.FRAME) {
            const cmd = frame.payload.cmd;
            const nonce = frame.payload.nonce;

            if (cmd === 'AUTHORIZE') {
              authorizeArgs = frame.payload.args;
              if (Object.hasOwn(authorizeArgs!, 'redirect_uri')) {
                socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, {
                  cmd: 'AUTHORIZE',
                  evt: 'ERROR',
                  data: { code: 5000, message: 'Redirect URI cannot be used in the RPC OAuth2 Authorization flow' },
                  nonce,
                })));
                continue;
              }
              const authPayload = {
                cmd: 'AUTHORIZE',
                data: { code: 'mock-oauth-code-xyz' },
                nonce,
              };
              socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, authPayload)));
            } else if (cmd === 'AUTHENTICATE') {
              const authPayload = {
                cmd: 'AUTHENTICATE',
                data: { user: { id: 'u123' }, scopes: ['rpc', 'rpc.voice.read'] },
                nonce,
              };
              socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, authPayload)));
            } else if (cmd === 'GET_SELECTED_VOICE_CHANNEL') {
              const channelPayload = {
                cmd: 'GET_SELECTED_VOICE_CHANNEL',
                data: {
                  id: 'c123',
                  name: 'Sala de Tortura',
                  voice_states: [
                    { nick: 'Victim1\nEvil', user: { username: 'v1', global_name: 'V1', bot: false } },
                    { nick: null, user: { username: 'Victim2', global_name: null, bot: false } },
                    { nick: 'Victim1\nEvil', user: { username: 'v1_clone', global_name: null, bot: false } },
                    { nick: 'BotJukebox', user: { username: 'jukebox', global_name: null, bot: true } },
                  ],
                },
                nonce,
              };
              socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, channelPayload)));
            }
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(socketPath, resolve));

    // Mock OAuth Token Exchange HTTP endpoint
    const mockTokenServer = Bun.serve({
      port: 0,
      async fetch(req) {
        if (req.method === 'POST') {
          const body = await req.text();
          const params = new URLSearchParams(body);
          tokenRedirectUri = params.get('redirect_uri') || '';
          const code = params.get('code');

          if (code === 'mock-oauth-code-xyz') {
            return Response.json({
              access_token: 'mock-access-token-777',
              token_type: 'Bearer',
              expires_in: 604800,
              scope: 'rpc rpc.voice.read',
            });
          }
        }
        return new Response('Bad Request', { status: 400 });
      },
    });

    try {
      const result = await fetchVoiceChannelRoster({
        clientId: 'mock-client-id',
        clientSecret: 'mock-client-secret',
        socketPath,
        tokenEndpointUrl: `http://127.0.0.1:${mockTokenServer.port}`,
        timeouts: {
          connect: 1000,
          handshake: 1000,
          authorize: 2000,
          tokenExchange: 2000,
          authenticate: 1000,
          rosterQuery: 1000,
        },
      });

      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.channelName).toBe('Sala de Tortura');
        expect(result.members).toEqual([
          'Victim1 Evil', // Newlines sanitized
          'Victim2',
          'Victim1 Evil', // Duplicate preserved
          'BotJukebox',   // Bot preserved
        ]);
      }

      // IPC authorization forbids redirect_uri; the HTTP token exchange keeps it.
      expect(authorizeArgs).toEqual({
        client_id: 'mock-client-id',
        scopes: ['rpc', 'rpc.voice.read'],
      });
      expect(tokenRedirectUri).toBe('http://127.0.0.1:4323');
    } finally {
      server.close();
      mockTokenServer.stop();
      try {
        await Bun.file(socketPath).unlink();
      } catch {}
    }
  });

  test('returns NOT_IN_VOICE when GET_SELECTED_VOICE_CHANNEL data is null', async () => {
    const socketPath = join(tmpdir(), `test-discord-ipc-null-${Date.now()}.sock`);

    const server = net.createServer((socket) => {
      let buffer = Buffer.alloc(0);
      socket.on('data', (data) => {
        buffer = Buffer.concat([buffer, data]);
        const { frames, remainder } = decodeFrames(buffer);
        buffer = remainder;

        for (const frame of frames) {
          if (frame.opcode === OPCODES.HANDSHAKE) {
            socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, {
              cmd: 'DISPATCH', evt: 'READY', data: { v: 1 },
            })));
          } else if (frame.opcode === OPCODES.FRAME) {
            const cmd = frame.payload.cmd;
            const nonce = frame.payload.nonce;
            if (cmd === 'AUTHORIZE') {
              socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, {
                cmd: 'AUTHORIZE', data: { code: 'code123' }, nonce,
              })));
            } else if (cmd === 'AUTHENTICATE') {
              socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, {
                cmd: 'AUTHENTICATE', data: {}, nonce,
              })));
            } else if (cmd === 'GET_SELECTED_VOICE_CHANNEL') {
              socket.write(Buffer.from(encodeFrame(OPCODES.FRAME, {
                cmd: 'GET_SELECTED_VOICE_CHANNEL', data: null, nonce,
              })));
            }
          }
        }
      });
    });

    await new Promise<void>((resolve) => server.listen(socketPath, resolve));

    const mockTokenServer = Bun.serve({
      port: 0,
      async fetch() {
        return Response.json({ access_token: 'mock-token' });
      },
    });

    try {
      const result = await fetchVoiceChannelRoster({
        clientId: 'cid',
        clientSecret: 'csec',
        socketPath,
        tokenEndpointUrl: `http://127.0.0.1:${mockTokenServer.port}`,
        timeouts: {
          connect: 1000,
          handshake: 1000,
          authorize: 1000,
          tokenExchange: 1000,
          authenticate: 1000,
          rosterQuery: 1000,
        },
      });

      expect(result.success).toBe(false);
      expect(result.code).toBe('NOT_IN_VOICE');
      expect(result.message).toContain('No estás en un canal de voz');
    } finally {
      server.close();
      mockTokenServer.stop();
      try {
        await Bun.file(socketPath).unlink();
      } catch {}
    }
  });

  test('returns DISCORD_NOT_RUNNING when socket does not exist or connection fails', async () => {
    const nonexistentPath = join(tmpdir(), 'nonexistent-discord-socket-path.sock');
    const result = await fetchVoiceChannelRoster({
      clientId: 'cid',
      clientSecret: 'csec',
      socketPath: nonexistentPath,
      timeouts: { connect: 500 },
    });

    expect(result.success).toBe(false);
    expect(result.code).toBe('DISCORD_NOT_RUNNING');
  });
});
