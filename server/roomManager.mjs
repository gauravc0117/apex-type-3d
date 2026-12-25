import { randomInt } from 'node:crypto';
import fs from 'node:fs';

export const MIN_RACE_SECONDS = 30;
export const MAX_RACE_SECONDS = 240; // 4 minutes max
export const WORLD_UNITS_PER_SECOND_TARGET = 22;
export const MAX_ALLOWED_PLAYER_WPM = 165;
export const MAX_ALLOWED_WORLD_UNITS_PER_SEC = 72; // ~190 KM/H absolute physical upper bound w/ surge

export const ALLOWED_VEHICLE_IDS = new Set([
  'apex_comet',
  'valkyrie_super',
  'thunder_bolt',
  'kuroki_drift',
  'solstice_ev',
  'mirage_speedster',
  'monza_gt',
  'dune_crusher',
  'cyber_phantom',
  'viper_formula',
  'mercedes_gls_580',
]);

export const ALLOWED_AVATAR_PATHS = new Set([
  '/avatars/racer-01.jpg',
  '/avatars/racer-02.jpg',
  '/avatars/racer-03.jpg',
  '/avatars/racer-04.jpg',
  '/avatars/racer-05.svg',
  '/avatars/racer-06.svg',
  '/avatars/racer-07.svg',
  '/avatars/racer-08.svg',
  '/avatars/racer-09.svg',
  '/avatars/racer-10.svg',
]);

export function sanitizeDriverName(rawName, fallback = 'Racer') {
  const noCtrl = Array.from(String(rawName || ''))
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('');
  const cleaned = noCtrl
    .replace(/[<>"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 2 ? cleaned : fallback;
}

export function sanitizeAvatarPath(rawAvatar, fallback = '/avatars/racer-01.jpg') {
  const candidate = String(rawAvatar || '').trim();
  return ALLOWED_AVATAR_PATHS.has(candidate) ? candidate : fallback;
}

export function sanitizeVehicleId(rawVehicleId, fallback = 'apex_comet') {
  const candidate = String(rawVehicleId || '').trim();
  return ALLOWED_VEHICLE_IDS.has(candidate) ? candidate : fallback;
}

export function sanitizePlayerIdentity(rawPlayer, fallbackName = 'Racer', fallbackAvatar = '/avatars/racer-01.jpg') {
  const safeObj = rawPlayer && typeof rawPlayer === 'object' ? rawPlayer : {};
  return {
    name: sanitizeDriverName(safeObj.name, fallbackName),
    avatar: sanitizeAvatarPath(safeObj.avatar, fallbackAvatar),
    vehicleId: sanitizeVehicleId(safeObj.vehicleId, 'apex_comet'),
  };
}

/**
 * Validates and clamps incoming multiplayer race progress against physical time-elapsed
 * bounds so client-side teleport / speed / word-count spoofing cannot cheat wins.
 */
export function validateRaceProgressUpdate({
  player,
  msg,
  roomTrackLength,
  raceStartAt,
  nowMs,
}) {
  const elapsedSec = Math.max(0.15, (nowMs - raceStartAt) / 1000);
  const dtSec = Math.max(0.05, (nowMs - (player.lastProgressAt || raceStartAt)) / 1000);

  // Absolute physical upper bound from race start + incremental step bound
  const maxByTotalTime = elapsedSec * MAX_ALLOWED_WORLD_UNITS_PER_SEC + 14;
  const maxByStep = (player.distance || 0) + dtSec * (MAX_ALLOWED_WORLD_UNITS_PER_SEC + 8) + 12;
  const physicalMaxDistance = Math.min(roomTrackLength, maxByTotalTime, maxByStep);

  const rawDist = Number(msg.distance);
  let nextDistance = player.distance || 0;
  let rejectedCheat = false;

  if (Number.isFinite(rawDist)) {
    const clampedNonNeg = Math.max(player.distance || 0, rawDist);
    if (rawDist > maxByTotalTime + 25) {
      rejectedCheat = true;
    }
    nextDistance = Math.min(clampedNonNeg, physicalMaxDistance);
  }

  const rawSpeed = Number(msg.speed);
  const nextSpeed = Number.isFinite(rawSpeed)
    ? Math.min(Math.max(rawSpeed, 0), MAX_ALLOWED_PLAYER_WPM + 20)
    : player.speed || 0;

  const rawWpm = Number(msg.wpm);
  const nextWpm = Number.isFinite(rawWpm)
    ? Math.min(Math.max(rawWpm, 0), MAX_ALLOWED_PLAYER_WPM)
    : player.wpm || 0;

  const rawAcc = Number(msg.accuracy);
  const nextAccuracy = Number.isFinite(rawAcc)
    ? Math.min(100, Math.max(0, rawAcc))
    : player.accuracy ?? 100;

  const maxPlausibleWords = Math.floor(elapsedSec * 4) + 2;
  const rawCw = Number(msg.correctWords);
  const nextCorrectWords = Number.isFinite(rawCw)
    ? Math.min(Math.max(Math.round(rawCw), player.correctWords || 0), maxPlausibleWords)
    : player.correctWords || 0;

  const rawWw = Number(msg.wrongWords);
  const nextWrongWords = Number.isFinite(rawWw)
    ? Math.min(Math.max(Math.round(rawWw), player.wrongWords || 0), maxPlausibleWords + 8)
    : player.wrongWords || 0;

  return {
    distance: nextDistance,
    speed: nextSpeed,
    wpm: nextWpm,
    accuracy: nextAccuracy,
    correctWords: nextCorrectWords,
    wrongWords: nextWrongWords,
    rejectedCheat,
  };
}

const GRAMMAR_PACKS = JSON.parse(
  fs.readFileSync(new URL('../src/data/grammarPacks.json', import.meta.url), 'utf8'),
);

export const VALID_GRAMMAR_IDS = GRAMMAR_PACKS.map((pack) => pack.id);
export const DEFAULT_GRAMMAR_CATEGORY = 'race';

export function normalizeGrammarCategory(categoryId) {
  const id = String(categoryId || DEFAULT_GRAMMAR_CATEGORY).trim();
  return VALID_GRAMMAR_IDS.includes(id) ? id : DEFAULT_GRAMMAR_CATEGORY;
}

export function generateWordList(count = 160, grammarCategory = DEFAULT_GRAMMAR_CATEGORY) {
  const normalized = normalizeGrammarCategory(grammarCategory);
  const pack = GRAMMAR_PACKS.find((p) => p.id === normalized) || GRAMMAR_PACKS[0];
  const pool = pack.words;
  const result = [];
  let prev = '';
  for (let i = 0; i < count; i++) {
    let pick = pool[Math.floor(Math.random() * pool.length)];
    if (pick === prev && pool.length > 1) {
      pick = pool[(pool.indexOf(pick) + 1) % pool.length];
    }
    result.push(pick);
    prev = pick;
  }
  return result;
}

export function clampDurationSeconds(seconds) {
  const num = Number(seconds);
  if (!Number.isFinite(num)) return 120;
  return Math.min(Math.max(Math.round(num), MIN_RACE_SECONDS), MAX_RACE_SECONDS);
}

export function computeTrackLengthForDuration(durationSeconds) {
  const clamped = clampDurationSeconds(durationSeconds);
  return clamped * WORLD_UNITS_PER_SECOND_TARGET;
}

export function createRoomCode(existingCodes) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const code = String(randomInt(1000, 10000));
    if (!existingCodes.has(code)) return code;
  }
  throw new Error('No room codes available');
}

export function createAIBots(excludeVehicleIds = []) {
  const aiConfigs = [
    { id: 'ai_1', name: 'Rex', lane: 0, vehicleId: 'thunder_bolt', color: '#DC2626', avatar: '/avatars/racer-03.jpg' },
    { id: 'ai_2', name: 'Vega', lane: 2, vehicleId: 'kuroki_drift', color: '#06B6D4', avatar: '/avatars/racer-09.svg' },
    { id: 'ai_3', name: 'Bolt', lane: 4, vehicleId: 'viper_formula', color: '#F1F5F9', avatar: '/avatars/racer-08.svg' },
  ];
  const fallbackPool = ['monza_gt', 'valkyrie_super', 'cyber_phantom', 'solstice_ev', 'dune_crusher'];
  let fbIdx = 0;

  return aiConfigs.map((cfg) => {
    let vehicleId = cfg.vehicleId;
    if (excludeVehicleIds.includes(vehicleId)) {
      vehicleId = fallbackPool[fbIdx++ % fallbackPool.length];
    }
    return {
      ...cfg,
      isAI: true,
      vehicleId,
      ready: true,
      connected: true,
      distance: 0,
      speed: 0,
      wpm: 0,
      accuracy: 100,
      finished: false,
      finishTime: null,
    };
  });
}

export function sanitizeRoomForClient(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    status: room.status, // 'waiting' | 'countdown' | 'racing' | 'finished'
    durationSeconds: room.durationSeconds,
    trackLength: room.trackLength,
    includeAI: room.includeAI,
    themeMode: room.themeMode,
    grammarCategory: normalizeGrammarCategory(room.grammarCategory),
    timeRemainingMs: room.timeRemainingMs,
    players: room.players.map((p) => ({
      id: p.id,
      name: p.name,
      avatar: p.avatar,
      vehicleId: p.vehicleId,
      isHost: p.id === room.hostId,
      isAI: false,
      ready: p.ready,
      connected: p.connected,
      lane: p.lane,
      distance: p.distance,
      speed: p.speed,
      wpm: p.wpm,
      accuracy: p.accuracy,
      correctWords: p.correctWords || 0,
      wrongWords: p.wrongWords || 0,
      finished: p.finished,
      finishTime: p.finishTime,
    })),
    aiBots: (room.aiBots || []).map((b) => ({
      id: b.id,
      name: b.name,
      avatar: b.avatar,
      vehicleId: b.vehicleId,
      color: b.color,
      isHost: false,
      isAI: true,
      lane: b.lane,
      distance: b.distance,
      speed: b.speed,
      wpm: b.wpm,
      accuracy: 100,
      correctWords: 0,
      wrongWords: 0,
      finished: b.finished,
      finishTime: b.finishTime,
    })),
  };
}

export function computeRaceMatchScore({
  distance = 0,
  trackLength = 500,
  wpm = 0,
  correctWords = 0,
  wrongWords = 0,
  accuracy = 100,
  finished = false,
  isAI = false,
}) {
  const safeTrack = Math.max(trackLength, 1);
  const progressPts = (Math.min(distance, safeTrack) / safeTrack) * 1000;
  if (isAI) {
    return Math.round(progressPts + (finished ? 450 : 0) + wpm * 2);
  }
  const effectiveWpmPts = Math.max(0, wpm) * Math.max(0.25, Math.min(1, accuracy / 100)) * 5;
  const rightWordPts = Math.max(0, correctWords) * 55;
  const wrongWordPenalty = Math.max(0, wrongWords) * 30;
  const finishBonus = finished && correctWords > 0 ? 450 : 0;
  return Math.max(
    0,
    Math.round(progressPts + rightWordPts - wrongWordPenalty + effectiveWpmPts + finishBonus),
  );
}

export function rankRoomStandings(allRacers, trackLength, hostId = '') {
  const scored = allRacers.map((r) => ({
    racer: r,
    matchScore: computeRaceMatchScore({
      distance: r.distance,
      trackLength,
      wpm: r.wpm,
      correctWords: r.correctWords || 0,
      wrongWords: r.wrongWords || 0,
      accuracy: r.accuracy ?? 100,
      finished: r.finished,
      isAI: Boolean(r.isAI),
    }),
  }));

  scored.sort((a, b) => {
    const aValidFinish = a.racer.finished && (a.racer.isAI || (a.racer.correctWords || 0) > 0);
    const bValidFinish = b.racer.finished && (b.racer.isAI || (b.racer.correctWords || 0) > 0);
    if (aValidFinish && bValidFinish) {
      if (Math.abs((a.racer.finishTime || 0) - (b.racer.finishTime || 0)) > 150) {
        return (a.racer.finishTime || 0) - (b.racer.finishTime || 0);
      }
      if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
      return (b.racer.correctWords || 0) - (a.racer.correctWords || 0);
    }
    if (aValidFinish) return -1;
    if (bValidFinish) return 1;
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    if ((b.racer.correctWords || 0) !== (a.racer.correctWords || 0)) {
      return (b.racer.correctWords || 0) - (a.racer.correctWords || 0);
    }
    return b.racer.distance - a.racer.distance;
  });

  return scored.map((item, idx) => ({
    id: item.racer.id,
    name: item.racer.name,
    avatar: item.racer.avatar,
    vehicleId: item.racer.vehicleId,
    isHost: Boolean(item.racer.isHost) || (Boolean(hostId) && item.racer.id === hostId),
    isAI: Boolean(item.racer.isAI),
    position: idx + 1,
    distance: item.racer.distance,
    wpm: Math.round(item.racer.wpm || 0),
    accuracy: Math.round(item.racer.accuracy ?? 100),
    correctWords: item.racer.correctWords || 0,
    wrongWords: item.racer.wrongWords || 0,
    matchScore: item.matchScore,
    finished: item.racer.finished,
    finishTime: item.racer.finishTime,
  }));
}
