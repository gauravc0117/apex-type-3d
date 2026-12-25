import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import {
  clampDurationSeconds,
  computeTrackLengthForDuration,
  createAIBots,
  createRoomCode,
  generateWordList,
  normalizeGrammarCategory,
  rankRoomStandings,
  sanitizeAvatarPath,
  sanitizeDriverName,
  sanitizePlayerIdentity,
  sanitizeRoomForClient,
  sanitizeVehicleId,
  validateRaceProgressUpdate,
} from './roomManager.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const DIST_INDEX = path.join(DIST_DIR, 'index.html');
const PORT = Number(process.env.WS_PORT || process.env.PORT || 3001);

const MAX_TOTAL_CLIENTS = 200;
const MAX_CONNS_PER_IP = 12;
const MAX_ROOMS = 80;
const MAX_WS_PAYLOAD_BYTES = 8 * 1024;
const IDLE_ROOM_TTL_MS = 30 * 60 * 1000;

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; child-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; img-src 'self' data: blob:; connect-src 'self' ws: wss:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.json': 'application/json',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.fbx': 'application/octet-stream',
  '.wasm': 'application/wasm',
};

const rooms = new Map();
const clients = new Map(); // ws -> { clientId, ip, roomCode, msgTimes, joinFailTimes, rateStrikes }
const connsByIp = new Map(); // ip -> count

let nextClientSeq = 1;

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastRoom(room, payload) {
  room.players.forEach((p) => {
    if (p.ws && p.ws.readyState === 1) {
      sendJson(p.ws, payload);
    }
  });
}

function broadcastRoomSnapshot(room) {
  broadcastRoom(room, {
    type: 'room:state',
    room: sanitizeRoomForClient(room),
  });
}

function clearRoomTimers(room) {
  if (room.countdownTimer) {
    clearTimeout(room.countdownTimer);
    room.countdownTimer = null;
  }
  if (room.raceInterval) {
    clearInterval(room.raceInterval);
    room.raceInterval = null;
  }
}

function finishRoomRace(room, reason = 'completed') {
  if (room.status === 'finished') return;
  clearRoomTimers(room);
  room.status = 'finished';

  const allRacers = [...room.players, ...(room.aiBots || [])];
  const standings = rankRoomStandings(allRacers, room.trackLength, room.hostId);

  broadcastRoom(room, {
    type: 'race:finished',
    reason,
    standings,
    room: sanitizeRoomForClient(room),
  });
}

function removeClientFromRoom(ws, deleteClientRecord = true) {
  const meta = clients.get(ws);
  if (!meta) return;
  const { clientId, roomCode } = meta;
  meta.roomCode = null;
  if (deleteClientRecord) {
    clients.delete(ws);
  }

  if (!roomCode) return;
  const room = rooms.get(roomCode);
  if (!room) return;

  room.players = room.players.filter((p) => p.id !== clientId);

  if (room.players.length === 0) {
    clearRoomTimers(room);
    rooms.delete(roomCode);
    return;
  }

  // If host left, promote the remaining player so the room never soft-locks
  if (room.hostId === clientId) {
    room.hostId = room.players[0].id;
    room.players[0].ready = true;
    room.players[0].lane = 1;
  }

  if (room.status === 'racing' || room.status === 'countdown') {
    clearRoomTimers(room);
    room.status = 'waiting';
    room.timeRemainingMs = room.durationSeconds * 1000;
    broadcastRoom(room, {
      type: 'room:opponent_left',
      message: 'Opponent left the race. Returned to room lobby.',
    });
  }

  broadcastRoomSnapshot(room);
}

// Garbage-collect stale abandoned waiting rooms periodically
setInterval(() => {
  const now = Date.now();
  rooms.forEach((room, code) => {
    if (room.status === 'waiting' && now - (room.lastActivityAt || now) > IDLE_ROOM_TTL_MS) {
      clearRoomTimers(room);
      rooms.delete(code);
    }
  });
}, 5 * 60 * 1000).unref();

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
    res.end('Method Not Allowed');
    return;
  }

  const rawUrl = req.url || '/';
  if (rawUrl.includes('\0')) {
    res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
    res.end('Bad Request');
    return;
  }

  if (rawUrl === '/health') {
    res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }

  // Optional static serving when running built dist standalone
  if (fs.existsSync(DIST_DIR)) {
    let decodedPath = '/';
    try {
      decodedPath = decodeURIComponent(rawUrl.split('?')[0]);
    } catch {
      res.writeHead(400, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
      res.end('Malformed URI');
      return;
    }

    if (decodedPath.includes('..') || decodedPath.includes('\\')) {
      res.writeHead(403, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }

    const relativeTarget = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const candidate = path.resolve(DIST_DIR, relativeTarget);
    const insideDist = candidate.startsWith(DIST_DIR + path.sep);
    let filePath = insideDist && fs.existsSync(candidate) && !fs.statSync(candidate).isDirectory()
      ? candidate
      : DIST_INDEX;

    if (!fs.existsSync(filePath)) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }

    const ext = path.extname(filePath);
    const cacheControl =
      decodedPath.startsWith('/assets/') ||
      decodedPath.startsWith('/models/') ||
      decodedPath.startsWith('/draco/')
        ? 'public, max-age=31536000, immutable'
        : filePath === DIST_INDEX
        ? 'no-cache'
        : 'public, max-age=3600';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Cache-Control': cacheControl,
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.writeHead(200, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain' });
  res.end('APEX TYPE WebSocket server running');
});

const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: MAX_WS_PAYLOAD_BYTES,
});

function checkSlidingLimit(timestamps, now, windowMs, maxCount) {
  while (timestamps.length > 0 && now - timestamps[0] > windowMs) {
    timestamps.shift();
  }
  if (timestamps.length >= maxCount) {
    return false;
  }
  timestamps.push(now);
  return true;
}

function resolveClientIp(req) {
  const peer = String(req.socket.remoteAddress || 'unknown');
  const isInternalProxy =
    peer === '127.0.0.1' ||
    peer === '::1' ||
    peer.startsWith('::ffff:127.') ||
    peer.startsWith('10.') ||
    peer.startsWith('::ffff:10.') ||
    peer.startsWith('192.168.') ||
    peer.startsWith('::ffff:192.168.') ||
    /^(:{2}ffff:)?172\.(1[6-9]|2\d|3[01])\./.test(peer);
  const forwarded = req.headers['x-forwarded-for'];
  if (isInternalProxy && typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim().slice(0, 64);
  }
  return peer;
}

wss.on('connection', (ws, req) => {
  const clientIp = resolveClientIp(req);
  const currentIpConns = connsByIp.get(clientIp) || 0;

  if (clients.size >= MAX_TOTAL_CLIENTS || currentIpConns >= MAX_CONNS_PER_IP) {
    ws.close(1008, 'Server busy or connection limit reached');
    return;
  }
  connsByIp.set(clientIp, currentIpConns + 1);

  const clientId = `p_${nextClientSeq++}`;
  clients.set(ws, {
    clientId,
    ip: clientIp,
    roomCode: null,
    msgTimes: [],
    joinFailTimes: [],
    rateStrikes: 0,
  });
  sendJson(ws, { type: 'session:init', clientId });

  ws.on('error', () => {
    // Prevent malformed client frame errors from crashing the server process
  });

  ws.on('message', (raw) => {
    const meta = clients.get(ws);
    if (!meta) return;

    const now = Date.now();
    if (!checkSlidingLimit(meta.msgTimes, now, 1000, 40)) {
      meta.rateStrikes += 1;
      if (meta.rateStrikes >= 3) {
        ws.close(1008, 'Rate limit exceeded');
      }
      return;
    }

    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.type !== 'string') {
      return;
    }

    switch (msg.type) {
      case 'room:create': {
        if (meta.roomCode) removeClientFromRoom(ws, false);
        if (rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: 'room:error', message: 'Server room capacity reached. Try again soon.' });
          return;
        }

        const identity = sanitizePlayerIdentity(msg.player, 'HostRacer', '/avatars/racer-01.jpg');
        const code = createRoomCode(rooms);
        const durationSeconds = clampDurationSeconds(msg.durationSeconds ?? 120);
        const room = {
          code,
          hostId: clientId,
          status: 'waiting',
          durationSeconds,
          trackLength: computeTrackLengthForDuration(durationSeconds),
          includeAI: Boolean(msg.includeAI),
          themeMode: msg.themeMode === 'day' ? 'day' : 'night',
          grammarCategory: normalizeGrammarCategory(msg.grammarCategory),
          timeRemainingMs: durationSeconds * 1000,
          raceStartAt: 0,
          lastActivityAt: now,
          countdownTimer: null,
          raceInterval: null,
          players: [
            {
              id: clientId,
              ws,
              name: identity.name,
              avatar: identity.avatar,
              vehicleId: identity.vehicleId,
              ready: true,
              connected: true,
              lane: 1,
              distance: 0,
              speed: 0,
              wpm: 0,
              accuracy: 100,
              correctWords: 0,
              wrongWords: 0,
              lastProgressAt: 0,
              finished: false,
              finishTime: null,
            },
          ],
        };
        rooms.set(code, room);
        meta.roomCode = code;
        sendJson(ws, { type: 'room:joined', clientId, room: sanitizeRoomForClient(room) });
        break;
      }

      case 'room:join': {
        const recentFails = meta.joinFailTimes.filter((t) => now - t < 15000);
        meta.joinFailTimes = recentFails;
        if (recentFails.length >= 8) {
          sendJson(ws, {
            type: 'room:error',
            message: 'Too many invalid room code attempts. Please wait a few seconds.',
          });
          return;
        }

        const code = String(msg.code || '').trim();
        if (!/^\d{4}$/.test(code)) {
          meta.joinFailTimes.push(now);
          sendJson(ws, { type: 'room:error', message: 'Enter a valid 4-digit room code.' });
          return;
        }
        const room = rooms.get(code);
        if (!room) {
          meta.joinFailTimes.push(now);
          sendJson(ws, { type: 'room:error', message: `Room ${code} not found.` });
          return;
        }
        if (room.players.length >= 2) {
          sendJson(ws, { type: 'room:error', message: `Room ${code} is already full (2/2 players).` });
          return;
        }
        if (room.status !== 'waiting') {
          sendJson(ws, { type: 'room:error', message: `Race in room ${code} has already started.` });
          return;
        }

        if (meta.roomCode) removeClientFromRoom(ws, false);

        const identity = sanitizePlayerIdentity(msg.player, 'Challenger', '/avatars/racer-02.jpg');
        room.lastActivityAt = now;
        room.players.push({
          id: clientId,
          ws,
          name: identity.name,
          avatar: identity.avatar,
          vehicleId: identity.vehicleId,
          ready: true,
          connected: true,
          lane: 3,
          distance: 0,
          speed: 0,
          wpm: 0,
          accuracy: 100,
          correctWords: 0,
          wrongWords: 0,
          lastProgressAt: 0,
          finished: false,
          finishTime: null,
        });
        meta.roomCode = code;
        sendJson(ws, { type: 'room:joined', clientId, room: sanitizeRoomForClient(room) });
        broadcastRoomSnapshot(room);
        break;
      }

      case 'room:leave': {
        removeClientFromRoom(ws, false);
        break;
      }

      case 'room:update_settings': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room || room.hostId !== clientId || room.status !== 'waiting') return;

        room.lastActivityAt = now;
        if (msg.durationSeconds !== undefined) {
          room.durationSeconds = clampDurationSeconds(msg.durationSeconds);
          room.trackLength = computeTrackLengthForDuration(room.durationSeconds);
          room.timeRemainingMs = room.durationSeconds * 1000;
        }
        if (msg.includeAI !== undefined) {
          room.includeAI = Boolean(msg.includeAI);
        }
        if (msg.themeMode === 'day' || msg.themeMode === 'night') {
          room.themeMode = msg.themeMode;
        }
        if (msg.grammarCategory !== undefined) {
          room.grammarCategory = normalizeGrammarCategory(msg.grammarCategory);
        }
        broadcastRoomSnapshot(room);
        break;
      }

      case 'room:update_player': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room || room.status !== 'waiting') return;
        const player = room.players.find((p) => p.id === clientId);
        if (!player) return;

        room.lastActivityAt = now;
        if (msg.vehicleId) player.vehicleId = sanitizeVehicleId(msg.vehicleId, player.vehicleId);
        if (msg.name) player.name = sanitizeDriverName(msg.name, player.name);
        if (msg.avatar) player.avatar = sanitizeAvatarPath(msg.avatar, player.avatar);
        if (typeof msg.ready === 'boolean') player.ready = msg.ready;

        broadcastRoomSnapshot(room);
        break;
      }

      case 'room:start': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room || room.hostId !== clientId || room.status !== 'waiting') return;
        if (room.players.length < 2) {
          sendJson(ws, { type: 'room:error', message: 'Wait for a second player to join before starting.' });
          return;
        }

        clearRoomTimers(room);
        room.status = 'countdown';
        room.timeRemainingMs = room.durationSeconds * 1000;
        room.players.forEach((p, idx) => {
          p.lane = idx === 0 ? 1 : 3;
          p.distance = 0;
          p.speed = 0;
          p.wpm = 0;
          p.accuracy = 100;
          p.correctWords = 0;
          p.wrongWords = 0;
          p.lastProgressAt = 0;
          p.finished = false;
          p.finishTime = null;
        });
        room.aiBots = room.includeAI
          ? createAIBots(room.players.map((p) => p.vehicleId))
          : [];

        const words = generateWordList(180, room.grammarCategory);
        broadcastRoom(room, {
          type: 'race:countdown',
          words,
          room: sanitizeRoomForClient(room),
        });

        // 3 -> 2 -> 1 -> GO! (~3.7s matching client countdown)
        room.countdownTimer = setTimeout(() => {
          room.status = 'racing';
          room.raceStartAt = Date.now();
          let lastTickAt = room.raceStartAt;
          const durationMs = room.durationSeconds * 1000;

          broadcastRoom(room, {
            type: 'race:started',
            startedAt: room.raceStartAt,
            durationMs,
            room: sanitizeRoomForClient(room),
          });

          room.raceInterval = setInterval(() => {
            const now = Date.now();
            const dt = Math.min((now - lastTickAt) / 1000, 0.25);
            lastTickAt = now;
            const elapsed = now - room.raceStartAt;
            const remaining = Math.max(0, durationMs - elapsed);
            room.timeRemainingMs = remaining;

            // Step server-authoritative AI bots if enabled (steady honest pace, never chases player WPM)
            if (room.aiBots && room.aiBots.length > 0) {
              const anyHumanMoving = room.players.some((p) => (p.wpm || 0) > 0 || (p.distance || 0) >= 12);
              const basePace = anyHumanMoving ? 27 : 13;
              let aiCrossed = false;

              room.aiBots.forEach((bot, bIdx) => {
                if (bot.finished) return;
                const wave = Math.sin(elapsed * 0.0008 + bIdx * 2.1) * 1.4;
                const targetKmh = Math.max(12, basePace + (bIdx - 1) * 1.2 + wave);
                bot.speed += (targetKmh - bot.speed) * Math.min(1, dt * 1.9);
                bot.wpm = bot.speed;
                bot.distance += bot.speed * 0.38 * dt;
                if (bot.distance >= room.trackLength) {
                  bot.distance = room.trackLength;
                  bot.finished = true;
                  bot.finishTime = elapsed;
                  aiCrossed = true;
                }
              });

              if (aiCrossed) {
                finishRoomRace(room, 'crossed_finish');
                return;
              }
            }

            broadcastRoom(room, {
              type: 'race:tick',
              timeRemainingMs: remaining,
              players: room.players.map((p) => ({
                id: p.id,
                distance: p.distance,
                speed: p.speed,
                wpm: p.wpm,
                accuracy: p.accuracy,
                finished: p.finished,
                finishTime: p.finishTime,
              })),
              aiBots: (room.aiBots || []).map((b) => ({
                id: b.id,
                distance: b.distance,
                speed: b.speed,
                wpm: b.wpm,
                finished: b.finished,
                finishTime: b.finishTime,
              })),
            });

            if (remaining <= 0) {
              finishRoomRace(room, 'timeout');
            }
          }, 100);
        }, 3700);
        break;
      }

      case 'race:progress': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room || room.status !== 'racing') return;
        const player = room.players.find((p) => p.id === clientId);
        if (!player) return;

        const checked = validateRaceProgressUpdate({
          player,
          msg,
          roomTrackLength: room.trackLength,
          raceStartAt: room.raceStartAt,
          nowMs: now,
        });

        player.distance = checked.distance;
        player.speed = checked.speed;
        player.wpm = checked.wpm;
        player.accuracy = checked.accuracy;
        player.correctWords = checked.correctWords;
        player.wrongWords = checked.wrongWords;
        player.lastProgressAt = now;
        room.lastActivityAt = now;

        if (!player.finished && !checked.rejectedCheat && player.distance >= room.trackLength) {
          player.distance = room.trackLength;
          player.finished = true;
          player.finishTime = now - room.raceStartAt;
        }

        // In 1v1 / custom race, end as soon as any player legitimately crosses 100%
        if (player.finished) {
          finishRoomRace(room, 'crossed_finish');
        }
        break;
      }

      case 'room:rematch': {
        const room = meta.roomCode ? rooms.get(meta.roomCode) : null;
        if (!room) return;
        clearRoomTimers(room);
        room.status = 'waiting';
        room.lastActivityAt = now;
        room.timeRemainingMs = room.durationSeconds * 1000;
        room.aiBots = [];
        room.players.forEach((p, idx) => {
          p.lane = idx === 0 ? 1 : 3;
          p.distance = 0;
          p.speed = 0;
          p.wpm = 0;
          p.accuracy = 100;
          p.correctWords = 0;
          p.wrongWords = 0;
          p.lastProgressAt = 0;
          p.finished = false;
          p.finishTime = null;
          p.ready = true;
        });
        broadcastRoomSnapshot(room);
        break;
      }

      default:
        break;
    }
  });

  ws.on('close', () => {
    const closeMeta = clients.get(ws);
    if (closeMeta?.ip) {
      const nextCount = Math.max(0, (connsByIp.get(closeMeta.ip) || 1) - 1);
      if (nextCount === 0) connsByIp.delete(closeMeta.ip);
      else connsByIp.set(closeMeta.ip, nextCount);
    }
    removeClientFromRoom(ws, true);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[APEX TYPE WS] Multiplayer server listening on ws://0.0.0.0:${PORT}/ws`);
});
