import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Copy,
  Crown,
  Flag,
  Home,
  KeyRound,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Sun,
  Trophy,
  Users,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import type {
  GameSettings,
  PlayerProfile,
  RaceRecord,
  Racer,
  ThemeMode,
  Vehicle,
  WordMatchResult,
} from '../types/game';
import type { RoomState } from '../types/multiplayer';
import { VEHICLES } from '../data/vehicles';
import { GRAMMAR_PACKS, getGrammarPackById, getRandomWordList } from '../data/words';
import { RaceCanvas } from '../components/3d/RaceCanvas';
import { RaceHUD, type WordToast } from '../components/ui/RaceHUD';
import { AvatarBadge } from '../components/ui/AvatarBadge';
import { BrandLogo } from '../components/ui/BrandLogo';
import { getCarThumbnailsMap } from '../components/3d/carThumbnails';
import { audio } from '../utils/audio';
import { evaluateTypingStep } from '../utils/racePhysics';
import { addRaceRecord, checkAndUnlockVehicles, saveProfile } from '../utils/storage';
import {
  useMultiplayerRoom,
  type MultiplayerFinishedPayload,
  type RaceTickPayload,
} from '../utils/multiplayerClient';

interface CustomRaceScreenProps {
  profile: PlayerProfile;
  selectedVehicle: Vehicle;
  settings: GameSettings;
  onSelectVehicle: (id: string) => void;
  onUpdateProfile: (profile: PlayerProfile) => void;
  onBack: () => void;
}

const DURATION_PRESETS = [
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '2m', seconds: 120 },
  { label: '3m', seconds: 180 },
  { label: '4m', seconds: 240 },
];

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function buildInitialMultiplayerRacers(
  room: RoomState,
  clientId: string | null,
  fallbackVehicle: Vehicle,
): Racer[] {
  const humanRacers: Racer[] = room.players.map((p) => {
    const vehicle = VEHICLES.find((v) => v.id === p.vehicleId) || fallbackVehicle;
    const isLocal = p.id === clientId;
    return {
      id: p.id,
      name: p.name,
      isPlayer: isLocal,
      lane: p.lane,
      vehicleId: vehicle.id,
      color: vehicle.primaryColor,
      distance: 0,
      speed: 0,
      targetSpeed: 0,
      wpm: 0,
      position: p.lane + 1,
      finished: false,
      finishTime: null,
    };
  });

  const AI_MUTED_COLORS = ['#94A3B8', '#525C6E', '#8B1E24', '#222733'];
  const aiRacers: Racer[] = (room.aiBots || []).map((b, idx) => {
    const vehicle = VEHICLES.find((v) => v.id === b.vehicleId) || VEHICLES[idx % VEHICLES.length];
    return {
      id: b.id,
      name: b.name,
      isPlayer: false,
      lane: b.lane,
      vehicleId: vehicle.id,
      color: AI_MUTED_COLORS[idx % AI_MUTED_COLORS.length],
      distance: 0,
      speed: 0,
      targetSpeed: 0,
      wpm: 0,
      position: humanRacers.length + idx + 1,
      finished: false,
      finishTime: null,
    };
  });

  return [...humanRacers, ...aiRacers];
}

interface MultiplayerRaceViewProps {
  raceSeq: number;
  room: RoomState;
  clientId: string | null;
  profile: PlayerProfile;
  selectedVehicle: Vehicle;
  graphicsQuality: GameSettings['graphicsQuality'];
  raceWords: string[];
  raceTick: RaceTickPayload | null;
  finishedResult: MultiplayerFinishedPayload | null;
  onSendProgress: (progress: {
    distance: number;
    speed: number;
    wpm: number;
    accuracy: number;
    correctWords?: number;
    wrongWords?: number;
  }) => void;
  onUpdateProfile: (profile: PlayerProfile) => void;
  onRematch: () => void;
  onExit: () => void;
}

const MultiplayerRaceView: React.FC<MultiplayerRaceViewProps> = ({
  raceSeq,
  room,
  clientId,
  profile,
  selectedVehicle,
  graphicsQuality,
  raceWords,
  raceTick,
  finishedResult,
  onSendProgress,
  onUpdateProfile,
  onRematch,
  onExit,
}) => {
  const fallbackWords = useMemo(
    () => getRandomWordList(180, room.grammarCategory),
    [room.grammarCategory],
  );
  const wordList = raceWords.length > 0 ? raceWords : fallbackWords;
  const localRoomPlayer = room.players.find((p) => p.id === clientId);
  const localVehicle =
    VEHICLES.find((v) => v.id === localRoomPlayer?.vehicleId) || selectedVehicle;

  const [initialRacers] = useState<Racer[]>(() =>
    buildInitialMultiplayerRacers(room, clientId, localVehicle),
  );
  const [liveHudRacers, setLiveHudRacers] = useState<Racer[]>(initialRacers);
  const [localTargetSpeed, setLocalTargetSpeed] = useState(0);
  const [localWpm, setLocalWpm] = useState(0);
  const [localAccuracy, setLocalAccuracy] = useState(100);
  const [lastKeyTime, setLastKeyTime] = useState(0);
  const [boostPulse, setBoostPulse] = useState<{ id: number; surgeKmh: number } | null>(null);
  const [wordToast, setWordToast] = useState<WordToast | null>(null);
  const [wordIndex, setWordIndex] = useState(0);
  const [typedText, setTypedText] = useState('');
  const [countdownDisplay, setCountdownDisplay] = useState<number>(3);

  const wordStartTimeRef = useRef<number>(0);
  const raceStartTimeRef = useRef<number>(0);
  const totalLettersTypedRef = useRef<number>(0);
  const correctKeyTimestampsRef = useRef<number[]>([]);
  const correctWordsCountRef = useRef<number>(0);
  const wrongWordsCountRef = useRef<number>(0);
  const raceAvgWpmRef = useRef<number>(0);
  const localAccuracyRef = useRef<number>(100);
  const wordResultsRef = useRef<WordMatchResult[]>([]);
  const savedFinishRef = useRef<boolean>(false);

  const currentWord = wordList[wordIndex % wordList.length] || 'turbo';
  const isRaceActive = room.status === 'racing' && !finishedResult;
  const isDay = room.themeMode === 'day';

  // Engine & music lifecycle scoped per race session
  useEffect(() => {
    audio.startMusic('race');
    audio.startEngine(localVehicle.bodyStyle);
    return () => {
      audio.stopEngine();
      audio.stopMusic();
    };
  }, [localVehicle.bodyStyle]);

  // Synchronized 3 -> 2 -> 1 -> GO! countdown audio & display timer
  useEffect(() => {
    if (room.status !== 'countdown') return;
    audio.playCountdownBeep(false);
    const t2 = setTimeout(() => {
      setCountdownDisplay(2);
      audio.playCountdownBeep(false);
    }, 1000);
    const t1 = setTimeout(() => {
      setCountdownDisplay(1);
      audio.playCountdownBeep(false);
    }, 2000);
    const t0 = setTimeout(() => {
      setCountdownDisplay(0);
      audio.playCountdownBeep(true);
    }, 3000);

    return () => {
      clearTimeout(t2);
      clearTimeout(t1);
      clearTimeout(t0);
    };
  }, [room.status]);

  // Mark local typing clock when server transitions room to active racing
  useEffect(() => {
    if (room.status === 'racing') {
      const now = performance.now();
      raceStartTimeRef.current = now;
      wordStartTimeRef.current = now;
      const launchTimer = setTimeout(() => {
        setLastKeyTime(now);
        setLocalTargetSpeed((prev) => (prev > 0 ? prev : 14));
      }, 0);
      return () => clearTimeout(launchTimer);
    }
  }, [room.status]);

  // Stop engine, celebrate, & persist stats once when race:finished arrives
  useEffect(() => {
    if (!finishedResult || savedFinishRef.current) return;
    savedFinishRef.current = true;
    audio.stopEngine();

    const myStanding =
      finishedResult.standings.find((s) => s.id === clientId) ||
      finishedResult.standings[0];
    const myRank = myStanding?.position || 2;
    const finalWPM = Math.round(raceAvgWpmRef.current || myStanding?.wpm || 0);

    if (myRank === 1) {
      audio.playVictoryFanfare();
      confetti({
        particleCount: 85,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#FF4D3D', '#38BDF8', '#F5B942', '#10B981'],
      });
    } else {
      audio.playFinishSound();
    }

    const updatedProfile: PlayerProfile = {
      ...profile,
      racesPlayed: profile.racesPlayed + 1,
      racesWon: myRank === 1 ? profile.racesWon + 1 : profile.racesWon,
      bestWPM: Math.max(profile.bestWPM, finalWPM),
      totalWPM: profile.totalWPM + finalWPM,
      wpmCount: profile.wpmCount + 1,
    };

    const { updatedProfile: finalSavedProfile } = checkAndUnlockVehicles(updatedProfile);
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
      position: myRank,
      wpm: finalWPM,
      accuracy: localAccuracyRef.current,
      vehicleName: `${localVehicle.name} (1v1)`,
      timeSeconds: Number(((myStanding?.finishTime ?? room.durationSeconds * 1000) / 1000).toFixed(1)),
    };
    addRaceRecord(record);
  }, [
    finishedResult,
    clientId,
    profile,
    onUpdateProfile,
    localVehicle.name,
    room.durationSeconds,
  ]);

  const syncedRacers = useMemo(() => {
    return initialRacers.map((r) => {
      if (r.isPlayer) {
        return {
          ...r,
          targetSpeed: localTargetSpeed,
          wpm: localWpm,
        };
      }
      const pTick = raceTick?.players.find((p) => p.id === r.id);
      const bTick = raceTick?.aiBots.find((b) => b.id === r.id);
      const tick = pTick || bTick;
      if (!tick) return r;
      return {
        ...r,
        distance: tick.distance,
        speed: tick.speed,
        wpm: tick.wpm,
        finished: tick.finished,
        finishTime: tick.finishTime,
      };
    });
  }, [initialRacers, raceTick, localTargetSpeed, localWpm]);

  const sendProgressWithWords = useCallback(
    (progress: { distance: number; speed: number; wpm: number; accuracy: number }) => {
      onSendProgress({
        ...progress,
        correctWords: correctWordsCountRef.current,
        wrongWords: wrongWordsCountRef.current,
      });
    },
    [onSendProgress],
  );

  const handleLocalProgress = useCallback(
    (stats: { distance: number; speed: number; wpm: number }) => {
      sendProgressWithWords({
        distance: stats.distance,
        speed: stats.speed,
        wpm: stats.wpm,
        accuracy: localAccuracyRef.current,
      });
    },
    [sendProgressWithWords],
  );

  const handleNoopFinish = useCallback(() => {
    // Server authorizes finish in multiplayer mode via race:finished
  }, []);

  const handleType = (value: string) => {
    if (!isRaceActive) return;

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
      boostMultiplier: localVehicle.boostMultiplier,
    });

    correctKeyTimestampsRef.current = step.nextTimestamps;
    setTypedText(step.trimmedText);

    if (!step.completedWord) {
      if (step.nextTargetKmh !== undefined && step.nextLiveWpm !== undefined) {
        setLocalTargetSpeed(step.nextTargetKmh);
        setLocalWpm(step.nextLiveWpm);
      }
      return;
    }

    if (step.isCorrect) {
      correctWordsCountRef.current += 1;
      audio.playWordComplete(localVehicle.bodyStyle);
    } else {
      wrongWordsCountRef.current += 1;
      audio.playKeypress(false);
    }

    totalLettersTypedRef.current += step.addedCorrectChars;
    const speedRes = step.speedRes!;
    raceAvgWpmRef.current = speedRes.averageWpm;

    const nextResults: WordMatchResult[] = [
      ...wordResultsRef.current,
      {
        word: currentWord,
        typed: step.trimmedText,
        wpm: Math.round(speedRes.wordWpm),
        accuracy: Math.round(step.wordAccuracy),
        isCorrect: step.isCorrect,
      },
    ];
    wordResultsRef.current = nextResults;

    const avgAcc = Math.round(
      nextResults.reduce((sum, item) => sum + item.accuracy, 0) / nextResults.length,
    );
    localAccuracyRef.current = avgAcc;
    setLocalAccuracy(avgAcc);
    const nextTargetKmh = step.nextTargetKmh ?? speedRes.targetKmh;
    const nextLiveWpm = step.nextLiveWpm ?? speedRes.liveWpm;
    setLocalTargetSpeed(nextTargetKmh);
    setLocalWpm(nextLiveWpm);
    setWordToast({ id: now, wpm: Math.round(speedRes.wordWpm), isCorrect: step.isCorrect });

    if (speedRes.surgeKmh > 0) {
      setBoostPulse({ id: now, surgeKmh: speedRes.surgeKmh });
    }

    const latestMe = liveHudRacers.find((r) => r.isPlayer);
    if (latestMe) {
      sendProgressWithWords({
        distance: latestMe.distance,
        speed: latestMe.speed,
        wpm: nextLiveWpm,
        accuracy: avgAcc,
      });
    }

    setTypedText('');
    setWordIndex((prev) => prev + 1);
    wordStartTimeRef.current = performance.now();
  };

  const playerHudRacer = liveHudRacers.find((r) => r.isPlayer) || liveHudRacers[0];
  const remainingMs = finishedResult
    ? 0
    : raceTick?.timeRemainingMs ?? room.durationSeconds * 1000;
  const myStanding = finishedResult?.standings.find((s) => s.id === clientId);
  const myRank = myStanding?.position || 1;
  const isWinner = myRank === 1;

  return (
    <div className="relative w-screen h-screen bg-[#060810] overflow-hidden">
      <RaceCanvas
        raceId={raceSeq}
        playerVehicle={localVehicle}
        racers={syncedRacers}
        trackLength={room.trackLength}
        difficulty="normal"
        graphicsQuality={graphicsQuality}
        themeMode={room.themeMode}
        isRaceActive={isRaceActive}
        lastKeyTime={lastKeyTime}
        boostPulse={boostPulse}
        multiplayerSynced
        onLocalProgress={handleLocalProgress}
        onUpdateRacers={setLiveHudRacers}
        onRaceFinish={handleNoopFinish}
      />

      <RaceHUD
        currentWord={currentWord}
        typedText={typedText}
        onType={handleType}
        racer={playerHudRacer}
        allRacers={liveHudRacers}
        playerVehicle={localVehicle}
        trackLength={room.trackLength}
        accuracy={localAccuracy}
        wordToast={wordToast}
        countdown={room.status === 'countdown' ? countdownDisplay : null}
        isRaceActive={isRaceActive}
        timeRemainingMs={remainingMs}
        totalRacersCount={liveHudRacers.length}
        themeMode={room.themeMode}
        onExit={onExit}
      />

      {/* Multiplayer Standings Overlay */}
      {finishedResult && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-md overflow-y-auto ${
            isDay ? 'bg-slate-900/55' : 'bg-[#03050B]/88'
          }`}
        >
          <div
            className={`w-full max-w-2xl rounded-3xl p-6 md:p-8 shadow-2xl border my-auto ${
              isDay
                ? 'bg-white/95 border-slate-200 text-slate-900'
                : 'bg-[#0B0F1A]/95 border-white/15 text-white'
            }`}
          >
            <div className="text-center mb-6">
              <div
                className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-full border mb-3 ${
                  isWinner
                    ? isDay
                      ? 'bg-amber-50 border-amber-300 text-amber-700'
                      : 'bg-[#F5B942]/15 border-[#F5B942]/40 text-[#F5B942]'
                    : isDay
                    ? 'bg-sky-50 border-sky-200 text-sky-700'
                    : 'bg-[#38BDF8]/10 border-[#38BDF8]/30 text-[#38BDF8]'
                }`}
              >
                {isWinner ? <Trophy className="w-4 h-4" /> : <Flag className="w-4 h-4" />}
                <span className="text-xs font-mono uppercase tracking-widest font-bold">
                  {isWinner ? 'Custom Race Victory' : `Finished #${myRank}`} •{' '}
                  {finishedResult.reason === 'timeout'
                    ? 'Time Limit Reached'
                    : 'Finish Line Crossed'}
                </span>
              </div>

              <h2
                className={`text-4xl font-black italic tracking-tight ${
                  isDay ? 'text-slate-900' : 'text-white'
                }`}
              >
                {isWinner ? 'YOU WON THE DUEL!' : `RANK #${myRank} IN ROOM ${room.code}`}
              </h2>
            </div>

            <div className="space-y-2 mb-7">
              {finishedResult.standings.map((entry) => {
                const car = VEHICLES.find((v) => v.id === entry.vehicleId) || localVehicle;
                const isMe = entry.id === clientId;
                const pct = Math.min(100, Math.round((entry.distance / room.trackLength) * 100));
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center justify-between px-4 py-3 rounded-xl border ${
                      isMe
                        ? isDay
                          ? 'bg-red-50 border-[#FF4D3D]/60 shadow-sm'
                          : 'bg-[#FF4D3D]/15 border-[#FF4D3D]/50'
                        : isDay
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-[#121826]/70 border-white/10'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={`font-mono font-black w-7 text-sm ${
                          entry.position === 1
                            ? isDay
                              ? 'text-amber-600'
                              : 'text-[#F5B942]'
                            : isDay
                            ? 'text-slate-700'
                            : 'text-[#94A3B8]'
                        }`}
                      >
                        #{entry.position}
                      </span>
                      <AvatarBadge
                        avatar={entry.avatar}
                        alt={entry.name}
                        className="w-8 h-8 rounded-xl border border-white/25"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-sm font-black">
                            {entry.name} {isMe && '(YOU)'}
                          </span>
                          {entry.isHost && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-amber-500/20 text-amber-400">
                              HOST
                            </span>
                          )}
                          {entry.isAI && (
                            <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-sky-500/20 text-sky-400">
                              AI
                            </span>
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-mono ${
                            isDay ? 'text-slate-500' : 'text-[#94A3B8]'
                          }`}
                        >
                          {car.name}
                        </span>
                      </div>
                    </div>

                    <div className="text-right font-mono">
                      <div className="flex items-center justify-end gap-2">
                        {!entry.isAI && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/30 text-emerald-400">
                            ✓ {entry.correctWords || 0} Right
                            {(entry.wrongWords || 0) > 0 && (
                              <span className="text-[#FF4D3D] ml-1.5">• ✕ {entry.wrongWords}</span>
                            )}
                          </span>
                        )}
                        <span className="text-sm font-black text-[#FF4D3D]">
                          {Math.round(entry.wpm)} WPM
                        </span>
                      </div>
                      <div
                        className={`text-[10px] mt-0.5 ${
                          isDay ? 'text-slate-500' : 'text-[#94A3B8]'
                        }`}
                      >
                        {!entry.isAI && `${entry.accuracy}% ACC • `}
                        {entry.finished
                          ? `Finished (${((entry.finishTime ?? 0) / 1000).toFixed(1)}s)`
                          : `${pct}% Track`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                onClick={() => {
                  audio.playClick();
                  onRematch();
                }}
                className="flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#FF4D3D] hover:bg-[#ff6254] text-white font-black tracking-wide shadow-[0_6px_20px_rgba(255,77,61,0.35)] transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                REMATCH IN ROOM
              </button>
              <button
                onClick={() => {
                  audio.playClick();
                  onExit();
                }}
                className={`flex items-center justify-center gap-2 py-3.5 rounded-xl border font-semibold transition cursor-pointer ${
                  isDay
                    ? 'bg-slate-100 hover:bg-slate-200 border-slate-300 text-slate-900'
                    : 'bg-[#121826] hover:bg-[#192136] border-white/10 text-white'
                }`}
              >
                <Home className="w-4 h-4" />
                BACK TO HOME
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export const CustomRaceScreen: React.FC<CustomRaceScreenProps> = ({
  profile,
  selectedVehicle,
  settings,
  onSelectVehicle,
  onUpdateProfile,
  onBack,
}) => {
  const isDay = settings.themeMode === 'day';
  const thumbnails = useMemo(() => getCarThumbnailsMap(VEHICLES), []);
  const [joinCode, setJoinCode] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const {
    connected,
    clientId,
    room,
    error,
    notice,
    raceWords,
    raceSeq,
    raceTick,
    finishedResult,
    connect,
    createRoom,
    joinRoom,
    updateSettings,
    updatePlayer,
    startRace,
    sendProgress,
    rematch,
    leaveRoom,
    clearError,
  } = useMultiplayerRoom();

  useEffect(() => {
    connect();
  }, [connect]);

  const handleLeaveToHome = useCallback(() => {
    audio.stopEngine();
    audio.stopMusic();
    leaveRoom();
    onBack();
  }, [leaveRoom, onBack]);

  // If currently in countdown, racing, or finished, render the 3D Multiplayer Race view
  if (room && room.status !== 'waiting') {
    return (
      <MultiplayerRaceView
        key={raceSeq}
        raceSeq={raceSeq}
        room={room}
        clientId={clientId}
        profile={profile}
        selectedVehicle={selectedVehicle}
        graphicsQuality={settings.graphicsQuality}
        raceWords={raceWords}
        raceTick={raceTick}
        finishedResult={finishedResult}
        onSendProgress={sendProgress}
        onUpdateProfile={onUpdateProfile}
        onRematch={rematch}
        onExit={handleLeaveToHome}
      />
    );
  }

  const handleCreateRoom = () => {
    audio.playClick();
    createRoom(
      {
        name: profile.name,
        avatar: profile.avatar,
        vehicleId: selectedVehicle.id,
      },
      {
        durationSeconds: 120,
        includeAI: false,
        themeMode: settings.themeMode,
        grammarCategory: settings.grammarCategory,
      },
    );
  };

  const handleJoinRoom = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (joinCode.length !== 4) return;
    audio.playClick();
    joinRoom(joinCode, {
      name: profile.name,
      avatar: profile.avatar,
      vehicleId: selectedVehicle.id,
    });
  };

  const handleCopyCode = () => {
    if (!room) return;
    audio.playClick();
    navigator.clipboard?.writeText(room.code).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleSwitchCarInLobby = (car: Vehicle) => {
    audio.playCarRev(car.bodyStyle);
    onSelectVehicle(car.id);
    updatePlayer({ vehicleId: car.id });
  };

  const isHost = Boolean(room && clientId && room.hostId === clientId);
  const hostPlayer = room?.players[0];
  const guestPlayer = room?.players[1];
  const lobbyCanStart = Boolean(room && room.players.length === 2);
  const preCreateGrammar = getGrammarPackById(settings.grammarCategory);
  const roomGrammar = getGrammarPackById(room?.grammarCategory);

  return (
    <div
      className={`min-h-screen w-screen overflow-y-auto px-5 md:px-10 py-6 transition-colors duration-300 ${
        isDay
          ? 'bg-gradient-to-br from-[#F0F7FF] via-[#E2EFFC] to-[#F8FAFC] text-slate-900'
          : 'bg-gradient-to-br from-[#03050C] via-[#090F20] to-[#040711] text-white'
      }`}
    >
      <div className="max-w-5xl mx-auto">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 mb-7">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                audio.playClick();
                if (room) {
                  leaveRoom();
                } else {
                  onBack();
                }
              }}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-mono font-bold tracking-wider uppercase transition cursor-pointer ${
                isDay
                  ? 'bg-white/90 hover:bg-white border-slate-200 text-slate-800 shadow-sm'
                  : 'bg-[#080C18]/85 hover:bg-[#11182C] border-white/15 text-white'
              }`}
            >
              <ArrowLeft className="w-4 h-4" />
              {room ? 'Leave Room' : 'Back to Home'}
            </button>
            <BrandLogo
              size="sm"
              showWordmark
              isDay={isDay}
              onClick={room ? undefined : onBack}
            />
          </div>

          <div className="flex items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-mono font-bold uppercase tracking-wider border ${
                connected
                  ? isDay
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                  : isDay
                  ? 'bg-amber-50 border-amber-200 text-amber-700'
                  : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
              }`}
            >
              {connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {connected ? 'Live Server Ready' : 'Connecting...'}
            </span>
          </div>
        </header>

        {/* Global Error / Notice */}
        {(error || notice) && (
          <div
            className={`mb-5 px-4 py-3 rounded-xl border flex items-center justify-between gap-3 text-xs font-mono font-semibold ${
              error
                ? isDay
                  ? 'bg-red-50 border-red-300 text-red-700'
                  : 'bg-red-500/15 border-red-400/40 text-red-200'
                : isDay
                ? 'bg-sky-50 border-sky-200 text-sky-700'
                : 'bg-sky-500/15 border-sky-400/40 text-sky-200'
            }`}
          >
            <span>{error || notice}</span>
            {error && (
              <button
                onClick={clearError}
                className="underline text-[10px] uppercase tracking-wider cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        {/* STAGE 1: CREATE OR JOIN */}
        {!room && (
          <div>
            <div className="text-center mb-8">
              <div
                className={`inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[11px] font-mono font-bold uppercase tracking-widest border mb-3 ${
                  isDay
                    ? 'bg-white/90 border-slate-200 text-sky-700 shadow-sm'
                    : 'bg-[#0B1222] border-sky-400/30 text-sky-300'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                CUSTOM RACE • MULTIPLAYER ARENA
              </div>
              <h1 className="text-4xl md:text-5xl font-black italic tracking-tight">
                CHALLENGE A <span className="text-[#FF4D3D]">FRIEND</span>
              </h1>
              <p
                className={`mt-2 text-sm max-w-xl mx-auto ${
                  isDay ? 'text-slate-600' : 'text-slate-300'
                }`}
              >
                Create a 4-digit room or enter your rival&apos;s code. Race head-to-head for up to
                4 minutes — fastest typer takes the checkered flag.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Create Room Card */}
              <div
                className={`rounded-3xl p-7 border flex flex-col justify-between transition ${
                  isDay
                    ? 'bg-white/95 border-slate-200 shadow-[0_20px_50px_rgba(15,23,42,0.08)]'
                    : 'bg-[#0A101E]/90 border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.45)]'
                }`}
              >
                <div>
                  <div className="w-12 h-12 rounded-2xl bg-[#FF4D3D]/15 border border-[#FF4D3D]/40 text-[#FF4D3D] flex items-center justify-center mb-4">
                    <Plus className="w-6 h-6" />
                  </div>
                  <h2 className="text-2xl font-black tracking-tight mb-2">Create Room</h2>
                  <p
                    className={`text-sm leading-relaxed mb-6 ${
                      isDay ? 'text-slate-600' : 'text-slate-400'
                    }`}
                  >
                    Generate a private 4-digit room code. As Host, you choose race duration (up to 4
                    minutes), optional AI bots, and press Start when Player 2 joins.
                  </p>
                </div>

                <div>
                  <div
                    className={`mb-2.5 px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-xs font-mono ${
                      isDay
                        ? 'bg-slate-50 border-slate-200 text-slate-700'
                        : 'bg-[#0E1629] border-white/10 text-slate-300'
                    }`}
                  >
                    <span>Your Car</span>
                    <span className="font-bold text-[#FF4D3D]">{selectedVehicle.name}</span>
                  </div>

                  <div
                    className={`mb-4 px-3.5 py-2.5 rounded-xl border flex items-center justify-between text-xs font-mono ${
                      isDay
                        ? 'bg-slate-50 border-slate-200 text-slate-700'
                        : 'bg-[#0E1629] border-white/10 text-slate-300'
                    }`}
                  >
                    <span>Default Grammar</span>
                    <span className="font-bold text-emerald-400">{preCreateGrammar.name}</span>
                  </div>

                  <button
                    onClick={handleCreateRoom}
                    disabled={!connected}
                    className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#FF4D3D] to-[#E63425] hover:from-[#FF6152] hover:to-[#FF4536] disabled:opacity-50 text-white font-black tracking-wide text-base shadow-[0_10px_28px_rgba(255,77,61,0.35)] transition cursor-pointer flex items-center justify-center gap-2"
                  >
                    <Crown className="w-5 h-5" />
                    CREATE 4-DIGIT ROOM
                  </button>
                </div>
              </div>

              {/* Join Room Card */}
              <form
                onSubmit={handleJoinRoom}
                className={`rounded-3xl p-7 border flex flex-col justify-between transition ${
                  isDay
                    ? 'bg-white/95 border-slate-200 shadow-[0_20px_50px_rgba(15,23,42,0.08)]'
                    : 'bg-[#0A101E]/90 border-white/15 shadow-[0_20px_50px_rgba(0,0,0,0.45)]'
                }`}
              >
                <div>
                  <div className="w-12 h-12 rounded-2xl bg-sky-500/15 border border-sky-400/40 text-sky-400 flex items-center justify-center mb-4">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <h2 className="text-2xl font-black tracking-tight mb-2">Join Room</h2>
                  <p
                    className={`text-sm leading-relaxed mb-5 ${
                      isDay ? 'text-slate-600' : 'text-slate-400'
                    }`}
                  >
                    Got a 4-digit code from Player 1? Enter it below to step right into the shared
                    lobby and pick your car.
                  </p>

                  <label
                    className={`block text-[10px] font-mono uppercase tracking-widest mb-2 ${
                      isDay ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    4-Digit Room Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    value={joinCode}
                    onChange={(e) => {
                      clearError();
                      setJoinCode(e.target.value.replace(/\D/g, '').slice(0, 4));
                    }}
                    placeholder="1234"
                    className={`w-full text-center font-mono font-black text-3xl tracking-[0.45em] py-3.5 rounded-2xl border outline-none mb-5 transition ${
                      isDay
                        ? 'bg-slate-50 border-slate-300 focus:border-sky-500 text-slate-900 placeholder:text-slate-300'
                        : 'bg-[#050914] border-white/15 focus:border-sky-400 text-white placeholder:text-slate-700'
                    }`}
                  />
                </div>

                <button
                  type="submit"
                  disabled={!connected || joinCode.length !== 4}
                  className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#0EA5E9] to-[#2563EB] hover:from-[#38BDF8] hover:to-[#3B82F6] disabled:opacity-45 text-white font-black tracking-wide text-base shadow-[0_10px_28px_rgba(14,165,233,0.3)] transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <Play className="w-5 h-5" />
                  JOIN ROOM
                </button>
              </form>
            </div>
          </div>
        )}

        {/* STAGE 2: SHARED ROOM LOBBY */}
        {room && (
          <div className="space-y-6">
            {/* Room Code Hero Banner */}
            <div
              className={`rounded-3xl p-5 md:p-6 border flex flex-wrap items-center justify-between gap-4 ${
                isDay
                  ? 'bg-white/95 border-slate-200 shadow-lg'
                  : 'bg-[#0A101E]/90 border-white/15 shadow-2xl'
              }`}
            >
              <div className="flex items-center gap-4">
                <div>
                  <div
                    className={`text-[10px] font-mono uppercase tracking-widest mb-1 ${
                      isDay ? 'text-slate-500' : 'text-slate-400'
                    }`}
                  >
                    Room Code (Share With Player 2)
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-black text-4xl tracking-[0.22em] text-[#FF4D3D]">
                      {room.code}
                    </span>
                    <button
                      onClick={handleCopyCode}
                      className={`px-3 py-1.5 rounded-xl border text-xs font-mono font-bold flex items-center gap-1.5 transition cursor-pointer ${
                        isDay
                          ? 'bg-slate-100 hover:bg-slate-200 border-slate-200 text-slate-700'
                          : 'bg-[#121A2F] hover:bg-[#1B2642] border-white/15 text-slate-200'
                      }`}
                    >
                      {copiedCode ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div
                  className={`px-4 py-2 rounded-xl border text-xs font-mono font-bold flex items-center gap-2 ${
                    lobbyCanStart
                      ? isDay
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                        : 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                      : isDay
                      ? 'bg-amber-50 border-amber-200 text-amber-700'
                      : 'bg-amber-500/15 border-amber-400/35 text-amber-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      lobbyCanStart ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400 animate-ping'
                    }`}
                  />
                  {lobbyCanStart
                    ? '2/2 Players Connected — Ready!'
                    : 'Waiting for Player 2 to Join (1/2)'}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column: Racers & Quick Car Picker */}
              <div className="lg:col-span-7 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Host Card */}
                  {hostPlayer && (() => {
                    const hostCar =
                      VEHICLES.find((v) => v.id === hostPlayer.vehicleId) || VEHICLES[0];
                    const isMe = hostPlayer.id === clientId;
                    return (
                      <div
                        className={`rounded-2xl p-4 border relative ${
                          isMe
                            ? 'border-[#FF4D3D]/60 shadow-[0_0_24px_rgba(255,77,61,0.16)]'
                            : isDay
                            ? 'border-slate-200'
                            : 'border-white/15'
                        } ${isDay ? 'bg-white/95' : 'bg-[#0B1120]/90'}`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-400/30 text-[10px] font-mono font-bold uppercase">
                            <Crown className="w-3 h-3" />
                            Host
                          </span>
                          {isMe && (
                            <span className="text-[10px] font-mono font-bold text-[#FF4D3D]">
                              YOU
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2.5">
                          <AvatarBadge
                            avatar={hostPlayer.avatar}
                            alt={hostPlayer.name}
                            className="w-9 h-9 rounded-xl border border-amber-400/40"
                          />
                          <div className="text-lg font-black truncate">{hostPlayer.name}</div>
                        </div>
                        <div className="my-2 h-24 rounded-xl bg-gradient-to-b from-slate-900/10 to-slate-950/30 flex items-center justify-center overflow-hidden">
                          <img
                            src={thumbnails[hostCar.id]}
                            alt={hostCar.name}
                            className="h-20 object-contain drop-shadow-lg"
                          />
                        </div>
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-bold">{hostCar.name}</span>
                          <span className="text-sky-400 font-bold">
                            {hostCar.boostMultiplier}x Boost
                          </span>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Player 2 Card / Empty Slot */}
                  {guestPlayer ? (
                    (() => {
                      const guestCar =
                        VEHICLES.find((v) => v.id === guestPlayer.vehicleId) || VEHICLES[1];
                      const isMe = guestPlayer.id === clientId;
                      return (
                        <div
                          className={`rounded-2xl p-4 border relative ${
                            isMe
                              ? 'border-[#FF4D3D]/60 shadow-[0_0_24px_rgba(255,77,61,0.16)]'
                              : isDay
                              ? 'border-slate-200'
                              : 'border-white/15'
                          } ${isDay ? 'bg-white/95' : 'bg-[#0B1120]/90'}`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 border border-sky-400/30 text-[10px] font-mono font-bold uppercase">
                              <Zap className="w-3 h-3" />
                              Player 2
                            </span>
                            {isMe && (
                              <span className="text-[10px] font-mono font-bold text-[#FF4D3D]">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5">
                            <AvatarBadge
                              avatar={guestPlayer.avatar}
                              alt={guestPlayer.name}
                              className="w-9 h-9 rounded-xl border border-sky-400/40"
                            />
                            <div className="text-lg font-black truncate">{guestPlayer.name}</div>
                          </div>
                          <div className="my-2 h-24 rounded-xl bg-gradient-to-b from-slate-900/10 to-slate-950/30 flex items-center justify-center overflow-hidden">
                            <img
                              src={thumbnails[guestCar.id]}
                              alt={guestCar.name}
                              className="h-20 object-contain drop-shadow-lg"
                            />
                          </div>
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="font-bold">{guestCar.name}</span>
                            <span className="text-sky-400 font-bold">
                              {guestCar.boostMultiplier}x Boost
                            </span>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <div
                      className={`rounded-2xl p-4 border border-dashed flex flex-col items-center justify-center text-center min-h-[210px] ${
                        isDay
                          ? 'bg-slate-50/70 border-slate-300 text-slate-500'
                          : 'bg-[#070B16]/70 border-white/15 text-slate-400'
                      }`}
                    >
                      <Users className="w-8 h-8 mb-2 opacity-60" />
                      <div className="text-sm font-bold mb-1">Waiting for Challenger</div>
                      <p className="text-xs font-mono opacity-80">
                        Share code <strong className="text-[#FF4D3D]">{room.code}</strong> so Player
                        2 can join this room
                      </p>
                    </div>
                  )}
                </div>

                {/* Shared Quick Car Selector */}
                <div
                  className={`rounded-2xl p-4 border ${
                    isDay
                      ? 'bg-white/95 border-slate-200 shadow-sm'
                      : 'bg-[#0B1120]/90 border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-xs font-mono font-bold uppercase tracking-wider">
                      Switch Your Race Car ({VEHICLES.length} Unlocked)
                    </span>
                    <span className="text-[11px] font-mono text-[#FF4D3D] font-bold">
                      {selectedVehicle.name}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                    {VEHICLES.map((car) => {
                      const active = selectedVehicle.id === car.id;
                      return (
                        <button
                          key={car.id}
                          onClick={() => handleSwitchCarInLobby(car)}
                          className={`p-1.5 rounded-xl border text-center transition cursor-pointer ${
                            active
                              ? 'border-[#FF4D3D] bg-[#FF4D3D]/15 shadow-[0_0_12px_rgba(255,77,61,0.3)]'
                              : isDay
                              ? 'border-slate-200 hover:border-slate-300 bg-slate-50'
                              : 'border-white/10 hover:border-white/25 bg-[#060913]'
                          }`}
                          title={`${car.name} (${car.boostMultiplier}x boost)`}
                        >
                          <img
                            src={thumbnails[car.id]}
                            alt={car.name}
                            className="w-full h-10 object-contain"
                          />
                          <div className="text-[9px] font-mono font-bold truncate mt-0.5">
                            {car.name.split(' ')[0]}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Room Grammar / Word Category Picker (10 Categories) */}
                <div
                  className={`rounded-2xl p-4 border ${
                    isDay
                      ? 'bg-white/95 border-slate-200 shadow-sm'
                      : 'bg-[#0B1120]/90 border-white/15'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <BookOpen className="w-4 h-4 text-emerald-400" />
                      <span className="text-xs font-mono font-bold uppercase tracking-wider">
                        Grammar Category (10 Packs)
                      </span>
                    </div>
                    <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-emerald-400">
                      {roomGrammar.name} {!isHost && '• Synced'}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {GRAMMAR_PACKS.map((pack) => {
                      const active = roomGrammar.id === pack.id;
                      return (
                        <button
                          key={pack.id}
                          disabled={!isHost}
                          onClick={() => {
                            audio.playClick();
                            updateSettings({ grammarCategory: pack.id });
                          }}
                          className={`px-2.5 py-2 rounded-xl border text-left transition ${
                            active
                              ? 'border-emerald-400 bg-emerald-500/15 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                              : isDay
                              ? 'border-slate-200 hover:border-slate-300 bg-slate-50'
                              : 'border-white/10 hover:border-white/25 bg-[#060913]'
                          } ${isHost ? 'cursor-pointer' : 'opacity-75 cursor-not-allowed'}`}
                          title={pack.description}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold truncate">
                              {pack.shortLabel}
                            </span>
                            {active && <Check className="w-3 h-3 text-emerald-400 shrink-0" />}
                          </div>
                          <div
                            className={`text-[9px] font-mono truncate mt-0.5 ${
                              isDay ? 'text-slate-500' : 'text-slate-400'
                            }`}
                          >
                            {pack.words.slice(0, 2).join(', ')}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column: Host Race Settings & Start */}
              <div
                className={`lg:col-span-5 rounded-3xl p-6 border flex flex-col justify-between ${
                  isDay
                    ? 'bg-white/95 border-slate-200 shadow-lg'
                    : 'bg-[#0B1120]/90 border-white/15 shadow-2xl'
                }`}
              >
                <div className="space-y-5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#FF4D3D]" />
                      <h3 className="text-base font-black tracking-tight">RACE SETTINGS</h3>
                    </div>
                    <span
                      className={`text-[10px] font-mono font-bold px-2.5 py-1 rounded-full border ${
                        isHost
                          ? 'bg-amber-500/15 border-amber-400/35 text-amber-400'
                          : isDay
                          ? 'bg-slate-100 border-slate-200 text-slate-600'
                          : 'bg-white/5 border-white/15 text-slate-400'
                      }`}
                    >
                      {isHost ? 'HOST CONTROLS' : 'HOST ONLY'}
                    </span>
                  </div>

                  {/* Race Duration (Up to 4 Minutes) */}
                  <div>
                    <div className="flex items-center justify-between text-xs font-mono mb-2">
                      <span className={isDay ? 'text-slate-600' : 'text-slate-300'}>
                        Race Time Limit (Max 4:00)
                      </span>
                      <span className="font-black text-base text-[#FF4D3D]">
                        {formatDuration(room.durationSeconds)}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5 mb-3">
                      {DURATION_PRESETS.map((preset) => {
                        const selected = room.durationSeconds === preset.seconds;
                        return (
                          <button
                            key={preset.seconds}
                            disabled={!isHost}
                            onClick={() => {
                              audio.playClick();
                              updateSettings({ durationSeconds: preset.seconds });
                            }}
                            className={`py-2 rounded-xl text-xs font-mono font-bold border transition ${
                              selected
                                ? 'bg-[#FF4D3D] border-[#FF4D3D] text-white'
                                : isDay
                                ? 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                                : 'bg-[#060913] border-white/10 text-slate-300 hover:border-white/25'
                            } ${isHost ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'}`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="range"
                      min={30}
                      max={240}
                      step={15}
                      value={room.durationSeconds}
                      disabled={!isHost}
                      onChange={(e) =>
                        updateSettings({ durationSeconds: Number(e.target.value) })
                      }
                      className="w-full accent-[#FF4D3D] cursor-pointer disabled:cursor-not-allowed"
                    />

                    <div
                      className={`mt-2 flex items-center justify-between text-[11px] font-mono ${
                        isDay ? 'text-slate-500' : 'text-slate-400'
                      }`}
                    >
                      <span>Track Distance: {room.trackLength}m</span>
                      <span>Auto-ends at 00:00</span>
                    </div>
                  </div>

                  {/* AI Bots Toggle */}
                  <div
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                      isDay
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-[#070B16] border-white/10'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">Include 3 AI Challengers</div>
                      <div
                        className={`text-[10px] font-mono ${
                          isDay ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      >
                        {room.includeAI ? '5-Car Grid (2 Humans + 3 AI)' : 'Pure 1v1 Duel (2 Cars)'}
                      </div>
                    </div>
                    <button
                      disabled={!isHost}
                      onClick={() => {
                        audio.playClick();
                        updateSettings({ includeAI: !room.includeAI });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border transition ${
                        room.includeAI
                          ? 'bg-sky-500 border-sky-400 text-white'
                          : isDay
                          ? 'bg-white border-slate-300 text-slate-700'
                          : 'bg-[#121A2F] border-white/15 text-slate-300'
                      } ${isHost ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'}`}
                    >
                      {room.includeAI ? '5 CARS' : '1v1'}
                    </button>
                  </div>

                  {/* Lighting Mode Toggle */}
                  <div
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                      isDay
                        ? 'bg-slate-50 border-slate-200'
                        : 'bg-[#070B16] border-white/10'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-bold">Track Atmosphere</div>
                      <div
                        className={`text-[10px] font-mono ${
                          isDay ? 'text-slate-500' : 'text-slate-400'
                        }`}
                      >
                        {room.themeMode === 'day' ? 'Sunlit Horizon (Day)' : 'Midnight City (Night)'}
                      </div>
                    </div>
                    <button
                      disabled={!isHost}
                      onClick={() => {
                        audio.playClick();
                        const nextTheme: ThemeMode = room.themeMode === 'day' ? 'night' : 'day';
                        updateSettings({ themeMode: nextTheme });
                      }}
                      className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold border flex items-center gap-1.5 transition ${
                        room.themeMode === 'day'
                          ? 'bg-amber-400 border-amber-300 text-slate-900'
                          : 'bg-[#121A2F] border-white/15 text-sky-300'
                      } ${isHost ? 'cursor-pointer' : 'opacity-65 cursor-not-allowed'}`}
                    >
                      {room.themeMode === 'day' ? (
                        <>
                          <Sun className="w-3.5 h-3.5" /> DAY
                        </>
                      ) : (
                        <>
                          <Moon className="w-3.5 h-3.5" /> NIGHT
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Start Action (Host only) */}
                <div className="pt-6">
                  {isHost ? (
                    <button
                      onClick={() => {
                        audio.playClick();
                        startRace();
                      }}
                      disabled={!lobbyCanStart}
                      className="w-full py-4 rounded-2xl bg-gradient-to-r from-[#FF4D3D] via-[#F93929] to-[#E62819] hover:from-[#FF6354] hover:to-[#FF3A2A] disabled:opacity-45 text-white font-black tracking-wider text-base shadow-[0_12px_32px_rgba(255,77,61,0.4)] transition cursor-pointer flex items-center justify-center gap-2.5"
                    >
                      <Flag className="w-5 h-5" />
                      {lobbyCanStart
                        ? 'START CUSTOM RACE'
                        : 'WAITING FOR PLAYER 2 TO JOIN'}
                    </button>
                  ) : (
                    <div
                      className={`w-full py-4 px-4 rounded-2xl border text-center text-xs font-mono font-bold ${
                        isDay
                          ? 'bg-slate-100 border-slate-200 text-slate-600'
                          : 'bg-[#070B16] border-white/10 text-slate-300'
                      }`}
                    >
                      Waiting for Host ({hostPlayer?.name || 'Player 1'}) to press Start Race...
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
