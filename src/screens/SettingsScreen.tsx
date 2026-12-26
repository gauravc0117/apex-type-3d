import React, { useMemo, useState } from 'react';
import { ArrowLeft, Cpu, Gauge, Monitor, Moon, Sparkles, Sun, Volume2, VolumeX } from 'lucide-react';
import type { GameSettings, AIDifficulty, GraphicsQuality, ThemeMode } from '../types/game';
import { BrandLogo } from '../components/ui/BrandLogo';
import { saveSettings } from '../utils/storage';
import { detectRecommendedGraphicsQuality } from '../utils/deviceTier';
import { audio } from '../utils/audio';

interface SettingsScreenProps {
  settings: GameSettings;
  onUpdateSettings: (newSettings: GameSettings) => void;
  onBack: () => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  settings,
  onUpdateSettings,
  onBack,
}) => {
  const [current, setCurrent] = useState<GameSettings>(settings);
  const isDay = current.themeMode === 'day';
  const deviceRec = useMemo(() => detectRecommendedGraphicsQuality(), []);

  const updateField = <K extends keyof GameSettings>(field: K, value: GameSettings[K]) => {
    audio.playClick();
    const updated = { ...current, [field]: value };
    setCurrent(updated);
    saveSettings(updated);
    audio.updateSettings(updated);
    onUpdateSettings(updated);
  };

  const innerBox = isDay
    ? 'bg-white/70 border border-slate-900/10'
    : 'bg-[#0B0E17] border border-white/10';

  return (
    <div
      className={`relative w-full min-h-screen p-4 sm:p-8 select-none carbon-grid ${
        isDay ? 'text-slate-900' : 'text-[#F4F6FB]'
      }`}
    >
      <div className="max-w-2xl mx-auto flex flex-col gap-6">
        {/* Top Header */}
        <div className="flex justify-between items-center">
          <button
            onClick={() => {
              audio.playClick();
              onBack();
            }}
            className={`glass-panel btn-hover font-bold px-4 py-2.5 rounded-xl flex items-center gap-2 cursor-pointer text-sm ${
              isDay ? 'text-slate-900' : 'text-[#F4F6FB]'
            }`}
          >
            <ArrowLeft className="w-4 h-4 text-[#FF4D3D]" />
            <span>Back to Menu</span>
          </button>
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" isDay={isDay} onClick={onBack} />
            <h1
              className={`font-display text-2xl sm:text-3xl font-black italic tracking-tight text-transparent bg-clip-text ${
                isDay
                  ? 'bg-gradient-to-r from-slate-900 via-sky-700 to-[#FF4D3D]'
                  : 'bg-gradient-to-r from-white via-[#F4F6FB] to-[#38BDF8]'
              }`}
            >
              SETTINGS
            </h1>
          </div>
        </div>

        {/* Time of Day / Atmosphere Card */}
        <div className="glass-panel rounded-3xl p-6 flex flex-col gap-4">
          <h2 className={`font-display text-base font-extrabold flex items-center gap-2 ${isDay ? 'text-amber-600' : 'text-[#F5B942]'}`}>
            {isDay ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5 text-[#38BDF8]" />}
            <span>CIRCUIT TIME OF DAY</span>
          </h2>

          <div className="grid grid-cols-2 gap-3">
            {(['night', 'day'] as ThemeMode[]).map((mode) => {
              const active = current.themeMode === mode;
              return (
                <button
                  key={mode}
                  onClick={() => updateField('themeMode', mode)}
                  className={`p-4 rounded-2xl border flex items-center justify-center gap-3 font-extrabold transition-all cursor-pointer ${
                    active
                      ? mode === 'day'
                        ? 'border-amber-500 bg-amber-500/15 text-amber-700 shadow-[0_0_20px_rgba(245,185,66,0.25)]'
                        : 'border-[#38BDF8] bg-[#38BDF8]/15 text-[#38BDF8] shadow-[0_0_20px_rgba(56,189,248,0.2)]'
                      : isDay
                      ? 'border-slate-900/12 bg-white/70 text-slate-600 hover:border-slate-900/25'
                      : 'border-white/10 bg-[#0B0E17] text-[#8B94AD] hover:border-white/25'
                  }`}
                >
                  {mode === 'night' ? <Moon className="w-5 h-5" /> : <Sun className="w-5 h-5" />}
                  <div className="flex flex-col text-left">
                    <span className="font-display text-sm uppercase">{mode} Mode</span>
                    <span className={`text-[10px] font-mono font-normal ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
                      {mode === 'night' ? 'Midnight Neon City' : 'Sunlit Sky & Clouds'}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Audio Settings Card */}
        <div className="glass-panel rounded-3xl p-6 flex flex-col gap-4">
          <h2 className={`font-display text-base font-extrabold flex items-center gap-2 ${isDay ? 'text-sky-700' : 'text-[#38BDF8]'}`}>
            {current.muted ? <VolumeX className="w-5 h-5 text-[#FF4D3D]" /> : <Volume2 className="w-5 h-5" />}
            <span>AUDIO &amp; ENGINE SOUND</span>
          </h2>

          {/* Mute Toggle */}
          <div className={`flex items-center justify-between p-4 rounded-2xl ${innerBox}`}>
            <div className="flex flex-col">
              <span className={`font-bold text-sm ${isDay ? 'text-slate-900' : 'text-white'}`}>Master Audio Mute</span>
              <span className={`text-xs ${isDay ? 'text-slate-500' : 'text-[#64748B]'}`}>
                Silence all music, SFX, and engine synth
              </span>
            </div>
            <button
              onClick={() => updateField('muted', !current.muted)}
              className={`w-13 h-7 rounded-full transition-all relative cursor-pointer ${
                current.muted ? 'bg-[#FF4D3D]' : isDay ? 'bg-slate-300' : 'bg-[#273046]'
              }`}
            >
              <div
                className={`w-5 h-5 bg-white rounded-full absolute top-1 transition-all shadow ${
                  current.muted ? 'left-7' : 'left-1'
                }`}
              />
            </button>
          </div>

          {/* Music Volume Slider */}
          <div className={`flex flex-col gap-2 p-4 rounded-2xl ${innerBox}`}>
            <div className="flex justify-between text-xs font-extrabold">
              <span className={isDay ? 'text-slate-900' : 'text-white'}>Music Volume</span>
              <span className={`font-mono ${isDay ? 'text-sky-700' : 'text-[#38BDF8]'}`}>
                {Math.round(current.musicVolume * 100)}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={current.musicVolume}
              onChange={(e) => updateField('musicVolume', parseFloat(e.target.value))}
              disabled={current.muted}
              className="accent-[#38BDF8] cursor-pointer w-full h-2 bg-slate-700/30 rounded-lg"
            />
          </div>

          {/* SFX Volume Slider */}
          <div className={`flex flex-col gap-2 p-4 rounded-2xl ${innerBox}`}>
            <div className="flex justify-between text-xs font-extrabold">
              <span className={isDay ? 'text-slate-900' : 'text-white'}>SFX &amp; Engine Pitch Volume</span>
              <span className="text-[#FF4D3D] font-mono">{Math.round(current.sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={current.sfxVolume}
              onChange={(e) => updateField('sfxVolume', parseFloat(e.target.value))}
              disabled={current.muted}
              className="accent-[#FF4D3D] cursor-pointer w-full h-2 bg-slate-700/30 rounded-lg"
            />
          </div>
        </div>

        {/* Gameplay & AI Difficulty Card */}
        <div className="glass-panel rounded-3xl p-6 flex flex-col gap-4">
          <h2 className={`font-display text-base font-extrabold flex items-center gap-2 ${isDay ? 'text-amber-600' : 'text-[#F5B942]'}`}>
            <Gauge className="w-5 h-5" />
            <span>AI RIVAL DIFFICULTY</span>
          </h2>

          <div className="grid grid-cols-3 gap-3">
            {(['easy', 'normal', 'hard'] as AIDifficulty[]).map((diff) => (
              <button
                key={diff}
                onClick={() => updateField('difficulty', diff)}
                className={`p-4 rounded-2xl border flex flex-col items-center justify-center font-extrabold capitalize transition-all cursor-pointer ${
                  current.difficulty === diff
                    ? isDay
                      ? 'border-amber-500 bg-amber-500/15 text-amber-700 shadow-sm'
                      : 'border-[#F5B942] bg-[#F5B942]/12 text-[#F5B942] shadow-[0_0_24px_rgba(245,185,66,0.2)]'
                    : isDay
                    ? 'border-slate-900/12 bg-white/70 text-slate-600 hover:border-slate-900/25'
                    : 'border-white/10 bg-[#0B0E17] text-[#8B94AD] hover:border-white/25'
                }`}
              >
                <span className="font-display text-sm uppercase">{diff}</span>
                <span className={`text-[10px] font-mono font-normal mt-1 ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
                  {diff === 'easy' ? '0.8x Pace' : diff === 'normal' ? 'Adaptive 1x' : '1.07x Pace'}
                </span>
              </button>
            ))}
          </div>
        </div>

        {/* Graphics Quality Settings */}
        <div className="glass-panel rounded-3xl p-6 flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-extrabold text-[#FF4D3D] flex items-center gap-2">
              <Monitor className="w-5 h-5" />
              <span>RENDER &amp; GRAPHICS QUALITY</span>
            </h2>
            <button
              type="button"
              onClick={() => updateField('graphicsQuality', deviceRec.quality)}
              className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-all ${
                isDay
                  ? 'border-sky-500/30 bg-sky-500/10 text-sky-700 hover:bg-sky-500/20'
                  : 'border-[#38BDF8]/35 bg-[#38BDF8]/10 text-[#38BDF8] hover:bg-[#38BDF8]/20'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Auto-Detect ({deviceRec.quality.toUpperCase()})</span>
            </button>
          </div>

          <p className={`text-xs font-mono ${isDay ? 'text-slate-600' : 'text-[#8B94AD]'}`}>
            {deviceRec.reason}
          </p>

          <div className="grid grid-cols-3 gap-3">
            {(['low', 'medium', 'high'] as GraphicsQuality[]).map((qual) => (
              <button
                key={qual}
                onClick={() => updateField('graphicsQuality', qual)}
                className={`p-4 rounded-2xl border flex flex-col items-center justify-center font-extrabold capitalize transition-all cursor-pointer ${
                  current.graphicsQuality === qual
                    ? 'border-[#FF4D3D] bg-[#FF4D3D]/12 text-[#FF4D3D] shadow-[0_0_24px_rgba(255,77,61,0.2)]'
                    : isDay
                    ? 'border-slate-900/12 bg-white/70 text-slate-600 hover:border-slate-900/25'
                    : 'border-white/10 bg-[#0B0E17] text-[#8B94AD] hover:border-white/25'
                }`}
              >
                <span className="font-display text-sm uppercase">{qual}</span>
                <span className={`text-[10px] font-mono font-normal mt-1 flex items-center gap-1 ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
                  <Cpu className="w-3 h-3" />
                  {qual === 'low' ? '10K LOD • 60 FPS' : qual === 'medium' ? '35K Balanced' : 'Mirror + Ultra'}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
