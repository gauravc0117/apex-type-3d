import React, { useEffect, useRef } from 'react';
import { Clock, Flag, Gauge, LogOut, Zap } from 'lucide-react';
import type { Racer, ThemeMode, Vehicle } from '../../types/game';
import { audio } from '../../utils/audio';

export interface WordToast {
  id: number;
  wpm: number;
  isCorrect: boolean;
}

interface RaceHUDProps {
  currentWord: string;
  typedText: string;
  onType: (value: string) => void;
  racer: Racer;
  allRacers: Racer[];
  playerVehicle: Vehicle;
  trackLength: number;
  accuracy: number;
  wordToast: WordToast | null;
  countdown: number | null;
  isRaceActive: boolean;
  timeRemainingMs?: number | null;
  totalRacersCount?: number;
  themeMode?: ThemeMode;
  onExit: () => void;
}

export const RaceHUD: React.FC<RaceHUDProps> = ({
  currentWord,
  typedText,
  onType,
  racer,
  allRacers,
  playerVehicle,
  trackLength,
  accuracy,
  wordToast,
  countdown,
  isRaceActive,
  timeRemainingMs = null,
  totalRacersCount = 5,
  themeMode = 'night',
  onExit,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const isDay = themeMode === 'day';

  useEffect(() => {
    if (isRaceActive && inputRef.current) {
      inputRef.current.focus();
    }
  }, [isRaceActive, currentWord]);

  const handleContainerClick = () => {
    if (isRaceActive && inputRef.current) {
      inputRef.current.focus();
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!isRaceActive) return;
    const value = e.target.value;

    if (value.length > typedText.length) {
      const charTyped = value[value.length - 1];
      const targetChar = currentWord[value.length - 1];
      const isCorrect = charTyped === targetChar;
      audio.playKeypress(isCorrect);
    }

    onType(value);
  };

  // racer.speed is tracked directly in KM/H so 1 WPM = 1 KM/H
  const kmh = Math.round(racer.speed);
  const speedArcPct = Math.min(100, Math.round((kmh / 120) * 100));
  const distPct = Math.min(100, Math.round((racer.distance / trackLength) * 100));
  const suffix =
    racer.position === 1 ? 'st' : racer.position === 2 ? 'nd' : racer.position === 3 ? 'rd' : 'th';

  const panelClass = isDay
    ? 'bg-white/82 backdrop-blur-xl border border-slate-900/15 shadow-[0_8px_28px_rgba(15,23,42,0.16)]'
    : 'bg-[#050812]/75 backdrop-blur-xl border border-white/12 shadow-[0_8px_28px_rgba(0,0,0,0.55)]';

  const formatClock = (ms: number) => {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      onClick={handleContainerClick}
      className="absolute inset-0 pointer-events-none flex flex-col justify-between p-3 sm:p-5 font-sans select-none z-20"
    >
      {/* Top Telemetry Strip (always sharp & clickable above countdown overlay) */}
      <div className="pointer-events-auto relative z-[60] flex flex-wrap sm:flex-nowrap items-center justify-between w-full max-w-6xl mx-auto gap-1.5 sm:gap-3">
        {/* Live Position */}
        <div className={`${panelClass} px-2.5 sm:px-4 py-1.5 sm:py-2 rounded-2xl flex items-center gap-1.5 sm:gap-3 shrink-0`}>
          <span className={`text-[10px] font-mono font-black uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
            POS
          </span>
          <div className="flex items-baseline gap-1">
            <span
              className={`font-display text-xl sm:text-3xl font-black ${
                racer.position === 1
                  ? isDay
                    ? 'text-amber-500'
                    : 'text-[#F5B942]'
                  : isDay
                  ? 'text-slate-900'
                  : 'text-white'
              }`}
            >
              {racer.position}
              <span className="text-xs ml-0.5">{suffix}</span>
            </span>
            <span className={`text-[10px] sm:text-xs font-mono font-bold ${isDay ? 'text-slate-400' : 'text-[#64748B]'}`}>/ {totalRacersCount}</span>
          </div>
        </div>

        {/* Center Speedometer + WPM + Accuracy + Timer / Dist */}
        <div className={`${panelClass} px-2.5 sm:px-5 py-1.5 sm:py-2 rounded-2xl flex items-center gap-2 sm:gap-5 min-w-0`}>
          {timeRemainingMs !== null && (
            <>
              <div className="flex items-center gap-1.5 sm:gap-2">
                <Clock className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${timeRemainingMs <= 15000 ? 'text-[#FF4D3D] animate-pulse' : isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
                <div className="flex flex-col">
                  <span className={`hidden sm:block text-[9px] font-mono font-black uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
                    TIME LEFT
                  </span>
                  <span
                    className={`font-mono font-black text-sm sm:text-lg leading-tight ${
                      timeRemainingMs <= 15000 ? 'text-[#FF4D3D]' : isDay ? 'text-slate-900' : 'text-white'
                    }`}
                  >
                    {formatClock(timeRemainingMs)}
                  </span>
                </div>
              </div>
              <div className={`h-6 sm:h-7 w-px ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`} />
            </>
          )}
          <div className="flex items-center gap-2 sm:gap-2.5">
            <Gauge className={`w-5 h-5 hidden sm:block ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
            <div className="flex flex-col">
              <div className="flex items-baseline gap-1">
                <span
                  className={`font-display text-lg sm:text-2xl font-black leading-none transition-colors ${
                    kmh >= 65
                      ? isDay
                        ? 'text-amber-600'
                        : 'text-[#F5B942] drop-shadow-[0_0_12px_rgba(245,185,66,0.45)]'
                      : kmh >= 38
                      ? isDay
                        ? 'text-sky-600'
                        : 'text-[#38BDF8]'
                      : isDay
                      ? 'text-slate-900'
                      : 'text-white'
                  }`}
                >
                  {kmh}
                </span>
                <span className={`text-[9px] sm:text-[10px] font-mono ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>KM/H</span>
              </div>
              <div className={`w-12 sm:w-20 h-1 rounded-full overflow-hidden mt-1 ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`}>
                <div
                  className="h-full bg-gradient-to-r from-[#38BDF8] via-[#F5B942] to-[#FF4D3D] transition-all duration-100"
                  style={{ width: `${speedArcPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className={`h-6 sm:h-7 w-px ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`} />

          <div className="flex flex-col items-center">
            <span className={`text-[8px] sm:text-[9px] font-mono font-black uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
              WPM
            </span>
            <span className="font-mono font-black text-base sm:text-xl text-[#FF4D3D] leading-tight">
              {Math.round(racer.wpm)}
            </span>
          </div>

          <div className={`hidden sm:block h-7 w-px ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`} />

          <div className="hidden sm:flex flex-col items-center">
            <span className={`text-[9px] font-mono font-black uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
              ACC
            </span>
            <span className={`font-mono font-black text-lg leading-tight ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`}>
              {accuracy}%
            </span>
          </div>

          <div className={`hidden md:block h-7 w-px ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`} />

          <div className="hidden md:flex flex-col items-center">
            <span className={`text-[9px] font-mono font-black uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
              DIST
            </span>
            <span className={`font-mono font-black text-sm leading-tight ${isDay ? 'text-amber-600' : 'text-[#F5B942]'}`}>
              {distPct}%
            </span>
          </div>
        </div>

        {/* Boost + Quit */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className={`hidden md:flex ${panelClass} items-center gap-1.5 px-3 py-2 rounded-2xl`}>
            <Zap className={`w-3.5 h-3.5 ${isDay ? 'text-amber-500' : 'text-[#F5B942]'}`} />
            <span className={`font-mono font-black text-xs ${isDay ? 'text-amber-600' : 'text-[#F5B942]'}`}>
              {playerVehicle.boostMultiplier}x
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              audio.playClick();
              onExit();
            }}
            className={`${panelClass} btn-hover font-bold px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-2xl text-xs flex items-center gap-1.5 cursor-pointer shrink-0 ${
              isDay ? 'text-slate-700 hover:text-slate-900' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 text-[#FF4D3D]" />
            <span>Quit</span>
          </button>
        </div>
      </div>

      {/* Countdown Overlay (3, 2, 1, GO!) — stays beneath Quit bar and passes pointer events through */}
      {countdown !== null && (
        <div
          className={`pointer-events-none absolute inset-0 flex items-center justify-center backdrop-blur-sm z-30 ${
            isDay ? 'bg-sky-950/35' : 'bg-[#03050d]/55'
          }`}
        >
          <div className="flex flex-col items-center animate-fadeIn">
            <span
              className={`font-display text-8xl sm:text-9xl font-black italic tracking-tighter ${
                countdown === 0
                  ? 'text-[#FF4D3D] scale-110 drop-shadow-[0_0_35px_rgba(255,77,61,0.75)]'
                  : 'text-[#F5B942] drop-shadow-[0_0_30px_rgba(245,185,66,0.55)]'
              }`}
            >
              {countdown === 0 ? 'GO!' : countdown}
            </span>
            <span className="font-mono text-xs font-bold uppercase tracking-[0.35em] text-white mt-3 drop-shadow">
              {countdown === 0 ? 'FULL THROTTLE' : isDay ? 'DAY CIRCUIT READY' : 'NIGHT CIRCUIT READY'}
            </span>
          </div>
        </div>
      )}

      {/* Sleek Compact Racing Cockpit Typing Strip */}
      <div className="pointer-events-auto w-full max-w-[360px] sm:max-w-[420px] mx-auto flex flex-col items-center gap-1.5">
        {wordToast && (
          <div
            key={wordToast.id}
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black tracking-wider border backdrop-blur-md animate-slideUp ${
              wordToast.isCorrect
                ? 'bg-sky-500/25 border-sky-400/60 text-sky-200 shadow-[0_0_16px_rgba(56,189,248,0.35)]'
                : 'bg-[#FF4D3D]/25 border-[#FF4D3D]/60 text-red-200 shadow-[0_0_14px_rgba(255,77,61,0.35)]'
            }`}
          >
            {wordToast.isCorrect ? `⚡ +${wordToast.wpm} WPM NITRO!` : 'WRONG WORD • SLOWDOWN'}
          </div>
        )}

        <div
          className={`relative w-full overflow-hidden backdrop-blur-md border rounded-2xl px-3.5 py-2 flex flex-col items-center gap-1.5 transition-all ${
            isDay
              ? `bg-slate-900/72 shadow-[0_12px_32px_rgba(15,23,42,0.38)] ${
                  kmh >= 55 ? 'border-sky-400/70' : 'border-white/25'
                }`
              : `bg-[#050814]/76 shadow-[0_12px_36px_rgba(0,0,0,0.68)] ${
                  kmh >= 55 ? 'border-[#38BDF8]/55' : 'border-white/15'
                }`
          }`}
        >
          {/* Racing Top Edge Accent + Live Word Completion Micro-Bar */}
          <div className="absolute top-0 left-0 right-0 h-[2.5px] bg-white/10">
            <div
              className="h-full transition-all duration-100 bg-gradient-to-r from-[#38BDF8] via-[#60A5FA] to-[#FF4D3D]"
              style={{
                width: `${currentWord.length > 0 ? Math.min(100, (typedText.length / currentWord.length) * 100) : 0}%`,
              }}
            />
          </div>

          {/* Left/Right Motorsport Corner Stripes */}
          <span className="pointer-events-none absolute left-0 top-2 bottom-2 w-1 rounded-r bg-[#38BDF8]/80" />
          <span className="pointer-events-none absolute right-0 top-2 bottom-2 w-1 rounded-l bg-[#FF4D3D]/80" />

          {/* Crisp Light Word Letters: Light Untyped -> Blue Correct -> Red Wrong */}
          <div className="flex justify-center items-center flex-wrap gap-0.5 text-xl sm:text-2xl font-mono font-black tracking-[0.16em] px-2 pt-0.5 leading-tight">
            {currentWord.split('').map((char, index) => {
              let colorClass = 'text-slate-100/90';
              if (index < typedText.length) {
                if (typedText[index] === char) {
                  colorClass =
                    'text-[#38BDF8] drop-shadow-[0_0_10px_rgba(56,189,248,0.85)] scale-105';
                } else {
                  colorClass =
                    'text-[#FF4D3D] bg-[#FF4D3D]/20 rounded px-0.5 underline decoration-2 underline-offset-4 drop-shadow-[0_0_8px_rgba(255,77,61,0.75)]';
                }
              }

              return (
                <span key={index} className={`${colorClass} transition-all duration-75 relative inline-block`}>
                  {char}
                  {index === typedText.length && isRaceActive && (
                    <span className="absolute -bottom-0.5 left-0 right-0 h-[2px] rounded-full bg-[#38BDF8] animate-pulse shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
                  )}
                </span>
              );
            })}
          </div>

          {/* Razor-Slim Integrated Typing Input */}
          <input
            ref={inputRef}
            type="text"
            value={typedText}
            onKeyDown={(e) => {
              if (e.repeat && e.key !== 'Backspace') {
                e.preventDefault();
              }
            }}
            onPaste={(e) => e.preventDefault()}
            onChange={handleInputChange}
            disabled={!isRaceActive}
            placeholder={isRaceActive ? 'Type fast to boost...' : 'Get ready...'}
            className="w-full bg-black/30 border border-white/12 focus:border-[#38BDF8]/75 text-center font-mono text-xs font-semibold py-1 px-3 rounded-lg outline-none text-slate-100 placeholder:text-slate-400/75 transition-colors"
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            spellCheck="false"
          />
        </div>

        {/* Slim Track Progress Bar */}
        <div className={`w-full ${panelClass} px-2.5 py-1 rounded-xl flex items-center gap-2`}>
          <span className={`text-[9px] font-mono font-black ${isDay ? 'text-slate-600' : 'text-[#8B94AD]'}`}>START</span>
          <div
            className={`relative flex-1 h-3 rounded-full border ${
              isDay ? 'bg-slate-200/90 border-slate-900/12' : 'bg-[#03050c] border-white/10'
            }`}
          >
            {allRacers.map((racerItem) => {
              const pct = Math.min(100, Math.max(0, (racerItem.distance / trackLength) * 100));
              return (
                <div
                  key={racerItem.id}
                  style={{ left: `calc(${pct}% - 12px)` }}
                  className={`absolute top-1/2 -translate-y-1/2 min-w-[24px] px-1 h-3 rounded-full flex items-center justify-center text-[7px] font-mono font-black whitespace-nowrap shadow ${
                    racerItem.isPlayer
                      ? 'bg-[#FF4D3D] text-white z-20 scale-110 ring-1 ring-white'
                      : isDay
                      ? 'bg-slate-600 text-white z-10'
                      : 'bg-[#64748B] text-[#03050c] z-10'
                  }`}
                >
                  {racerItem.isPlayer ? 'YOU' : racerItem.name[0]}
                </div>
              );
            })}
          </div>
          <span className={`text-[9px] font-mono font-black flex items-center gap-1 ${isDay ? 'text-amber-600' : 'text-[#F5B942]'}`}>
            <Flag className="w-2.5 h-2.5" />
            FINISH
          </span>
        </div>
      </div>
    </div>
  );
};
