import * as net from 'node:net';
import { existsSync } from 'node:fs';

export const OPCODES = {
  HANDSHAKE: 0,
  FRAME: 1,
  CLOSE: 2,
  PING: 3,
  PONG: 4,
} as const;

export const MAX_PAYLOAD_SIZE = 64 * 1024; // 64 KB maximum payload bound
export const REDIRECT_URI = 'http://127.0.0.1:4323';

export interface IpcFrame {
  opcode: number;
  payload: any;
}

export interface DiscordUser {
  id?: string;
  username?: string | null;
  global_name?: string | null;
  bot?: boolean;
}

export interface DiscordVoiceState {
  nick?: string | null;
  user?: DiscordUser | null;
}

export interface RosterSuccessResult {
  success: true;
  channelName: string;
  members: string[];
}

export interface RosterErrorResult {
  success: false;
  code: 'NOT_IN_VOICE' | 'DISCORD_NOT_RUNNING' | 'AUTH_FAILED' | 'IPC_ERROR';
  message: string;
}

export type RosterResult = RosterSuccessResult | RosterErrorResult;

export interface FetchRosterTimeouts {
  connect?: number;
  handshake?: number;
  authorize?: number;
  tokenExchange?: number;
  authenticate?: number;
  rosterQuery?: number;
  overall?: number;
}

export interface FetchRosterOptions {
  clientId: string;
  clientSecret: string;
  socketPath?: string;
  tokenEndpointUrl?: string;
  timeouts?: FetchRosterTimeouts;
}

/**
 * Encodes an IPC packet: 4-byte LE opcode + 4-byte LE JSON payload length + UTF-8 JSON.
 */
export function encodeFrame(opcode: number, payload: unknown): Uint8Array {
  const jsonStr = JSON.stringify(payload);
  const jsonBytes = Buffer.from(jsonStr, 'utf-8');
  if (jsonBytes.length > MAX_PAYLOAD_SIZE) {
    throw new Error(`Payload size ${jsonBytes.length} exceeds maximum allowed size of ${MAX_PAYLOAD_SIZE} bytes`);
  }
  const buffer = Buffer.alloc(8 + jsonBytes.length);
  buffer.writeUInt32LE(opcode, 0);
  buffer.writeUInt32LE(jsonBytes.length, 4);
  jsonBytes.copy(buffer, 8);
  return buffer;
}

/**
 * Decodes IPC packets from a buffer, supporting fragmented stream chunks.
 * Enforces 64 KB maximum payload bound per frame.
 */
export function decodeFrames(buffer: Buffer): { frames: IpcFrame[]; remainder: Buffer } {
  const frames: IpcFrame[] = [];
  let offset = 0;

  while (offset + 8 <= buffer.length) {
    const opcode = buffer.readUInt32LE(offset);
    const length = buffer.readUInt32LE(offset + 4);

    if (length > MAX_PAYLOAD_SIZE) {
      throw new Error(`Frame payload size ${length} exceeds maximum allowed size of ${MAX_PAYLOAD_SIZE} bytes`);
    }

    if (offset + 8 + length > buffer.length) {
      // Incomplete frame, wait for more chunks
      break;
    }

    const payloadBytes = buffer.subarray(offset + 8, offset + 8 + length);
    const jsonStr = payloadBytes.toString('utf-8');
    let payload: any;
    try {
      payload = JSON.parse(jsonStr);
    } catch (err) {
      throw new Error(`Invalid JSON payload in IPC frame: ${err instanceof Error ? err.message : String(err)}`);
    }

    frames.push({ opcode, payload });
    offset += 8 + length;
  }

  const remainder = buffer.subarray(offset);
  return { frames, remainder };
}

/**
 * Generates candidate Linux Unix domain socket paths in strict priority order for indices 0..9:
 * 1. ${XDG_RUNTIME_DIR}/discord-ipc-{i}
 * 2. /tmp/discord-ipc-{i}
 * 3. ${XDG_RUNTIME_DIR}/snap.discord/discord-ipc-{i}
 * 4. ${XDG_RUNTIME_DIR}/app/com.discordapp.Discord/discord-ipc-{i}
 * 5. ${XDG_RUNTIME_DIR}/app/dev.vencord.Vesktop/discord-ipc-{i}
 */
export function getLinuxSocketCandidates(env = process.env): string[] {
  const xdg = env.XDG_RUNTIME_DIR;
  const candidates: string[] = [];

  for (let i = 0; i <= 9; i++) {
    if (xdg) {
      candidates.push(`${xdg}/discord-ipc-${i}`);
    }
    candidates.push(`/tmp/discord-ipc-${i}`);
    if (xdg) {
      candidates.push(`${xdg}/snap.discord/discord-ipc-${i}`);
      candidates.push(`${xdg}/app/com.discordapp.Discord/discord-ipc-${i}`);
      candidates.push(`${xdg}/app/dev.vencord.Vesktop/discord-ipc-${i}`);
    }
  }

  return candidates;
}

/**
 * Discovers an active Discord Unix domain socket by checking candidate paths.
 */
export async function findDiscordSocketPath(customCandidates?: string[]): Promise<string | null> {
  const candidates = customCandidates || getLinuxSocketCandidates();

  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    // Verify connection to ensure socket is live
    const isLive = await new Promise<boolean>((resolve) => {
      const sock = net.createConnection(candidate);
      const timer = setTimeout(() => {
        sock.destroy();
        resolve(false);
      }, 300);

      sock.once('connect', () => {
        clearTimeout(timer);
        sock.destroy();
        resolve(true);
      });

      sock.once('error', () => {
        clearTimeout(timer);
        sock.destroy();
        resolve(false);
      });
    });

    if (isLive) return candidate;
  }

  return null;
}

/**
 * Sanitizes a display name: strips carriage returns & newlines, trims whitespace, clamps to 32 chars.
 */
export function sanitizeDisplayName(name: string): string {
  if (!name) return '';
  return name.replace(/[\r\n]+/g, ' ').trim().slice(0, 32);
}

/**
 * Resolves member display name using precedence: nick > global_name > username.
 * Preserves bot accounts and duplicate names without speculative filtering.
 */
export function extractMemberName(member: DiscordVoiceState): string {
  const raw = member.nick || member.user?.global_name || member.user?.username || '';
  return sanitizeDisplayName(raw);
}

/**
 * Executes a one-shot bounded IPC query to Discord Desktop to retrieve current voice channel roster.
 * Bounded overall operation margin (default 100s) and individual stage timeouts.
 */
export async function fetchVoiceChannelRoster(options: FetchRosterOptions): Promise<RosterResult> {
  const {
    clientId,
    clientSecret,
    socketPath: explicitSocketPath,
    tokenEndpointUrl = 'https://discord.com/api/v10/oauth2/token',
    timeouts = {},
  } = options;

  const connectTimeoutMs = timeouts.connect ?? 5000;
  const handshakeTimeoutMs = timeouts.handshake ?? 5000;
  const authorizeTimeoutMs = timeouts.authorize ?? 60000;
  const tokenExchangeTimeoutMs = timeouts.tokenExchange ?? 10000;
  const authenticateTimeoutMs = timeouts.authenticate ?? 5000;
  const rosterQueryTimeoutMs = timeouts.rosterQuery ?? 5000;
  const overallTimeoutMs = timeouts.overall ?? 100000;

  let activeSocket: net.Socket | null = null;
  let overallTimer: ReturnType<typeof setTimeout> | null = null;

  try {
    const targetSocketPath = explicitSocketPath || await findDiscordSocketPath();
    if (!targetSocketPath) {
      return {
        success: false,
        code: 'DISCORD_NOT_RUNNING',
        message: 'No se detectó Discord Desktop en ejecución.',
      };
    }

    return await new Promise<RosterResult>((resolve) => {
      overallTimer = setTimeout(() => {
        cleanup();
        resolve({
          success: false,
          code: 'IPC_ERROR',
          message: 'Tiempo de espera agotado al comunicarse con Discord Desktop.',
        });
      }, overallTimeoutMs);

      let buffer = Buffer.alloc(0);
      let step: 'connecting' | 'handshake' | 'authorize' | 'authenticate' | 'query' = 'connecting';
      let currentTimer: ReturnType<typeof setTimeout> | null = null;
      let pendingNonce: string | null = null;

      const setStepTimeout = (ms: number, onTimeout: () => void) => {
        if (currentTimer) clearTimeout(currentTimer);
        currentTimer = setTimeout(onTimeout, ms);
      };

      const cleanup = () => {
        if (currentTimer) clearTimeout(currentTimer);
        if (overallTimer) clearTimeout(overallTimer);
        if (activeSocket) {
          activeSocket.removeAllListeners();
          activeSocket.destroy();
          activeSocket = null;
        }
      };

      const socket = net.createConnection(targetSocketPath);
      activeSocket = socket;

      setStepTimeout(connectTimeoutMs, () => {
        cleanup();
        resolve({
          success: false,
          code: 'DISCORD_NOT_RUNNING',
          message: 'No se detectó Discord Desktop en ejecución.',
        });
      });

      socket.once('error', () => {
        cleanup();
        resolve({
          success: false,
          code: step === 'connecting' ? 'DISCORD_NOT_RUNNING' : 'IPC_ERROR',
          message: step === 'connecting'
            ? 'No se detectó Discord Desktop en ejecución.'
            : 'Error de comunicación con Discord IPC.',
        });
      });

      socket.once('connect', () => {
        step = 'handshake';
        setStepTimeout(handshakeTimeoutMs, () => {
          cleanup();
          resolve({
            success: false,
            code: 'IPC_ERROR',
            message: 'Tiempo de espera agotado en handshake con Discord IPC.',
          });
        });

        // Send Opcode 0 (HANDSHAKE)
        const handshakePacket = encodeFrame(OPCODES.HANDSHAKE, {
          v: 1,
          client_id: clientId,
        });
        socket.write(Buffer.from(handshakePacket));
      });

      socket.on('data', async (chunk) => {
        buffer = Buffer.concat([buffer, chunk]);
        let decoded: { frames: IpcFrame[]; remainder: Buffer };
        try {
          decoded = decodeFrames(buffer);
          buffer = decoded.remainder;
        } catch (err) {
          cleanup();
          resolve({
            success: false,
            code: 'IPC_ERROR',
            message: 'Error al decodificar paquetes de Discord IPC.',
          });
          return;
        }

        for (const frame of decoded.frames) {
          if (step === 'handshake') {
            if (frame.opcode === OPCODES.FRAME && frame.payload?.cmd === 'DISPATCH' && frame.payload?.evt === 'READY') {
              // Proceed to AUTHORIZE
              step = 'authorize';
              pendingNonce = crypto.randomUUID();

              setStepTimeout(authorizeTimeoutMs, () => {
                cleanup();
                resolve({
                  success: false,
                  code: 'AUTH_FAILED',
                  message: 'Tiempo de espera agotado esperando autorización en Discord Desktop.',
                });
              });

              const authPacket = encodeFrame(OPCODES.FRAME, {
                cmd: 'AUTHORIZE',
                args: {
                  client_id: clientId,
                  scopes: ['rpc', 'rpc.voice.read'],
                },
                nonce: pendingNonce,
              });
              socket.write(Buffer.from(authPacket));
            }
          } else if (step === 'authorize') {
            if (frame.payload?.nonce === pendingNonce || frame.payload?.cmd === 'AUTHORIZE') {
              if (frame.payload?.evt === 'ERROR' || !frame.payload?.data?.code) {
                cleanup();
                resolve({
                  success: false,
                  code: 'AUTH_FAILED',
                  message: 'Fallo de autenticación con Discord.',
                });
                return;
              }

              const oauthCode = frame.payload.data.code;

              // Exchange OAuth code via HTTP POST
              step = 'authenticate';
              setStepTimeout(tokenExchangeTimeoutMs, () => {
                cleanup();
                resolve({
                  success: false,
                  code: 'AUTH_FAILED',
                  message: 'Fallo al intercambiar el código OAuth con Discord.',
                });
              });

              let accessToken = '';
              try {
                const tokenRes = await fetch(tokenEndpointUrl, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                  body: new URLSearchParams({
                    client_id: clientId,
                    client_secret: clientSecret,
                    grant_type: 'authorization_code',
                    code: oauthCode,
                    redirect_uri: REDIRECT_URI,
                  }).toString(),
                });

                if (!tokenRes.ok) {
                  cleanup();
                  resolve({
                    success: false,
                    code: 'AUTH_FAILED',
                    message: 'Fallo de autenticación con Discord.',
                  });
                  return;
                }

                const tokenData = (await tokenRes.json()) as { access_token?: string };
                if (!tokenData?.access_token) {
                  cleanup();
                  resolve({
                    success: false,
                    code: 'AUTH_FAILED',
                    message: 'Fallo de autenticación con Discord.',
                  });
                  return;
                }
                accessToken = tokenData.access_token;
              } catch {
                cleanup();
                resolve({
                  success: false,
                  code: 'AUTH_FAILED',
                  message: 'Fallo de comunicación al intercambiar token con Discord.',
                });
                return;
              }

              // Send AUTHENTICATE via IPC socket
              pendingNonce = crypto.randomUUID();
              setStepTimeout(authenticateTimeoutMs, () => {
                cleanup();
                resolve({
                  success: false,
                  code: 'AUTH_FAILED',
                  message: 'Tiempo de espera agotado al autenticar sesión IPC.',
                });
              });

              const authPacket = encodeFrame(OPCODES.FRAME, {
                cmd: 'AUTHENTICATE',
                args: { access_token: accessToken },
                nonce: pendingNonce,
              });
              socket.write(Buffer.from(authPacket));
            }
          } else if (step === 'authenticate') {
            if (frame.payload?.nonce === pendingNonce || frame.payload?.cmd === 'AUTHENTICATE') {
              if (frame.payload?.evt === 'ERROR') {
                cleanup();
                resolve({
                  success: false,
                  code: 'AUTH_FAILED',
                  message: 'Fallo de autenticación con Discord.',
                });
                return;
              }

              // Authenticated! Now query GET_SELECTED_VOICE_CHANNEL
              step = 'query';
              pendingNonce = crypto.randomUUID();
              setStepTimeout(rosterQueryTimeoutMs, () => {
                cleanup();
                resolve({
                  success: false,
                  code: 'IPC_ERROR',
                  message: 'Tiempo de espera agotado al consultar el canal de voz.',
                });
              });

              const queryPacket = encodeFrame(OPCODES.FRAME, {
                cmd: 'GET_SELECTED_VOICE_CHANNEL',
                args: {},
                nonce: pendingNonce,
              });
              socket.write(Buffer.from(queryPacket));
            }
          } else if (step === 'query') {
            if (frame.payload?.nonce === pendingNonce || frame.payload?.cmd === 'GET_SELECTED_VOICE_CHANNEL') {
              cleanup();

              const data = frame.payload?.data;
              if (!data || !data.id) {
                resolve({
                  success: false,
                  code: 'NOT_IN_VOICE',
                  message: 'No estás en un canal de voz en Discord Desktop.',
                });
                return;
              }

              const channelName = data.name || 'Canal de voz';
              const rawVoiceStates: DiscordVoiceState[] = Array.isArray(data.voice_states) ? data.voice_states : [];

              // Extract member names, preserving bot accounts and duplicate display names
              const members: string[] = [];
              for (const state of rawVoiceStates) {
                const name = extractMemberName(state);
                if (name) {
                  members.push(name);
                }
              }

              resolve({
                success: true,
                channelName,
                members,
              });
              return;
            }
          }
        }
      });
    });
  } catch (err) {
    if (overallTimer) clearTimeout(overallTimer);
    if (activeSocket) {
      activeSocket.destroy();
      activeSocket = null;
    }
    return {
      success: false,
      code: 'IPC_ERROR',
      message: 'Error inesperado al comunicarse con Discord IPC.',
    };
  }
}
