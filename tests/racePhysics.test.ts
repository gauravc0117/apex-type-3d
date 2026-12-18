import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateAITargetKmh,
  calculatePlayerRaceSpeed,
  calculateRollingLiveWpm,
  evaluateTypingStep,
  MAX_PLAYER_KMH,
  MIN_PLAYER_KMH,
} from '../src/utils/racePhysics.ts';

describe('calculatePlayerRaceSpeed (1:1 WPM = KM/H)', () => {
  it('sets targetKmh equal to live WPM for clean typing on 1x vehicle', () => {
    const res = calculatePlayerRaceSpeed({
      wordLength: 5,
      wordDurationMs: 1500,
      totalCharsTyped: 25,
      raceDurationMs: 7500,
      wordAccuracyPct: 100,
      isCorrect: true,
      boostMultiplier: 1.0,
    });

    assert.equal(Math.round(res.wordWpm), 40);
    assert.equal(Math.round(res.averageWpm), 40);
    assert.equal(Math.round(res.liveWpm), 40);
    assert.equal(Math.round(res.targetKmh), 40);
    assert.equal(res.surgeKmh, 0);
  });

  it('reduces targetKmh proportionally when the typed word has errors', () => {
    const clean = calculatePlayerRaceSpeed({
      wordLength: 5,
      wordDurationMs: 1200,
      totalCharsTyped: 25,
      raceDurationMs: 6000,
      wordAccuracyPct: 100,
      isCorrect: true,
      boostMultiplier: 1.0,
    });

    const sloppy = calculatePlayerRaceSpeed({
      wordLength: 5,
      wordDurationMs: 1200,
      totalCharsTyped: 25,
      raceDurationMs: 6000,
      wordAccuracyPct: 60,
      isCorrect: false,
      boostMultiplier: 1.0,
    });

    assert.ok(sloppy.targetKmh < clean.targetKmh);
    assert.ok(sloppy.targetKmh >= MIN_PLAYER_KMH);
  });

  it('clamps extreme instantaneous bursts to MAX_PLAYER_KMH', () => {
    const res = calculatePlayerRaceSpeed({
      wordLength: 10,
      wordDurationMs: 100,
      totalCharsTyped: 50,
      raceDurationMs: 500,
      wordAccuracyPct: 100,
      isCorrect: true,
      boostMultiplier: 1.3,
    });

    assert.ok(res.targetKmh <= MAX_PLAYER_KMH);
    assert.ok(res.surgeKmh > 0);
  });
});

describe('calculateAITargetKmh (difficulty + player-adaptive + equalized)', () => {
  it('orders AI pace strictly Easy < Normal < Hard for the same player WPM', () => {
    const common = {
      playerWpm: 45,
      playerDistance: 150,
      aiDistance: 150,
      trackLength: 500,
      botIndex: 1,
      timeSec: 10,
    };
    const easy = calculateAITargetKmh({ ...common, difficulty: 'easy' });
    const normal = calculateAITargetKmh({ ...common, difficulty: 'normal' });
    const hard = calculateAITargetKmh({ ...common, difficulty: 'hard' });

    assert.ok(easy < normal, `Expected easy (${easy}) < normal (${normal})`);
    assert.ok(normal < hard, `Expected normal (${normal}) < hard (${hard})`);
  });

  it('maintains fixed difficulty paces that never surge ahead when player speeds up', () => {
    const slowPlayerAI = calculateAITargetKmh({
      difficulty: 'normal',
      playerWpm: 30,
      playerDistance: 100,
      aiDistance: 100,
      trackLength: 500,
      botIndex: 0,
      timeSec: 5,
    });
    const fastPlayerAI = calculateAITargetKmh({
      difficulty: 'normal',
      playerWpm: 95,
      playerDistance: 100,
      aiDistance: 100,
      trackLength: 500,
      botIndex: 0,
      timeSec: 5,
    });

    assert.equal(fastPlayerAI, slowPlayerAI);
    assert.ok(fastPlayerAI <= 32, `Expected Normal AI (${fastPlayerAI}) to stay <= 32 KM/H so faster players beat it`);
  });

  it('keeps Easy AI slower than steady players and gently checks runaway leads', () => {
    const easyAt30 = calculateAITargetKmh({
      difficulty: 'easy',
      playerWpm: 30,
      playerDistance: 200,
      aiDistance: 200,
      trackLength: 500,
      botIndex: 0,
      timeSec: 0,
    });
    assert.ok(easyAt30 <= 22, `Expected easy AI (${easyAt30}) <= 22 KM/H`);

    const aheadBot = calculateAITargetKmh({
      difficulty: 'normal',
      playerWpm: 25,
      playerDistance: 150,
      aiDistance: 230,
      trackLength: 500,
      botIndex: 0,
      timeSec: 0,
    });
    const evenBot = calculateAITargetKmh({
      difficulty: 'normal',
      playerWpm: 25,
      playerDistance: 150,
      aiDistance: 150,
      trackLength: 500,
      botIndex: 0,
      timeSec: 0,
    });
    assert.ok(aheadBot <= evenBot);
  });

  it('keeps all 4 AI bots tightly equalized within a narrow pack spread', () => {
    const speeds = [0, 1, 2, 3].map((botIndex) =>
      calculateAITargetKmh({
        difficulty: 'normal',
        playerWpm: 50,
        playerDistance: 200,
        aiDistance: 200,
        trackLength: 500,
        botIndex,
        timeSec: 12,
      }),
    );
    const spread = Math.max(...speeds) - Math.min(...speeds);
    assert.ok(spread < 10, `Expected tight bot pack spread (<10 KM/H), got ${spread}`);
  });

  it('keeps opening launch calm before word 1 and lets a 32+ WPM player overtake Normal bots', () => {
    const launchSpeed = calculateAITargetKmh({
      difficulty: 'normal',
      playerWpm: 0,
      playerDistance: 0,
      aiDistance: 0,
      trackLength: 500,
      botIndex: 0,
      timeSec: 0,
    });
    assert.ok(launchSpeed <= 16, `Expected calm launch speed (<=16), got ${launchSpeed}`);

    for (let botIndex = 0; botIndex < 4; botIndex++) {
      const normalBotSpeed = calculateAITargetKmh({
        difficulty: 'normal',
        playerWpm: 40,
        playerDistance: 120,
        aiDistance: 120,
        trackLength: 500,
        botIndex,
        timeSec: 4,
      });
      assert.ok(normalBotSpeed <= 32, `Expected Normal bot ${botIndex} (${normalBotSpeed}) <= 32 KM/H`);
    }
  });
});

describe('Real-time live WPM and anti-spam wrong word physics', () => {
  it('computes real rolling WPM smoothly and speeds up as cadence gets faster', () => {
    // 10 valid chars across 3000ms -> ~37 WPM
    const steadyTimestamps = [0, 330, 660, 990, 1320, 1650, 1980, 2310, 2640, 2970];
    const steadyWpm = calculateRollingLiveWpm(steadyTimestamps, 3000);
    assert.ok(steadyWpm >= 30 && steadyWpm <= 45, `Expected steady WPM (~37), got ${steadyWpm}`);

    // Faster burst: 15 chars in 1500ms -> ~100+ WPM
    const fastTimestamps = Array.from({ length: 15 }, (_, i) => 4000 + i * 100);
    const fastWpm = calculateRollingLiveWpm(fastTimestamps, 5400);
    assert.ok(fastWpm > steadyWpm + 30, `Expected faster cadence (${fastWpm}) >> steady (${steadyWpm})`);
  });

  it('speeds up mid-word on right keys and slows down when holding/mashing wrong words', () => {
    // Valid partial word update drives live WPM & car KM/H immediately
    const midWord = evaluateTypingStep({
      inputValue: 'turb',
      prevTypedText: 'tur',
      currentWord: 'turbo',
      nowMs: 2200,
      wordStartTimeMs: 1000,
      raceStartTimeMs: 0,
      totalCharsBefore: 10,
      correctTimestampsMs: [1000, 1250, 1500],
      boostMultiplier: 1.2,
    });
    assert.equal(midWord.completedWord, false);
    assert.ok((midWord.nextLiveWpm || 0) > 25);
    assert.ok((midWord.nextTargetKmh || 0) > 25);

    // Wrong mash ('vvvvv' for 'turbo') gives 0 surge and drops target speed sharply
    const mashedWrong = evaluateTypingStep({
      inputValue: 'vvvvv',
      prevTypedText: 'vvvv',
      currentWord: 'turbo',
      nowMs: 3000,
      wordStartTimeMs: 2600,
      raceStartTimeMs: 0,
      totalCharsBefore: 0,
      correctTimestampsMs: [],
      boostMultiplier: 1.3,
    });
    assert.equal(mashedWrong.completedWord, true);
    assert.equal(mashedWrong.isCorrect, false);
    assert.equal(mashedWrong.speedRes?.surgeKmh, 0);
    assert.ok((mashedWrong.nextTargetKmh || 0) <= 24, `Expected slowed speed on wrong word, got ${mashedWrong.nextTargetKmh}`);
  });
});
