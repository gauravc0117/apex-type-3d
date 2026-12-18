import React, { useEffect } from 'react';
import confetti from 'canvas-confetti';
import {
  Award,
  CheckCircle2,
  Crown,
  Flag,
  Home,
  RotateCcw,
  Sparkles,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { Racer, ThemeMode, Vehicle, WordMatchResult } from '../../types/game';
import { VEHICLES } from '../../data/vehicles';
import { getAIRacerAvatar } from '../../data/avatars';
import { AvatarBadge } from './AvatarBadge';
import { audio } from '../../utils/audio';

interface ResultsOverlayProps {
  racers: Racer[];
  playerAvatar?: string;
  playerVehicle: Vehicle;
  newlyUnlocked: string[];
  wordResults: WordMatchResult[];
  trackLength?: number;
  themeMode?: ThemeMode;
  onPlayAgain: () => void;
  onGoHome: () => void;
}

export const ResultsOverlay: React.FC<ResultsOverlayProps> = ({
  racers,
  playerAvatar,
  playerVehicle,
  newlyUnlocked,
  wordResults,
  trackLength = 500,
  themeMode = 'night',
  onPlayAgain,
  onGoHome,
}) => {
  const isDay = themeMode === 'day';
  const sortedRacers = [...racers].sort((a, b) => {
    if (a.finished && b.finished) {
      return (a.finishTime || 0) - (b.finishTime || 0);
    }
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.distance - a.distance;
  });

  const playerRacer = racers.find((r) => r.isPlayer);
  const playerPosition = playerRacer?.position || 1;
  const isWinner = playerPosition === 1;

  const correctWords = wordResults.filter((w) => w.isCorrect);
  const wrongWords = wordResults.filter((w) => !w.isCorrect);
  const avgAcc =
    wordResults.length > 0
      ? Math.round(wordResults.reduce((s, r) => s + r.accuracy, 0) / wordResults.length)
      : 100;

  useEffect(() => {
    if (isWinner) {
      audio.playVictoryFanfare();
      confetti({
        particleCount: 120,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#FF4D3D', '#F5B942', '#38BDF8', '#F4F6FB'],
      });
      const timeout = setTimeout(() => {
        confetti({
          particleCount: 70,
          angle: 60,
          spread: 55,
          origin: { x: 0 },
          colors: ['#FF4D3D', '#F5B942'],
        });
        confetti({
          particleCount: 70,
          angle: 120,
          spread: 55,
          origin: { x: 1 },
          colors: ['#38BDF8', '#F5B942'],
        });
      }, 380);
      return () => clearTimeout(timeout);
    } else {
      audio.playFinishSound();
    }
  }, [isWinner]);

  const suffix =
    playerPosition === 1 ? 'st' : playerPosition === 2 ? 'nd' : playerPosition === 3 ? 'rd' : 'th';

  const cardBg = isDay
    ? 'bg-white/95 border border-slate-200/90 text-slate-900 shadow-[0_24px_60px_rgba(15,23,42,0.22)]'
    : 'bg-[#090D18]/95 border border-white/15 text-white shadow-[0_24px_70px_rgba(0,0,0,0.75)]';

  const subPanel = isDay
    ? 'bg-slate-50/95 border border-slate-200/80'
    : 'bg-[#0E1526]/90 border border-white/10';

  return (
    <div
      className={`fixed inset-0 backdrop-blur-xl flex items-center justify-center p-4 sm:p-6 z-50 select-none animate-fadeIn overflow-y-auto ${
        isDay ? 'bg-slate-900/45' : 'bg-[#03050B]/85'
      }`}
    >
      <div className={`${cardBg} rounded-3xl p-5 sm:p-7 max-w-4xl w-full flex flex-col gap-5 my-auto`}>
        {/* Top Hero Banner + 4 Telemetry KPIs */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-500/15">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <div
                className={`w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 p-0.5 ${
                  isWinner
                    ? 'border-[#F5B942] shadow-[0_0_28px_rgba(245,185,66,0.45)]'
                    : isDay
                    ? 'border-sky-500/60 shadow-md'
                    : 'border-[#38BDF8]/60 shadow-[0_0_20px_rgba(56,189,248,0.25)]'
                }`}
              >
                <AvatarBadge
                  avatar={playerAvatar || playerRacer?.avatar}
                  alt={playerRacer?.name || 'You'}
                  className="w-full h-full rounded-[13px]"
                />
              </div>
              <span
                className={`absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-xl flex items-center justify-center border shadow-md ${
                  isWinner
                    ? 'bg-[#F5B942] border-amber-200 text-slate-950'
                    : 'bg-[#FF4D3D] border-white/40 text-white'
                }`}
              >
                {isWinner ? <Trophy className="w-3.5 h-3.5" /> : <Flag className="w-3.5 h-3.5" />}
              </span>
            </div>

            <div className="flex flex-col">
              <div className="flex items-center gap-2 mb-0.5">
                <span
                  className={`text-[10px] font-mono font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full border ${
                    isWinner
                      ? 'bg-[#F5B942]/15 border-[#F5B942]/45 text-amber-500'
                      : isDay
                      ? 'bg-sky-50 border-sky-200 text-sky-700'
                      : 'bg-[#38BDF8]/15 border-[#38BDF8]/35 text-[#38BDF8]'
                  }`}
                >
                  Finished {playerPosition}
                  {suffix} of {sortedRacers.length}
                </span>
                <span
                  className={`text-[10px] font-mono font-bold ${
                    isDay ? 'text-slate-500' : 'text-slate-400'
                  }`}
                >
                  {playerVehicle.name}
                </span>
              </div>

              <h2
                className={`font-display text-3xl sm:text-4xl font-black italic tracking-tight leading-none ${
                  isWinner
                    ? isDay
                      ? 'text-amber-600'
                      : 'text-[#F5B942]'
                    : isDay
                    ? 'text-slate-900'
                    : 'text-white'
                }`}
              >
                {isWinner ? 'VICTORY!' : 'RACE COMPLETE'}
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2.5 shrink-0">
            <div className={`${subPanel} px-3.5 py-2.5 rounded-2xl flex flex-col items-center`}>
              <span className={`text-[9px] font-mono font-bold uppercase tracking-wider ${isDay ? 'text-slate-500' : 'text-slate-400'}`}>
                Avg WPM
              </span>
              <span className="font-display text-xl sm:text-2xl font-black text-[#FF4D3D]">
                {Math.round(playerRacer?.wpm || 0)}
              </span>
            </div>

            <div className={`${subPanel} px-3.5 py-2.5 rounded-2xl flex flex-col items-center`}>
              <span className={`text-[9px] font-mono font-bold uppercase tracking-wider ${isDay ? 'text-slate-500' : 'text-slate-400'}`}>
                Accuracy
              </span>
              <span className={`font-display text-xl sm:text-2xl font-black ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`}>
                {avgAcc}%
              </span>
            </div>

            <div className={`${subPanel} px-3.5 py-2.5 rounded-2xl flex flex-col items-center`}>
              <span className={`text-[9px] font-mono font-bold uppercase tracking-wider ${isDay ? 'text-slate-500' : 'text-slate-400'}`}>
                Right
              </span>
              <span className="font-display text-xl sm:text-2xl font-black text-emerald-500">
                {correctWords.length}
              </span>
            </div>

            <div className={`${subPanel} px-3.5 py-2.5 rounded-2xl flex flex-col items-center`}>
              <span className={`text-[9px] font-mono font-bold uppercase tracking-wider ${isDay ? 'text-slate-500' : 'text-slate-400'}`}>
                Missed
              </span>
              <span className="font-display text-xl sm:text-2xl font-black text-[#FF4D3D]">
                {wrongWords.length}
              </span>
            </div>
          </div>
        </div>

        {/* Unlock Alert */}
        {newlyUnlocked.length > 0 && (
          <div className="w-full bg-gradient-to-r from-[#FF4D3D]/20 to-[#F5B942]/20 border border-[#F5B942]/50 rounded-2xl p-3 flex items-center justify-center gap-2.5">
            <Award className="w-5 h-5 text-[#F5B942] shrink-0" />
            <div className="text-[#F5B942] font-extrabold text-xs sm:text-sm">
              NEW VEHICLE UNLOCKED: {newlyUnlocked.join(', ')}!
            </div>
          </div>
        )}

        {/* Main 2-Column Dashboard */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Left Column: Final Standings with Driver & AI Avatars */}
          <div className="lg:col-span-7 flex flex-col gap-2">
            <div className="flex items-center justify-between px-1">
              <span className={`text-[10px] font-mono font-black uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-slate-400'}`}>
                Final Grid Standings
              </span>
              <span className={`text-[10px] font-mono ${isDay ? 'text-slate-400' : 'text-slate-500'}`}>
                Driver &amp; Car Telemetry
              </span>
            </div>

            <div className="space-y-2">
              {sortedRacers.map((racer, index) => {
                const pos = index + 1;
                const car = VEHICLES.find((v) => v.id === racer.vehicleId) || playerVehicle;
                const avatarSrc = racer.isPlayer
                  ? playerAvatar || racer.avatar
                  : racer.avatar || getAIRacerAvatar(racer.name);
                const progressPct = racer.finished
                  ? 100
                  : Math.min(99, Math.round((racer.distance / trackLength) * 100));

                return (
                  <div
                    key={racer.id}
                    className={`flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl border transition ${
                      racer.isPlayer
                        ? isDay
                          ? 'bg-gradient-to-r from-red-50 to-orange-50/70 border-[#FF4D3D]/60 shadow-sm'
                          : 'bg-gradient-to-r from-[#FF4D3D]/18 to-[#FF4D3D]/5 border-[#FF4D3D]/55 shadow-[0_0_20px_rgba(255,77,61,0.14)]'
                        : `${subPanel}`
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-8 h-8 rounded-xl flex items-center justify-center font-display font-black text-xs shrink-0 border ${
                          pos === 1
                            ? 'bg-[#F5B942]/20 border-[#F5B942]/50 text-[#F5B942]'
                            : pos === 2
                            ? isDay
                              ? 'bg-slate-200 border-slate-300 text-slate-800'
                              : 'bg-white/10 border-white/25 text-white'
                            : pos === 3
                            ? 'bg-[#FF4D3D]/15 border-[#FF4D3D]/40 text-[#FF4D3D]'
                            : isDay
                            ? 'bg-slate-100 border-slate-200 text-slate-500'
                            : 'bg-white/5 border-white/10 text-slate-400'
                        }`}
                      >
                        {pos === 1 ? <Crown className="w-4 h-4" /> : `#${pos}`}
                      </div>

                      <div
                        className="w-10 h-10 rounded-xl overflow-hidden border-2 shrink-0"
                        style={{ borderColor: racer.color || car.primaryColor }}
                      >
                        <AvatarBadge
                          avatar={avatarSrc}
                          alt={racer.name}
                          className="w-full h-full rounded-none"
                        />
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-sm truncate ${
                              racer.isPlayer
                                ? 'font-black'
                                : isDay
                                ? 'font-bold text-slate-800'
                                : 'font-bold text-slate-200'
                            }`}
                          >
                            {racer.name}
                          </span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase ${
                              racer.isPlayer
                                ? 'bg-[#FF4D3D] text-white'
                                : isDay
                                ? 'bg-slate-200 text-slate-600'
                                : 'bg-white/10 text-slate-400'
                            }`}
                          >
                            {racer.isPlayer ? 'YOU' : 'AI'}
                          </span>
                        </div>
                        <div
                          className={`text-[10px] font-mono truncate flex items-center gap-1.5 ${
                            isDay ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: racer.color || car.primaryColor }}
                          />
                          <span>{car.name}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0 min-w-[78px]">
                      <span
                        className={`text-xs font-mono font-black ${
                          racer.isPlayer
                            ? 'text-[#FF4D3D]'
                            : pos === 1
                            ? 'text-[#F5B942]'
                            : isDay
                            ? 'text-slate-700'
                            : 'text-slate-300'
                        }`}
                      >
                        {Math.round(racer.wpm)} WPM
                      </span>
                      <div className="flex items-center gap-1.5 w-full justify-end">
                        <div
                          className={`w-14 h-1.5 rounded-full overflow-hidden ${
                            isDay ? 'bg-slate-200' : 'bg-white/10'
                          }`}
                        >
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${progressPct}%`,
                              backgroundColor: racer.isPlayer
                                ? '#FF4D3D'
                                : racer.color || car.primaryColor,
                            }}
                          />
                        </div>
                        <span
                          className={`text-[10px] font-mono ${
                            isDay ? 'text-slate-500' : 'text-slate-400'
                          }`}
                        >
                          {racer.finished ? 'WIN' : `${progressPct}%`}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Right Column: Clean & Missed Words Summary */}
          <div className="lg:col-span-5 flex flex-col gap-3">
            <span className={`text-[10px] font-mono font-black uppercase tracking-widest px-1 ${isDay ? 'text-slate-500' : 'text-slate-400'}`}>
              Typing Breakdown
            </span>

            <div className={`${subPanel} rounded-2xl p-4 flex flex-col gap-2.5 flex-1 max-h-48 overflow-y-auto`}>
              <span className="text-[11px] font-mono font-black uppercase tracking-wider text-emerald-500 flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Clean Words ({correctWords.length})
              </span>
              {correctWords.length === 0 ? (
                <span className={`text-xs italic py-2 ${isDay ? 'text-slate-500' : 'text-slate-400'}`}>
                  No clean matches recorded
                </span>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {correctWords.map((w, idx) => (
                    <span
                      key={idx}
                      className={`text-xs font-mono font-semibold px-2.5 py-1 rounded-lg border ${
                        isDay
                          ? 'bg-white border-emerald-200 text-slate-800 shadow-xs'
                          : 'bg-[#080D1A] border-emerald-400/25 text-emerald-100'
                      }`}
                    >
                      {w.word}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className={`${subPanel} rounded-2xl p-4 flex flex-col gap-2.5 max-h-40 overflow-y-auto`}>
              <span className="text-[11px] font-mono font-black uppercase tracking-wider text-[#FF4D3D] flex items-center gap-1.5">
                <XCircle className="w-3.5 h-3.5" />
                Missed Words ({wrongWords.length})
              </span>
              {wrongWords.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-emerald-500 font-semibold py-1">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Flawless accuracy — 0 mistakes!</span>
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  {wrongWords.map((w, idx) => (
                    <div
                      key={idx}
                      className={`border border-[#FF4D3D]/30 text-xs font-mono px-2.5 py-1.5 rounded-xl flex justify-between items-center ${
                        isDay ? 'bg-red-50/90' : 'bg-[#120D14]'
                      }`}
                    >
                      <span className="text-[#FF4D3D] line-through font-bold">
                        {w.typed || '(empty)'}
                      </span>
                      <span className={`text-[11px] font-semibold ${isDay ? 'text-slate-700' : 'text-slate-300'}`}>
                        → {w.word}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            onClick={() => {
              audio.playClick();
              onPlayAgain();
            }}
            className="cta-shimmer btn-hover bg-gradient-to-r from-[#FF5A3D] to-[#D91B1B] text-white font-display font-black text-sm sm:text-base py-3.5 rounded-2xl shadow-[0_8px_24px_rgba(255,77,61,0.38)] cursor-pointer flex items-center justify-center gap-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>RACE AGAIN</span>
          </button>
          <button
            onClick={() => {
              audio.playClick();
              onGoHome();
            }}
            className={`btn-hover font-bold text-sm sm:text-base py-3.5 rounded-2xl border cursor-pointer flex items-center justify-center gap-2 ${
              isDay
                ? 'bg-slate-100 hover:bg-slate-200 text-slate-900 border-slate-300'
                : 'bg-white/10 hover:bg-white/15 text-white border-white/15'
            }`}
          >
            <Home className="w-4 h-4" />
            <span>MAIN MENU</span>
          </button>
        </div>
      </div>
    </div>
  );
};
