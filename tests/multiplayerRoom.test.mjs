import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { WebSocket } from 'ws';
import {
  MAX_RACE_SECONDS,
  MIN_RACE_SECONDS,
  VALID_GRAMMAR_IDS,
  WORLD_UNITS_PER_SECOND_TARGET,
  clampDurationSeconds,
  computeTrackLengthForDuration,
  createAIBots,
  createRoomCode,
  generateWordList,
  normalizeGrammarCategory,
  rankRoomStandings,
  sanitizePlayerIdentity,
  sanitizeRoomForClient,
  validateRaceProgressUpdate,
} from '../server/roomManager.mjs';

const grammarPacks = JSON.parse(
  fs.readFileSync(new URL('../src/data/grammarPacks.json', import.meta.url), 'utf8'),
);

describe('Multiplayer roomManager helpers', () => {
  it('generates unique 4-digit numeric room codes', () => {
    const existing = new Set(['1234', '5678']);
    for (let i = 0; i < 40; i++) {
      const code = createRoomCode(existing);
      assert.match(code, /^\d{4}$/);
      assert.equal(existing.has(code), false);
      existing.add(code);
    }
  });

  it('clamps duration between 30s and 240s (4 minutes)', () => {
    assert.equal(clampDurationSeconds(5), MIN_RACE_SECONDS);
    assert.equal(clampDurationSeconds(30), 30);
    assert.equal(clampDurationSeconds(150), 150);
    assert.equal(clampDurationSeconds(240), MAX_RACE_SECONDS);
    assert.equal(clampDurationSeconds(999), MAX_RACE_SECONDS);
    assert.equal(clampDurationSeconds('invalid'), 120);
  });

  it('scales track length proportionally with race duration (4 min = 5280 units)', () => {
    assert.equal(computeTrackLengthForDuration(30), 30 * WORLD_UNITS_PER_SECOND_TARGET);
    assert.equal(computeTrackLengthForDuration(240), 240 * WORLD_UNITS_PER_SECOND_TARGET);
    assert.equal(computeTrackLengthForDuration(240), 5280);
  });

  it('creates 3 distinct AI bots avoiding player vehicles', () => {
    const bots = createAIBots(['thunder_bolt', 'kuroki_drift']);
    assert.equal(bots.length, 3);
    const botVehicles = new Set(bots.map((b) => b.vehicleId));
    assert.equal(botVehicles.has('thunder_bolt'), false);
    assert.equal(botVehicles.has('kuroki_drift'), false);
    assert.deepEqual(
      bots.map((b) => b.lane),
      [0, 2, 4],
    );
  });

  it('generates word lists without adjacent duplicates', () => {
    const words = generateWordList(80);
    assert.equal(words.length, 80);
    for (let i = 1; i < words.length; i++) {
      assert.notEqual(words[i], words[i - 1]);
    }
  });

  it('defines 10 grammar categories and restricts word lists to the selected category', () => {
    assert.equal(VALID_GRAMMAR_IDS.length, 10);
    assert.equal(normalizeGrammarCategory('unknown_cat'), 'race');

    for (const pack of grammarPacks) {
      assert.ok(pack.words.length >= 40);
      const list = generateWordList(50, pack.id);
      const allowed = new Set(pack.words);
      assert.equal(list.every((w) => allowed.has(w)), true);
    }
  });

  it('sanitizes private WebSocket references out of room snapshots', () => {
    const snapshot = sanitizeRoomForClient({
      code: '4829',
      hostId: 'p_1',
      status: 'waiting',
      durationSeconds: 180,
      trackLength: 3960,
      includeAI: false,
      themeMode: 'night',
      timeRemainingMs: 180000,
      players: [
        {
          id: 'p_1',
          ws: { secretSocket: true },
          name: 'Host',
          avatar: '🏎️',
          vehicleId: 'apex_comet',
          ready: true,
          connected: true,
          lane: 1,
          distance: 0,
          speed: 0,
          wpm: 0,
          accuracy: 100,
          finished: false,
          finishTime: null,
        },
      ],
      aiBots: [],
    });

    assert.equal(snapshot.players[0].ws, undefined);
    assert.equal(snapshot.players[0].isHost, true);
    assert.equal(snapshot.code, '4829');
  });

  it('ranks player with more right words #1 when both tie on 32 WPM', () => {
    const standings = rankRoomStandings(
      [
        {
          id: 'u1',
          name: 'User 1 (Mash/Wrong)',
          avatar: '🏎️',
          vehicleId: 'apex_comet',
          isAI: false,
          distance: 280,
          wpm: 32,
          accuracy: 42,
          correctWords: 4,
          wrongWords: 9,
          finished: false,
          finishTime: null,
        },
        {
          id: 'u2',
          name: 'User 2 (Clean Right Words)',
          avatar: '⚡',
          vehicleId: 'valkyrie_super',
          isAI: false,
          distance: 280,
          wpm: 32,
          accuracy: 92,
          correctWords: 12,
          wrongWords: 1,
          finished: false,
          finishTime: null,
        },
      ],
      1000,
      'u1',
    );

    assert.equal(standings[0].id, 'u2');
    assert.equal(standings[0].position, 1);
    assert.equal(standings[0].correctWords, 12);
    assert.equal(standings[1].id, 'u1');
    assert.ok(standings[0].matchScore > standings[1].matchScore);
  });

  it('sanitizes XSS names and rejects disallowed avatar URLs or vehicle IDs', () => {
    const cleaned = sanitizePlayerIdentity({
      name: '<script>alert(1)</script>Turbo',
      avatar: 'javascript:alert(1)',
      vehicleId: 'hacked_ufo',
    });
    assert.equal(cleaned.name.includes('<'), false);
    assert.equal(cleaned.name.includes('>'), false);
    assert.equal(cleaned.avatar, '/avatars/racer-01.jpg');
    assert.equal(cleaned.vehicleId, 'apex_comet');

    const valid = sanitizePlayerIdentity({
      name: '  SpeedKing  ',
      avatar: '/avatars/racer-05.svg',
      vehicleId: 'valkyrie_super',
    });
    assert.equal(valid.name, 'SpeedKing');
    assert.equal(valid.avatar, '/avatars/racer-05.svg');
    assert.equal(valid.vehicleId, 'valkyrie_super');
  });

  it('blocks impossible speed teleports while allowing legitimate typing speed updates', () => {
    const player = { distance: 0, speed: 0, wpm: 0, accuracy: 100, correctWords: 0, wrongWords: 0, lastProgressAt: 0 };
    const startAt = 10000;

    // Teleport cheat attempt at 0.5s after race start
    const cheatCheck = validateRaceProgressUpdate({
      player,
      msg: { distance: 5280, speed: 999, wpm: 999, accuracy: 250, correctWords: 90, wrongWords: 0 },
      roomTrackLength: 5280,
      raceStartAt: startAt,
      nowMs: startAt + 500,
    });
    assert.equal(cheatCheck.rejectedCheat, true);
    assert.ok(cheatCheck.distance < 100);
    assert.ok(cheatCheck.wpm <= 165);
    assert.equal(cheatCheck.accuracy, 100);
    assert.ok(cheatCheck.correctWords <= 5);

    // Legitimate fast typer at 5s (~34 units/sec -> 150 units)
    const legitCheck = validateRaceProgressUpdate({
      player: { ...player, distance: 120, lastProgressAt: startAt + 4200 },
      msg: { distance: 150, speed: 85, wpm: 82, accuracy: 96, correctWords: 8, wrongWords: 1 },
      roomTrackLength: 5280,
      raceStartAt: startAt,
      nowMs: startAt + 5000,
    });
    assert.equal(legitCheck.rejectedCheat, false);
    assert.equal(legitCheck.distance, 150);
    assert.equal(legitCheck.correctWords, 8);
  });
});

function nextMatchingMessage(ws, predicate, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    const onMessage = (raw) => {
      const data = JSON.parse(String(raw));
      if (predicate(data)) {
        cleanup();
        resolve(data);
      }
    };

    const onError = (err) => {
      cleanup();
      reject(err);
    };

    const cleanup = () => {
      clearTimeout(timer);
      ws.off('message', onMessage);
      ws.off('error', onError);
    };

    ws.on('message', onMessage);
    ws.on('error', onError);
  });
}

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
  });
}

describe('WebSocket Server E2E Multiplayer Flow', () => {
  it('supports create room -> 4-digit join -> host settings -> start -> progress finish', async () => {
    const port = 3099;
    const serverProc = spawn('node', ['server/index.mjs'], {
      env: { ...process.env, PORT: String(port), WS_PORT: String(port) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('WS server failed to start')), 5000);
        serverProc.stdout.on('data', (chunk) => {
          if (String(chunk).includes('listening')) {
            clearTimeout(timer);
            resolve();
          }
        });
        serverProc.stderr.on('data', (chunk) => {
          const text = String(chunk);
          if (text.toLowerCase().includes('error')) {
            clearTimeout(timer);
            reject(new Error(text));
          }
        });
      });

      const hostWs = await connectClient(`ws://127.0.0.1:${port}/ws`);
      const guestWs = await connectClient(`ws://127.0.0.1:${port}/ws`);

      // Verify HTTP security headers, path traversal guard, and method restriction
      const healthRes = await fetch(`http://127.0.0.1:${port}/health`);
      assert.equal(healthRes.status, 200);
      assert.equal(healthRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(healthRes.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert.ok(healthRes.headers.get('content-security-policy')?.includes("script-src 'self'"));

      const travRes = await fetch(`http://127.0.0.1:${port}/..%2fpackage.json`);
      assert.equal(travRes.status, 403);

      const postRes = await fetch(`http://127.0.0.1:${port}/health`, { method: 'POST' });
      assert.equal(postRes.status, 405);

      // 1. Host creates room (verify XSS & fake avatar payload are sanitized server-side)
      const hostJoinedPromise = nextMatchingMessage(hostWs, (m) => m.type === 'room:joined');
      hostWs.send(
        JSON.stringify({
          type: 'room:create',
          player: { name: '<b>Alpha</b>', avatar: 'javascript:alert(1)', vehicleId: 'apex_comet' },
          durationSeconds: 120,
          includeAI: false,
          themeMode: 'night',
          grammarCategory: 'science',
        }),
      );
      const hostJoined = await hostJoinedPromise;
      const roomCode = hostJoined.room.code;
      assert.match(roomCode, /^\d{4}$/);
      assert.equal(hostJoined.room.players[0].name, 'bAlpha/b');
      assert.equal(hostJoined.room.players[0].avatar, '/avatars/racer-01.jpg');
      assert.equal(hostJoined.room.grammarCategory, 'science');

      // 1b. Brute-force 4-digit join attempts trigger rate limiter cleanly
      const bruteSocket = await connectClient(`ws://127.0.0.1:${port}/ws`);
      let sawRateLimitMsg = false;
      for (let attempt = 0; attempt < 9; attempt++) {
        const errP = nextMatchingMessage(bruteSocket, (m) => m.type === 'room:error');
        bruteSocket.send(JSON.stringify({ type: 'room:join', code: '0000' }));
        const errMsg = await errP;
        if (String(errMsg.message).includes('Too many invalid')) {
          sawRateLimitMsg = true;
          break;
        }
      }
      assert.equal(sawRateLimitMsg, true);
      bruteSocket.close();

      // 2. Guest joins with 4-digit code
      const guestJoinedPromise = nextMatchingMessage(guestWs, (m) => m.type === 'room:joined');
      const hostSawGuestPromise = nextMatchingMessage(
        hostWs,
        (m) => m.type === 'room:state' && m.room?.players?.length === 2,
      );
      guestWs.send(
        JSON.stringify({
          type: 'room:join',
          code: roomCode,
          player: { name: 'Beta', avatar: '/avatars/racer-02.jpg', vehicleId: 'valkyrie_super' },
        }),
      );
      const [guestJoined, hostUpdated] = await Promise.all([
        guestJoinedPromise,
        hostSawGuestPromise,
      ]);
      assert.equal(guestJoined.room.code, roomCode);
      assert.equal(hostUpdated.room.players.length, 2);

      // 3. Guest cannot override host duration; Host sets 240s (4 minutes) + AI + coding grammar
      guestWs.send(JSON.stringify({ type: 'room:update_settings', durationSeconds: 60 }));
      const hostSettingsSync = nextMatchingMessage(
        guestWs,
        (m) =>
          m.type === 'room:state' &&
          m.room?.durationSeconds === 240 &&
          m.room?.includeAI === true &&
          m.room?.grammarCategory === 'coding',
      );
      hostWs.send(
        JSON.stringify({
          type: 'room:update_settings',
          durationSeconds: 240,
          includeAI: true,
          grammarCategory: 'coding',
        }),
      );
      const synced = await hostSettingsSync;
      assert.equal(synced.room.trackLength, 5280);
      assert.equal(synced.room.grammarCategory, 'coding');

      // 4. Host starts race -> both get countdown & race:started with coding grammar words
      const countdownHost = nextMatchingMessage(hostWs, (m) => m.type === 'race:countdown');
      const countdownGuest = nextMatchingMessage(guestWs, (m) => m.type === 'race:countdown');
      const startedHost = nextMatchingMessage(hostWs, (m) => m.type === 'race:started', 7000);
      hostWs.send(JSON.stringify({ type: 'room:start' }));

      const [c1, c2] = await Promise.all([countdownHost, countdownGuest]);
      assert.equal(c1.room.aiBots.length, 3);
      assert.equal(c1.words.length, c2.words.length);
      const codingWords = new Set(grammarPacks.find((p) => p.id === 'coding').words);
      assert.equal(c1.words.every((w) => codingWords.has(w)), true);
      await startedHost;

      // 5. Anti-cheat blocks immediate teleport to 5280 at t=0.1s, while allowing valid speed update
      hostWs.send(
        JSON.stringify({
          type: 'race:progress',
          distance: 5280,
          speed: 999,
          wpm: 999,
          accuracy: 100,
          correctWords: 50,
          wrongWords: 0,
        }),
      );
      const tickAfterCheat = await nextMatchingMessage(hostWs, (m) => m.type === 'race:tick');
      const hostSnap = tickAfterCheat.players.find((p) => p.id === hostJoined.clientId);
      assert.ok(hostSnap && hostSnap.distance < 150, `Expected teleport clamped (<150), got ${hostSnap?.distance}`);
      assert.equal(hostSnap?.finished, false);

      hostWs.close();
      guestWs.close();
    } finally {
      serverProc.kill('SIGTERM');
    }
  });
});
