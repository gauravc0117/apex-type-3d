import React from 'react';
import {
  BookOpen,
  Flag,
  Gauge,
  LayoutGrid,
  Moon,
  Move3d,
  SlidersHorizontal,
  Sun,
  Trophy,
  User,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { GameSettings, PlayerProfile, Screen, Vehicle } from '../types/game';
import { VEHICLES } from '../data/vehicles';
import { getGrammarPackById } from '../data/words';
import { HeroShowroom } from '../components/3d/HeroShowroom';
import { getCarThumbnailsMap } from '../components/3d/carThumbnails';
import { AvatarBadge } from '../components/ui/AvatarBadge';
import { BrandLogo } from '../components/ui/BrandLogo';
import { audio } from '../utils/audio';

interface HomeScreenProps {
  selectedVehicle: Vehicle;
  profile: PlayerProfile;
  settings: GameSettings;
  onUpdateSettings: (settings: GameSettings) => void;
  onNavigate: (screen: Screen) => void;
}

const BODY_LABELS: Record<Vehicle['bodyStyle'], string> = {
  sedan: 'SEDAN',
  supercar: 'SUPERCAR',
  muscle: 'V8 MUSCLE',
  drift: 'DRIFT COUPE',
  gt: 'GT ENDURANCE',
  buggy: 'RALLY SUV',
  cyber: 'HYPERCAR',
  ev: 'ELECTRIC GT',
  speedster: 'SPEEDSTER',
  formula: 'FORMULA F1',
  suv: 'LUXURY SUV',
};

export const HomeScreen: React.FC<HomeScreenProps> = ({
  selectedVehicle,
  profile,
  settings,
  onUpdateSettings,
  onNavigate,
}) => {
  const isDay = settings.themeMode === 'day';

  const handleNav = (screen: Screen) => {
    audio.playClick();
    onNavigate(screen);
  };

  const toggleMute = () => {
    const next = { ...settings, muted: !settings.muted };
    onUpdateSettings(next);
    if (!next.muted) audio.playClick();
  };

  const toggleTheme = () => {
    audio.playClick();
    onUpdateSettings({
      ...settings,
      themeMode: isDay ? 'night' : 'day',
    });
  };

  const cycleDifficulty = () => {
    audio.playClick();
    const order: GameSettings['difficulty'][] = ['easy', 'normal', 'hard'];
    const nextDiff = order[(order.indexOf(settings.difficulty) + 1) % order.length];
    onUpdateSettings({ ...settings, difficulty: nextDiff });
  };

  const thumbnails = React.useMemo(() => getCarThumbnailsMap([selectedVehicle]), [selectedVehicle]);
  const activeGrammar = getGrammarPackById(settings.grammarCategory);
  const speedPct = Math.min(100, Math.round((selectedVehicle.topSpeed / 150) * 100));
  const accelPct = Math.min(100, Math.round((selectedVehicle.acceleration / 140) * 100));

  return (
    <div
      className={`relative w-full min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden select-none flex flex-col justify-between ${
        isDay ? 'bg-[#8ec5fc] text-slate-900' : 'bg-[#03050d] text-[#F4F6FB]'
      }`}
    >
      {/* Full-bleed City Race Showroom (Night or Day) */}
      <div className="fixed inset-0 z-0">
        <HeroShowroom
          vehicle={selectedVehicle}
          autoRotate={true}
          graphicsQuality={settings.graphicsQuality}
          themeMode={settings.themeMode}
        />
      </div>

      {/* Edge readability gradient tailored for Night vs Day sky */}
      <div
        className="pointer-events-none fixed inset-0 z-10"
        style={{
          background: isDay
            ? 'linear-gradient(180deg, rgba(219,234,254,0.58) 0%, rgba(219,234,254,0.12) 26%, rgba(219,234,254,0.0) 52%, rgba(15,23,42,0.08) 76%, rgba(15,23,42,0.34) 100%)'
            : 'linear-gradient(180deg, rgba(3,5,13,0.88) 0%, rgba(3,5,13,0.42) 25%, rgba(3,5,13,0.0) 48%, rgba(3,5,13,0.18) 72%, rgba(3,5,13,0.92) 100%)',
        }}
        aria-hidden="true"
      />
      {!isDay && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background: 'radial-gradient(ellipse at 50% 56%, transparent 40%, rgba(3,5,13,0.62) 100%)',
          }}
          aria-hidden="true"
        />
      )}

      {/* ---------- Top Navigation & Driver Telemetry Header ---------- */}
      <header className="pointer-events-none relative z-20 w-full max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 pt-3.5 sm:pt-4">
        {/* Driver Profile Quick Pill */}
        <button
          onClick={() => handleNav('profile')}
          className="pointer-events-auto glass-panel btn-hover flex items-center gap-3 px-4 py-2 rounded-full cursor-pointer group"
        >
          <AvatarBadge
            avatar={profile.avatar}
            alt={profile.name}
            className={`w-8 h-8 rounded-full border ${
              isDay ? 'border-slate-900/20 shadow-sm' : 'border-white/25 shadow-[0_0_12px_rgba(255,77,61,0.35)]'
            }`}
          />
          <div className="flex flex-col text-left leading-tight">
            <span
              className={`font-tech text-sm font-bold tracking-wide transition-colors ${
                isDay ? 'text-slate-900 group-hover:text-sky-600' : 'text-white group-hover:text-[#38BDF8]'
              }`}
            >
              {profile.name}
            </span>
            <span className={`text-[10px] font-mono ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>
              BEST <strong className={isDay ? 'text-amber-600' : 'text-[#F5B942]'}>{profile.bestWPM} WPM</strong> •{' '}
              {profile.racesWon} WINS
            </span>
          </div>
        </button>

        {/* Nav Actions + Day/Night Switch + Mute */}
        <nav className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => handleNav('cars')}
            className={`glass-panel btn-hover flex items-center gap-2 px-4 py-2 rounded-xl font-tech text-sm font-bold tracking-wide cursor-pointer ${
              isDay
                ? 'text-slate-900 border-sky-500/40 hover:border-sky-600 shadow-[0_6px_18px_rgba(2,132,199,0.16)]'
                : 'text-white border-[#38BDF8]/45 hover:border-[#38BDF8] shadow-[0_0_18px_rgba(56,189,248,0.18)]'
            }`}
          >
            <LayoutGrid className={`w-4 h-4 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
            <span>Cars</span>
            <span
              className={`text-[10px] font-mono font-black px-1.5 py-0.2 rounded-full ${
                isDay ? 'bg-sky-500/20 text-sky-700' : 'bg-[#38BDF8]/20 text-[#38BDF8]'
              }`}
            >
              {VEHICLES.length}
            </span>
          </button>

          <button
            onClick={() => handleNav('grammar')}
            className={`glass-panel btn-hover flex items-center gap-2 px-3.5 py-2 rounded-xl font-tech text-sm font-bold tracking-wide cursor-pointer ${
              isDay
                ? 'text-slate-900 border-emerald-500/40 hover:border-emerald-600 shadow-[0_6px_18px_rgba(16,185,129,0.14)]'
                : 'text-white border-emerald-400/40 hover:border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.16)]'
            }`}
            title={`Active Grammar Pack: ${activeGrammar.name}`}
          >
            <BookOpen className={`w-4 h-4 ${isDay ? 'text-emerald-600' : 'text-emerald-400'}`} />
            <span>Grammar</span>
            <span
              className={`text-[10px] font-mono font-black px-1.5 py-0.2 rounded-full ${
                isDay ? 'bg-emerald-500/20 text-emerald-700' : 'bg-emerald-400/20 text-emerald-300'
              }`}
            >
              {activeGrammar.shortLabel}
            </span>
          </button>

          <button
            onClick={() => handleNav('profile')}
            className={`glass-panel btn-hover flex items-center gap-2 px-3.5 py-2 rounded-xl font-tech text-sm font-bold tracking-wide cursor-pointer ${
              isDay ? 'text-slate-800 hover:border-amber-500/60' : 'text-[#E2E8F0] hover:border-[#F5B942]/60'
            }`}
          >
            <Trophy className={`w-4 h-4 ${isDay ? 'text-amber-500' : 'text-[#F5B942]'}`} />
            <span>Profile</span>
          </button>

          <button
            onClick={() => handleNav('settings')}
            className={`glass-panel btn-hover flex items-center gap-2 px-3.5 py-2 rounded-xl font-tech text-sm font-bold tracking-wide cursor-pointer ${
              isDay ? 'text-slate-800 hover:border-sky-500/60' : 'text-[#E2E8F0] hover:border-[#38BDF8]/60'
            }`}
          >
            <SlidersHorizontal className={`w-4 h-4 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
            <span className="hidden sm:inline">Settings</span>
          </button>

          {/* Day / Night Mode Toggle */}
          <button
            onClick={toggleTheme}
            aria-label={isDay ? 'Switch to Night Mode' : 'Switch to Day Mode'}
            title={isDay ? 'Switch to Night Mode' : 'Switch to Day Mode'}
            className={`glass-panel btn-hover flex items-center gap-1.5 px-3 py-2 rounded-xl font-mono text-xs font-bold cursor-pointer ${
              isDay
                ? 'text-amber-600 border-amber-500/40 hover:border-amber-600'
                : 'text-[#F5B942] border-[#F5B942]/35 hover:border-[#F5B942]'
            }`}
          >
            {isDay ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4 text-[#38BDF8]" />}
            <span className="hidden md:inline">{isDay ? 'DAY' : 'NIGHT'}</span>
          </button>

          <button
            onClick={toggleMute}
            aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
            className={`glass-panel btn-hover p-2 rounded-xl cursor-pointer ${
              isDay ? 'text-slate-800 hover:border-red-500/50' : 'text-[#E2E8F0] hover:border-[#38BDF8]/60'
            }`}
            title={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
          >
            {settings.muted ? (
              <VolumeX className="w-4 h-4 text-[#FF4D3D]" />
            ) : (
              <Volume2 className={`w-4 h-4 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
            )}
          </button>
        </nav>
      </header>

      {/* ---------- Upper Hero Title + Emblem Lockup ---------- */}
      <div className="pointer-events-none relative z-20 w-full max-w-5xl mx-auto flex flex-col items-center text-center px-4 pt-1">
        <div
          className={`inline-flex items-center gap-2 backdrop-blur-md px-3.5 py-1 rounded-full text-[10px] sm:text-[11px] font-mono font-bold uppercase tracking-[0.26em] mb-2 border ${
            isDay
              ? 'bg-white/75 border-sky-500/35 text-sky-700 shadow-sm'
              : 'bg-[#070b18]/75 border-[#38BDF8]/30 text-[#BAE6FD] shadow-[0_0_20px_rgba(56,189,248,0.18)]'
          }`}
        >
          <span className={`w-2 h-2 rounded-full animate-pulse ${isDay ? 'bg-amber-500' : 'bg-[#38BDF8]'}`} />
          <span>{isDay ? 'Sunlit City • 5-Lane 3D Grand Prix' : 'Midnight City • 5-Lane 3D Grand Prix'}</span>
        </div>

        <div className="flex items-center justify-center gap-3.5 sm:gap-5">
          <BrandLogo size="lg" />

          <h1 className="font-display italic font-black tracking-tight leading-[0.94] text-[2.45rem] sm:text-[3.8rem] lg:text-[4.35rem] uppercase">
            <span
              className={`text-transparent bg-clip-text ${
                isDay
                  ? 'bg-gradient-to-b from-slate-900 via-slate-800 to-slate-600'
                  : 'bg-gradient-to-b from-white via-[#E2E8F0] to-[#94A3B8]'
              }`}
              style={{
                filter: isDay
                  ? 'drop-shadow(0 4px 14px rgba(255,255,255,0.65))'
                  : 'drop-shadow(0 6px 24px rgba(0,0,0,0.85))',
              }}
            >
              APEX{' '}
            </span>
            <span
              className="text-transparent bg-clip-text bg-gradient-to-b from-[#FF7B61] via-[#FF4D3D] to-[#C81E1E]"
              style={{
                filter: isDay
                  ? 'drop-shadow(0 4px 16px rgba(255,77,61,0.3))'
                  : 'drop-shadow(0 0 24px rgba(255,77,61,0.45))',
              }}
            >
              TYPE
            </span>
          </h1>
        </div>

        <p
          className={`font-tech font-semibold tracking-wide text-sm sm:text-base max-w-xl mt-2 px-4 py-1 rounded-full backdrop-blur-sm border ${
            isDay
              ? 'bg-white/75 border-slate-900/10 text-slate-800 shadow-sm'
              : 'bg-[#040711]/55 border-white/8 text-[#E2E8F0] drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]'
          }`}
        >
          Type at full throttle to outrun <span className={isDay ? 'text-amber-600 font-bold' : 'text-[#F5B942]'}>Rex</span>,{' '}
          <span className={isDay ? 'text-sky-600 font-bold' : 'text-[#38BDF8]'}>Vega</span>,{' '}
          <span className={isDay ? 'text-slate-900 font-bold' : 'text-white'}>Bolt</span> &amp;{' '}
          <span className={isDay ? 'text-purple-600 font-bold' : 'text-[#C084FC]'}>Nova</span> through the{' '}
          {isDay ? 'sunlit city' : 'night city'}.
        </p>
      </div>

      {/* ---------- Center Open 3D Stage Band ---------- */}
      <div className="pointer-events-none relative z-20 flex-1 min-h-[240px] sm:min-h-[290px] flex items-end justify-center pb-2">
        <div
          className={`inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-[0.22em] backdrop-blur-md border px-3.5 py-1 rounded-full shadow-lg ${
            isDay
              ? 'bg-white/75 border-slate-900/12 text-slate-700'
              : 'bg-[#040711]/70 border-white/12 text-[#CBD5E1]'
          }`}
        >
          <Move3d className={`w-3.5 h-3.5 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
          <span>Drag stage to inspect 360°</span>
        </div>
      </div>

      {/* ---------- Bottom Command Dock ---------- */}
      <footer className="pointer-events-none relative z-20 w-full max-w-6xl mx-auto px-4 sm:px-8 pb-4 sm:pb-5">
        <div className="flex flex-col md:flex-row items-stretch md:items-end justify-between gap-3.5">
          {/* Active Machine Telemetry Card */}
          <div className="pointer-events-auto glass-panel rounded-2xl p-3.5 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-4 md:min-w-[440px]">
            <div className="flex items-center gap-3.5">
              <div
                className="w-16 h-11 rounded-xl border border-white/20 shadow-lg flex items-center justify-center shrink-0 p-1 overflow-hidden"
                style={{
                  background: isDay
                    ? `radial-gradient(circle at 50% 65%, ${selectedVehicle.primaryColor}35, #e2e8f0 85%)`
                    : `radial-gradient(circle at 50% 65%, ${selectedVehicle.primaryColor}35, #060913 85%)`,
                }}
              >
                <img
                  src={thumbnails[selectedVehicle.id]}
                  alt={selectedVehicle.name}
                  className="w-full h-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]"
                />
              </div>
              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-mono font-bold uppercase tracking-widest ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`}>
                    {BODY_LABELS[selectedVehicle.bodyStyle]}
                  </span>
                  <span
                    className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded border ${
                      isDay
                        ? 'text-amber-700 bg-amber-500/15 border-amber-500/35'
                        : 'text-[#F5B942] bg-[#F5B942]/12 border-[#F5B942]/35'
                    }`}
                  >
                    {selectedVehicle.boostMultiplier}x BOOST
                  </span>
                </div>
                <span className={`font-display font-extrabold text-base sm:text-lg tracking-tight ${isDay ? 'text-slate-900' : 'text-white'}`}>
                  {selectedVehicle.name}
                </span>
              </div>
            </div>

            <div className={`hidden sm:block h-10 w-px ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`} />

            <div className="flex-1 w-full sm:w-auto flex flex-col gap-1.5 min-w-[140px]">
              <div className="flex items-center gap-2 text-[10px] font-mono">
                <span className={`w-9 ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>SPD</span>
                <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`}>
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FF4D3D] to-[#F5B942]"
                    style={{ width: `${speedPct}%` }}
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 text-[10px] font-mono">
                <span className={`w-9 ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>ACL</span>
                <div className={`flex-1 h-1.5 rounded-full overflow-hidden ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`}>
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#38BDF8] to-[#818CF8]"
                    style={{ width: `${accelPct}%` }}
                  />
                </div>
              </div>
            </div>

            <button
              onClick={() => handleNav('cars')}
              className={`font-tech text-sm font-bold tracking-wide transition-colors whitespace-nowrap cursor-pointer self-end sm:self-center ${
                isDay ? 'text-sky-600 hover:text-slate-900' : 'text-[#38BDF8] hover:text-white'
              }`}
            >
              All {VEHICLES.length} Cars →
            </button>
          </div>

          {/* Primary Play Action Cluster */}
          <div className="pointer-events-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <button
              onClick={cycleDifficulty}
              className="glass-panel btn-hover px-3.5 py-3.5 rounded-2xl flex items-center justify-center gap-2 cursor-pointer hover:border-[#F5B942]/60"
              title="Click to cycle AI pace difficulty"
            >
              <Gauge className={`w-4 h-4 ${isDay ? 'text-amber-500' : 'text-[#F5B942]'}`} />
              <div className="flex flex-col text-left leading-tight">
                <span className={`text-[9px] font-mono uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-[#94A3B8]'}`}>
                  AI Pace
                </span>
                <span className={`font-display text-xs font-black uppercase ${isDay ? 'text-slate-900' : 'text-white'}`}>
                  {settings.difficulty}
                </span>
              </div>
            </button>

            <button
              onClick={() => handleNav('custom')}
              className={`glass-panel btn-hover px-5 py-3.5 rounded-2xl flex items-center justify-center gap-2 cursor-pointer border ${
                isDay
                  ? 'border-sky-500/45 hover:border-sky-600 text-slate-900'
                  : 'border-[#38BDF8]/45 hover:border-[#38BDF8] text-white shadow-[0_0_20px_rgba(56,189,248,0.16)]'
              }`}
            >
              <Users className={`w-4 h-4 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
              <span className="font-display font-extrabold text-sm tracking-wide">CUSTOM RACE</span>
            </button>

            <button
              onClick={() => handleNav('race')}
              className="cta-shimmer btn-hover bg-gradient-to-r from-[#FF5A3D] via-[#FF3D2E] to-[#D91B1B] text-white font-display font-black text-base sm:text-lg px-7 py-3.5 rounded-2xl shadow-[0_12px_36px_rgba(255,61,46,0.42),inset_0_1px_0_rgba(255,255,255,0.4)] flex items-center justify-center gap-2.5 cursor-pointer tracking-wider"
            >
              <Flag className="w-5 h-5 fill-white/20" />
              <span>SOLO RACE</span>
              <Zap className="w-4 h-4 text-[#F5B942] fill-[#F5B942]" />
            </button>
          </div>
        </div>

        {/* Crisp Legible Status Strip */}
        <div className="hidden lg:flex items-center justify-center mt-2.5">
          <div
            className={`inline-flex items-center gap-4 px-4 py-1 rounded-full backdrop-blur-sm border text-[11px] font-mono ${
              isDay
                ? 'bg-white/75 border-slate-900/10 text-slate-700'
                : 'bg-[#040711]/65 border-white/10 text-[#CBD5E1]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <User className={`w-3.5 h-3.5 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
              {profile.racesPlayed} Races Completed
            </span>
            <span className={isDay ? 'text-slate-400' : 'text-white/25'}>•</span>
            <span>
              Fleet: <strong className={isDay ? 'text-slate-900' : 'text-white'}>{profile.unlockedVehicles.length}</strong> /{' '}
              {VEHICLES.length} Cars Unlocked
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
};
