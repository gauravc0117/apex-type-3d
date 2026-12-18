import type { AIDifficulty } from '../types/game';

/**
 * Conversion factor from KM/H (where 1 WPM = 1 KM/H) to 3D track units/sec.
 * At 45 WPM (45 KM/H) -> 17.1 units/sec -> 500-unit track finishes in ~29 seconds.
 */
export const KMH_TO_WORLD_UNITS = 0.38;

export const MIN_PLAYER_KMH = 10;
export const MAX_PLAYER_KMH = 160;

export interface PlayerSpeedResult {
  wordWpm: number;
  averageWpm: number;
  liveWpm: number;
  targetKmh: number;
  surgeKmh: number;
}

/**
 * Computes word WPM using the standard 5-character word formula:
 *   WPM = (word length / 5) / (time taken in minutes)
 * Maps live WPM directly 1:1 to KM/H (scaled down when typos occur).
 */
export function calculatePlayerRaceSpeed(params: {
  wordLength: number;
  wordDurationMs: number;
  totalCharsTyped: number;
  raceDurationMs: number;
  wordAccuracyPct: number;
  isCorrect: boolean;
  boostMultiplier: number;
}): PlayerSpeedResult {
  const {
    wordLength,
    wordDurationMs,
    totalCharsTyped,
    raceDurationMs,
    wordAccuracyPct,
    isCorrect,
    boostMultiplier,
  } = params;

  const wordMinutes = Math.max(wordDurationMs / 60000, 0.008);
  const rawWordWpm = (wordLength / 5) / wordMinutes;
  const clampedRawWordWpm = Math.min(Math.max(rawWordWpm, 8), MAX_PLAYER_KMH);

  // Wrong words must NEVER fake high speed from holding/mashing keys
  const wordWpm = isCorrect
    ? clampedRawWordWpm
    : Math.max(8, clampedRawWordWpm * Math.min(0.45, (wordAccuracyPct / 100) * 0.6));

  const raceMinutes = Math.max(raceDurationMs / 60000, 0.01);
  const rawAvgWpm = (totalCharsTyped / 5) / raceMinutes;
  const averageWpm = Math.min(Math.max(rawAvgWpm, 8), MAX_PLAYER_KMH);

  // Smooth live WPM displayed on HUD and mapped 1:1 to KM/H
  const liveWpm = Math.max(MIN_PLAYER_KMH, averageWpm * 0.45 + wordWpm * 0.55);

  // Wrong word applies a clear slowdown instead of accelerating the car
  const targetKmh = isCorrect
    ? Math.min(Math.max(liveWpm, MIN_PLAYER_KMH), MAX_PLAYER_KMH)
    : Math.max(MIN_PLAYER_KMH, Math.min(liveWpm, MIN_PLAYER_KMH + (wordAccuracyPct / 100) * 14));

  // Vehicle boostMultiplier adds a brief instant acceleration kick only on clean right words
  const surgeKmh = isCorrect ? Math.max(0, (boostMultiplier - 1) * 15) : 0;

  return {
    wordWpm,
    averageWpm,
    liveWpm,
    targetKmh,
    surgeKmh,
  };
}

/**
 * Computes real-time rolling WPM directly from valid (non-repeated, correctly typed)
 * keystroke timestamps inside a sliding window, so HUD WPM & car KM/H climb and fall
 * smoothly as the player speeds up or slows down mid-word.
 */
export function calculateRollingLiveWpm(
  correctTimestampsMs: number[],
  nowMs: number,
  windowMs: number = 6000,
): number {
  const cutoff = nowMs - windowMs;
  const recent = correctTimestampsMs.filter((t) => t >= cutoff && t <= nowMs);
  if (recent.length < 2) return 0;

  const spanMs = Math.max(nowMs - recent[0] + 220, 900);
  const rawWpm = (recent.length / 5) / (spanMs / 60000);
  return Math.min(Math.max(rawWpm, MIN_PLAYER_KMH), MAX_PLAYER_KMH);
}

export interface TypingStepResult {
  trimmedText: string;
  nextTimestamps: number[];
  liveRollingWpm: number;
  completedWord: boolean;
  isCorrect: boolean;
  wordAccuracy: number;
  addedCorrectChars: number;
  speedRes?: PlayerSpeedResult;
  nextTargetKmh?: number;
  nextLiveWpm?: number;
}

/**
 * Shared real-time typing evaluator used by both Solo and Multiplayer races:
 * tracks only accurately typed keystrokes for rolling live WPM & car acceleration,
 * and applies wrong-word slowdowns when a word finishes inaccurately.
 */
export function evaluateTypingStep(params: {
  inputValue: string;
  prevTypedText: string;
  currentWord: string;
  nowMs: number;
  wordStartTimeMs: number;
  raceStartTimeMs: number;
  totalCharsBefore: number;
  correctTimestampsMs: number[];
  boostMultiplier: number;
}): TypingStepResult {
  const {
    inputValue,
    prevTypedText,
    currentWord,
    nowMs,
    wordStartTimeMs,
    raceStartTimeMs,
    totalCharsBefore,
    correctTimestampsMs,
    boostMultiplier,
  } = params;

  const trimmedText = inputValue.slice(0, currentWord.length);
  const nextTimestamps = correctTimestampsMs.filter((t) => t >= nowMs - 10000);
  let addedValid = false;

  if (trimmedText.length > prevTypedText.length) {
    for (let i = prevTypedText.length; i < trimmedText.length; i++) {
      if (trimmedText[i] === currentWord[i]) {
        nextTimestamps.push(nowMs);
        addedValid = true;
      }
    }
  }
  if (nextTimestamps.length > 48) {
    nextTimestamps.splice(0, nextTimestamps.length - 48);
  }

  const liveRollingWpm = calculateRollingLiveWpm(nextTimestamps, nowMs);

  if (trimmedText.length < currentWord.length) {
    return {
      trimmedText,
      nextTimestamps,
      liveRollingWpm,
      completedWord: false,
      isCorrect: false,
      wordAccuracy: 100,
      addedCorrectChars: 0,
      nextTargetKmh:
        addedValid && liveRollingWpm > 0
          ? Math.min(Math.max(liveRollingWpm, MIN_PLAYER_KMH), MAX_PLAYER_KMH)
          : undefined,
      nextLiveWpm: addedValid && liveRollingWpm > 0 ? liveRollingWpm : undefined,
    };
  }

  const isCorrect = trimmedText === currentWord;
  let correctChars = 0;
  for (let i = 0; i < currentWord.length; i++) {
    if (trimmedText[i] === currentWord[i]) correctChars += 1;
  }
  const wordAccuracy = currentWord.length > 0 ? (correctChars / currentWord.length) * 100 : 0;
  const addedCorrectChars = isCorrect ? currentWord.length : correctChars;

  const speedRes = calculatePlayerRaceSpeed({
    wordLength: currentWord.length,
    wordDurationMs: Math.max(nowMs - wordStartTimeMs, 1),
    totalCharsTyped: totalCharsBefore + addedCorrectChars,
    raceDurationMs: Math.max(nowMs - raceStartTimeMs, 1),
    wordAccuracyPct: wordAccuracy,
    isCorrect,
    boostMultiplier,
  });

  if (!isCorrect) {
    return {
      trimmedText,
      nextTimestamps: nextTimestamps.slice(-2),
      liveRollingWpm,
      completedWord: true,
      isCorrect: false,
      wordAccuracy,
      addedCorrectChars,
      speedRes,
      nextTargetKmh: speedRes.targetKmh,
      nextLiveWpm: speedRes.liveWpm,
    };
  }

  const realLive =
    liveRollingWpm > 0
      ? Math.min(Math.max(liveRollingWpm * 0.55 + speedRes.liveWpm * 0.45, MIN_PLAYER_KMH), MAX_PLAYER_KMH)
      : speedRes.liveWpm;

  return {
    trimmedText,
    nextTimestamps,
    liveRollingWpm,
    completedWord: true,
    isCorrect: true,
    wordAccuracy,
    addedCorrectChars,
    speedRes,
    nextTargetKmh: realLive,
    nextLiveWpm: realLive,
  };
}

/**
 * Computes a steady, honest target KM/H for each AI racer based on selected
 * difficulty (Easy / Normal / Hard) — NEVER chasing player WPM upward so
 * faster typing genuinely overtakes and beats the AI pack like classic racers.
 */
export function calculateAITargetKmh(params: {
  difficulty: AIDifficulty;
  playerWpm: number;
  playerDistance: number;
  aiDistance: number;
  trackLength: number;
  botIndex: number; // 0..3 for Rex, Vega, Bolt, Nova
  timeSec: number;
}): number {
  const {
    difficulty,
    playerWpm,
    playerDistance,
    aiDistance,
    trackLength,
    botIndex,
    timeSec,
  } = params;

  // Calm opening pace off the start line so all 5 cars launch fairly together
  if (playerWpm <= 0 && playerDistance < 14 && aiDistance < 14) {
    const launchBase = difficulty === 'hard' ? 18 : difficulty === 'normal' ? 14 : 11;
    const personality = [0.6, 0.2, -0.2, -0.6][botIndex % 4] ?? 0;
    return Math.max(8, launchBase + personality);
  }

  // Distinct fixed cruise targets per difficulty (KM/H = equivalent WPM needed to pass)
  let baseCruise: number;
  let minKmh: number;
  let maxKmh: number;

  switch (difficulty) {
    case 'easy':
      baseCruise = 18; // ~16–20 WPM range: easy for beginners
      minKmh = 14;
      maxKmh = 22;
      break;
    case 'hard':
      baseCruise = 46.5; // ~43–51 WPM range: intense challenge for fast typers
      minKmh = 41;
      maxKmh = 53;
      break;
    case 'normal':
    default:
      baseCruise = 27.5; // ~24–31 WPM range: balanced, clearly beatable with 30+ WPM
      minKmh = 23;
      maxKmh = 32;
      break;
  }

  // Subtle fixed stagger between Rex, Vega, Bolt, and Nova + natural wave
  const packOffsets = [1.8, 0.6, -0.6, -1.8];
  const personalityOffset = packOffsets[botIndex % packOffsets.length] ?? 0;
  const wave = Math.sin(timeSec * 0.65 + botIndex * 1.9) * 1.4;

  let targetKmh = baseCruise + personalityOffset + wave;

  // Mild rubber-band ONLY to gently keep Easy/Normal AI from getting too far ahead if player stalls briefly
  if (difficulty !== 'hard') {
    const leadGap = aiDistance - playerDistance;
    const gentleCap = Math.min(Math.max(trackLength * 0.04, 14), 24);
    if (leadGap > gentleCap) {
      targetKmh *= difficulty === 'easy' ? 0.78 : 0.86;
    }
  }

  return Math.min(Math.max(targetKmh, minKmh), maxKmh);
}
