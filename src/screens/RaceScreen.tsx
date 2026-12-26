import React, { useState, useEffect, useRef, useCallback } from 'react';
import type { Racer, Vehicle, PlayerProfile, GameSettings, RaceRecord, WordMatchResult } from '../types/game';
import { RaceCanvas } from '../components/3d/RaceCanvas';
import { RaceHUD, type WordToast } from '../components/ui/RaceHUD';
import { ResultsOverlay } from '../components/ui/ResultsOverlay';
import { getRandomWordList } from '../data/words';
import { VEHICLES } from '../data/vehicles';
import { getAIRacerAvatar } from '../data/avatars';
import { audio } from '../utils/audio';
import { addRaceRecord, checkAndUnlockVehicles, saveProfile } from '../utils/storage';
import { evaluateTypingStep } from '../utils/racePhysics';

interface RaceScreenProps {
  playerVehicle: Vehicle;
  profile: PlayerProfile;
  settings: GameSettings;
  onUpdateProfile: (newProfile: PlayerProfile) => void;
  onExit: () => void;
}

const TRACK_LENGTH = 500;
const INITIAL_AI_NAMES = ['Rex', 'Vega', 'Bolt', 'Nova'];
const INITIAL_AI_LANES = [0, 1, 3, 4]; // Player takes center lane 2 for dramatic chase framing!
const PLAYER_RACE_COLOR = '#FF4D3D'; // Established primary red-orange paint
const AI_RACE_PALETTE = ['#94A3B8', '#525C6E', '#8B1E24', '#222733']; // Silver, dark grey, deep red, charcoal

function pickDistinctAIVehicles(excludeVehicleId: string): Vehicle[] {
  const pool = VEHICLES.filter(
    (v) => v.id !== excludeVehicleId && v.id !== 'mercedes_gls_580',
  );
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, INITIAL_AI_NAMES.length);
}

function buildInitialRacers(profile: PlayerProfile, playerVehicle: Vehicle): Racer[] {
  const aiCars = pickDistinctAIVehicles(playerVehicle.id);

  return [
    {
      id: 'player',
      name: profile.name,
      avatar: profile.avatar,
      isPlayer: true,
      lane: 2,
      vehicleId: playerVehicle.id,
      color: PLAYER_RACE_COLOR,
      distance: 0,
      speed: 0,
      targetSpeed: 0,
      wpm: 0,
      position: 3,
      finished: false,
      finishTime: null,
    },
    ...INITIAL_AI_NAMES.map((name, idx) => {
      const aiCar = aiCars[idx] || VEHICLES[idx % VEHICLES.length];
      return {
        id: `ai_${idx + 1}`,
        name,
        avatar: getAIRacerAvatar(name),
        isPlayer: false,
        lane: INITIAL_AI_LANES[idx],
        vehicleId: aiCar.id,
        color: AI_RACE_PALETTE[idx % AI_RACE_PALETTE.length],
        distance: 0,
        speed: 0,
        targetSpeed: 0,
        wpm: 0,
        position: idx + 1 >= 3 ? idx + 2 : idx + 1,
        finished: false,
        finishTime: null,
      };
    }),
  ];
}

export const RaceScreen: React.FC<RaceScreenProps> = ({
  playerVehicle,
  profile,
  settings,
  onUpdateProfile,
  onExit,
}) => {
  const [raceId, setRaceId] = useState(1);
  const [wordList, setWordList] = useState<string[]>(() =>
    getRandomWordList(120, settings.grammarCategory),
  );
  const [wordIndex, setWordIndex] = useState(0);
  const currentWord = wordList[wordIndex % wordList.length] || 'turbo';
  const [typedText, setTypedText] = useState('');

  const wordStartTimeRef = useRef<number>(0);
  const raceStartTimeRef = useRef<number>(0);
  const totalLettersTypedRef = useRef<number>(0);
  const correctKeyTimestampsRef = useRef<number[]>([]);
  const raceAvgWpmRef = useRef<number>(0);

  const [countdown, setCountdown] = useState<number | null>(3);
  const [isRaceActive, setIsRaceActive] = useState(false);
  const [isRaceOver, setIsRaceOver] = useState(false);
  const [newlyUnlocked, setNewlyUnlocked] = useState<string[]>([]);
  const [wordResults, setWordResults] = useState<WordMatchResult[]>([]);
  const wordResultsRef = useRef<WordMatchResult[]>([]);

  const [lastKeyTime, setLastKeyTime] = useState<number>(0);
  const [boostPulse, setBoostPulse] = useState<{ id: number; surgeKmh: number } | null>(null);
  const [wordToast, setWordToast] = useState<WordToast | null>(null);
  const [racers, setRacers] = useState<Racer[]>(() => buildInitialRacers(profile, playerVehicle));

  // Audio start/stop on mount with selected car's unique acoustic engine profile
  useEffect(() => {
    audio.startMusic('race');
    audio.startEngine(playerVehicle.bodyStyle);

    return () => {
      audio.stopEngine();
      audio.stopMusic();
    };
  }, [playerVehicle.bodyStyle]);

  // Countdown Loop
  useEffect(() => {
    if (countdown === null) return;

    if (countdown > 0) {
      audio.playCountdownBeep(false);
      const timer = setTimeout(() => {
        setCountdown(countdown - 1);
      }, 1000);
      return () => clearTimeout(timer);
    } else if (countdown === 0) {
      audio.playCountdownBeep(true);
      const timer = setTimeout(() => {
        setCountdown(null);
        setIsRaceActive(true);
        raceStartTimeRef.current = performance.now();
        wordStartTimeRef.current = performance.now();
        setLastKeyTime(performance.now());
        // Smooth opening launch creep right alongside the AI grid
        setRacers((prev) =>
          prev.map((r) =>
            r.isPlayer ? { ...r, targetSpeed: 14, speed: 0 } : r,
          ),
        );
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [countdown, playerVehicle]);

  // Handle typing input with real-time valid-keystroke WPM & wrong-word slowdown
  const handleType = (value: string) => {
    if (!isRaceActive || isRaceOver) return;

    const now = performance.now();
    setLastKeyTime(now);

    const step = evaluateTypingStep({
      inputValue: value,
      prevTypedText: typedText,
      currentWord,
      nowMs: now,
      wordStartTimeMs: wordStartTimeRef.current,
      raceStartTimeMs: raceStartTimeRef.current,
      totalCharsBefore: totalLettersTypedRef.current,
      correctTimestampsMs: correctKeyTimestampsRef.current,
      boostMultiplier: playerVehicle.boostMultiplier,
    });

    correctKeyTimestampsRef.current = step.nextTimestamps;
    setTypedText(step.trimmedText);

    if (!step.completedWord) {
      if (step.nextTargetKmh !== undefined && step.nextLiveWpm !== undefined) {
        const nextSpd = step.nextTargetKmh;
        const nextWpm = step.nextLiveWpm;
        setRacers((prev) =>
          prev.map((r) => (r.isPlayer ? { ...r, targetSpeed: nextSpd, wpm: nextWpm } : r)),
        );
      }
      return;
    }

    if (step.isCorrect) {
      audio.playWordComplete(playerVehicle.bodyStyle);
    } else {
      audio.playKeypress(false);
    }

    totalLettersTypedRef.current += step.addedCorrectChars;
    const speedRes = step.speedRes!;
    raceAvgWpmRef.current = speedRes.averageWpm;

    const resultItem: WordMatchResult = {
      word: currentWord,
      typed: step.trimmedText,
      wpm: Math.round(speedRes.wordWpm),
      accuracy: Math.round(step.wordAccuracy),
      isCorrect: step.isCorrect,
    };
    const nextResults = [...wordResultsRef.current, resultItem];
    wordResultsRef.current = nextResults;
    setWordResults(nextResults);
    setWordToast({ id: now, wpm: Math.round(speedRes.wordWpm), isCorrect: step.isCorrect });

    if (speedRes.surgeKmh > 0) {
      setBoostPulse({ id: now, surgeKmh: speedRes.surgeKmh });
    }

    const nextTargetKmh = step.nextTargetKmh ?? speedRes.targetKmh;
    const nextLiveWpm = step.nextLiveWpm ?? speedRes.liveWpm;
    setRacers((prev) =>
      prev.map((r) =>
        r.isPlayer ? { ...r, targetSpeed: nextTargetKmh, wpm: nextLiveWpm } : r,
      ),
    );

    setTypedText('');
    setWordIndex((prev) => prev + 1);
    wordStartTimeRef.current = performance.now();
  };

  // Handle Race Finish
  const handleRaceFinish = useCallback(
    (finalRacers: Racer[]) => {
      setIsRaceActive(false);
      setIsRaceOver(true);
      audio.stopEngine();

      const player = finalRacers.find((r) => r.isPlayer);
      const playerPosition = player?.position || 5;
      const finalWPM = Math.round(raceAvgWpmRef.current || player?.wpm || 0);
      const raceDurationSeconds = (performance.now() - raceStartTimeRef.current) / 1000;
      const latestWordResults = wordResultsRef.current;

      const updatedProfile: PlayerProfile = {
        ...profile,
        racesPlayed: profile.racesPlayed + 1,
        racesWon: playerPosition === 1 ? profile.racesWon + 1 : profile.racesWon,
        bestWPM: Math.max(profile.bestWPM, finalWPM),
        totalWPM: profile.totalWPM + finalWPM,
        wpmCount: profile.wpmCount + 1,
      };

      const { newUnlocked, updatedProfile: finalSavedProfile } = checkAndUnlockVehicles(updatedProfile);
      setNewlyUnlocked(newUnlocked);
      saveProfile(finalSavedProfile);
      onUpdateProfile(finalSavedProfile);

      const record: RaceRecord = {
        id: `${Date.now()}`,
        date: new Date().toLocaleDateString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
        position: playerPosition,
        wpm: finalWPM,
        accuracy:
          latestWordResults.length > 0
            ? Math.round(
                latestWordResults.reduce((sum, r) => sum + r.accuracy, 0) / latestWordResults.length,
              )
            : 100,
        timeSeconds: Math.round(raceDurationSeconds),
        vehicleName: playerVehicle.name,
      };
      addRaceRecord(record);
    },
    [profile, playerVehicle, onUpdateProfile],
  );

  const handlePlayAgain = () => {
    totalLettersTypedRef.current = 0;
    correctKeyTimestampsRef.current = [];
    raceAvgWpmRef.current = 0;
    wordResultsRef.current = [];
    setWordResults([]);
    setWordToast(null);
    setBoostPulse(null);
    setLastKeyTime(0);
    setNewlyUnlocked([]);
    setTypedText('');
    setWordList(getRandomWordList(120, settings.grammarCategory));
    setWordIndex(0);
    setIsRaceOver(false);
    setIsRaceActive(false);
    setCountdown(3);
    setRacers(buildInitialRacers(profile, playerVehicle));
    setRaceId((id) => id + 1);
    audio.startMusic('race');
    audio.startEngine(playerVehicle.bodyStyle);
  };

  const handleQuit = useCallback(() => {
    audio.stopEngine();
    audio.stopMusic();
    onExit();
  }, [onExit]);

  const playerRacer = racers.find((r) => r.isPlayer) || racers[0];
  const liveAccuracy =
    wordResults.length > 0
      ? Math.round(wordResults.reduce((sum, w) => sum + w.accuracy, 0) / wordResults.length)
      : 100;

  return (
    <div className="relative w-screen h-screen bg-[#060810] overflow-hidden">
      <RaceCanvas
        raceId={raceId}
        playerVehicle={playerVehicle}
        racers={racers}
        trackLength={TRACK_LENGTH}
        difficulty={settings.difficulty}
        graphicsQuality={settings.graphicsQuality}
        themeMode={settings.themeMode}
        isRaceActive={isRaceActive}
        lastKeyTime={lastKeyTime}
        boostPulse={boostPulse}
        onUpdateRacers={setRacers}
        onRaceFinish={handleRaceFinish}
      />

      <RaceHUD
        currentWord={currentWord}
        typedText={typedText}
        onType={handleType}
        racer={playerRacer}
        allRacers={racers}
        playerVehicle={playerVehicle}
        trackLength={TRACK_LENGTH}
        accuracy={liveAccuracy}
        wordToast={wordToast}
        countdown={countdown}
        isRaceActive={isRaceActive}
        themeMode={settings.themeMode}
        onExit={handleQuit}
      />

      {isRaceOver && (
        <ResultsOverlay
          racers={racers}
          playerAvatar={profile.avatar}
          playerVehicle={playerVehicle}
          newlyUnlocked={newlyUnlocked}
          wordResults={wordResults}
          trackLength={TRACK_LENGTH}
          themeMode={settings.themeMode}
          onPlayAgain={handlePlayAgain}
          onGoHome={handleQuit}
        />
      )}
    </div>
  );
};
