import React from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronRight,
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

const PACE_CONFIG: Record<
  GameSettings['difficulty'],
  { bars: number; accent: string; dayAccent: string; barColor: string }
> = {
  easy: {
    bars: 1,
    accent: 'text-emerald-400 border-emerald-400/35 hover:border-emerald-400',
    dayAccent: 'text-emerald-700 border-emerald-500/35 hover:border-emerald-600',
    barColor: 'bg-emerald-400',
  },
  normal: {
    bars: 2,
    accent: 'text-[#F5B942] border-[#F5B942]/35 hover:border-[#F5B942]',
    dayAccent: 'text-amber-700 border-amber-500/40 hover:border-amber-600',
    barColor: 'bg-[#F5B942]',
  },
  hard: {
    bars: 3,
    accent: 'text-[#FF4D3D] border-[#FF4D3D]/45 hover:border-[#FF4D3D]',
    dayAccent: 'text-red-600 border-red-500/45 hover:border-red-600',
    barColor: 'bg-[#FF4D3D]',
  },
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
  const paceMeta = PACE_CONFIG[settings.difficulty];

  const telemetryStats = [
    {
      label: 'SPD',
      pct: Math.min(100, Math.round((selectedVehicle.topSpeed / 150) * 100)),
      gradient: 'from-[#FF4D3D] to-[#F5B942]',
    },
    {
      label: 'ACL',
      pct: Math.min(100, Math.round((selectedVehicle.acceleration / 140) * 100)),
      gradient: 'from-[#38BDF8] to-[#818CF8]',
    },
    {
      label: 'HDL',
      pct: Math.min(100, Math.round((selectedVehicle.handling / 140) * 100)),
      gradient: 'from-[#10B981] to-[#34D399]',
    },
  ];

  const navItems: Array<{
    key: string;
    label: string;
    hideLabelOnMobile?: boolean;
    badge?: string | number;
    title?: string;
    onClick: () => void;
    buttonStyle: string;
    badgeStyle?: string;
    icon: React.ReactNode;
  }> = [
    {
      key: 'cars',
      label: 'Cars',
      badge: VEHICLES.length,
      title: 'Open 3D Garage & Car Collection',
      onClick: () => handleNav('cars'),
      buttonStyle: isDay
        ? 'text-slate-900 border-sky-500/40 hover:border-sky-600 shadow-[0_6px_18px_rgba(2,132,199,0.16)]'
        : 'text-white border-[#38BDF8]/45 hover:border-[#38BDF8] shadow-[0_0_20px_rgba(56,189,248,0.18)]',
      badgeStyle: isDay
        ? 'bg-sky-500/20 text-sky-700'
        : 'bg-[#38BDF8]/20 text-[#38BDF8]',
      icon: (
        <LayoutGrid
          className={`w-4 h-4 transition-transform duration-300 group-hover:scale-110 group-hover:rotate-6 ${
            isDay ? 'text-sky-600' : 'text-[#38BDF8]'
          }`}
        />
      ),
    },
    {
      key: 'grammar',
      label: 'Grammar',
      badge: activeGrammar.shortLabel,
      title: `Active Grammar Pack: ${activeGrammar.name}`,
      onClick: () => handleNav('grammar'),
      buttonStyle: isDay
        ? 'text-slate-900 border-emerald-500/40 hover:border-emerald-600 shadow-[0_6px_18px_rgba(16,185,129,0.14)]'
        : 'text-white border-emerald-400/40 hover:border-emerald-400 shadow-[0_0_18px_rgba(16,185,129,0.16)]',
      badgeStyle: isDay
        ? 'bg-emerald-500/20 text-emerald-700'
        : 'bg-emerald-400/20 text-emerald-300',
      icon: (
        <BookOpen
          className={`w-4 h-4 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 ${
            isDay ? 'text-emerald-600' : 'text-emerald-400'
          }`}
        />
      ),
    },
    {
      key: 'profile',
      label: 'Profile',
      title: 'Driver Stats & Achievements',
      onClick: () => handleNav('profile'),
      buttonStyle: isDay
        ? 'text-slate-800 hover:border-amber-500/65'
        : 'text-[#E2E8F0] hover:border-[#F5B942]/65 hover:shadow-[0_0_18px_rgba(245,185,66,0.15)]',
      icon: (
        <Trophy
          className={`w-4 h-4 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110 ${
            isDay ? 'text-amber-500' : 'text-[#F5B942]'
          }`}
        />
      ),
    },
    {
      key: 'settings',
      label: 'Settings',
      hideLabelOnMobile: true,
      title: 'Audio, Graphics & Gameplay Settings',
      onClick: () => handleNav('settings'),
      buttonStyle: isDay
        ? 'text-slate-800 hover:border-sky-500/65'
        : 'text-[#E2E8F0] hover:border-[#38BDF8]/65',
      icon: (
        <SlidersHorizontal
          className={`w-4 h-4 transition-transform duration-300 group-hover:rotate-90 ${
            isDay ? 'text-sky-600' : 'text-[#38BDF8]'
          }`}
        />
      ),
    },
  ];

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
            ? 'linear-gradient(180deg, rgba(219,234,254,0.62) 0%, rgba(219,234,254,0.12) 24%, rgba(219,234,254,0.0) 50%, rgba(15,23,42,0.08) 74%, rgba(15,23,42,0.38) 100%)'
            : 'linear-gradient(180deg, rgba(3,5,13,0.9) 0%, rgba(3,5,13,0.4) 24%, rgba(3,5,13,0.0) 48%, rgba(3,5,13,0.16) 70%, rgba(3,5,13,0.94) 100%)',
        }}
        aria-hidden="true"
      />
      {!isDay && (
        <div
          className="pointer-events-none fixed inset-0 z-10"
          style={{
            background: 'radial-gradient(ellipse at 50% 54%, transparent 38%, rgba(3,5,13,0.64) 100%)',
          }}
          aria-hidden="true"
        />
      )}

      {/* Subtle Racing Perimeter Hairlines */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-20 h-[2px] bg-gradient-to-r from-transparent via-[#FF4D3D]/55 to-transparent" />

      {/* ---------- Top Navigation & Driver Telemetry Header ---------- */}
      <header className="animate-slideDown pointer-events-none relative z-20 w-full max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3 px-4 sm:px-8 pt-3.5 sm:pt-4">
        {/* Driver Profile Quick Pill */}
        <button
          onClick={() => handleNav('profile')}
          className={`pointer-events-auto glass-panel btn-shine group flex items-center gap-3 pl-2.5 pr-4 py-1.5 rounded-full cursor-pointer border ${
            isDay
              ? 'border-slate-900/12 hover:border-sky-500/60'
              : 'border-white/12 hover:border-[#FF4D3D]/55 hover:shadow-[0_0_24px_rgba(255,77,61,0.22)]'
          }`}
        >
          <div className="relative">
            <AvatarBadge
              avatar={profile.avatar}
              alt={profile.name}
              className={`w-9 h-9 rounded-full border-2 transition-transform duration-300 group-hover:scale-105 ${
                isDay
                  ? 'border-sky-500/45 shadow-sm'
                  : 'border-[#FF4D3D]/60 shadow-[0_0_14px_rgba(255,77,61,0.38)]'
              }`}
            />
            <span
              className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-[#080d1a]"
              aria-hidden="true"
            />
          </div>
          <div className="flex flex-col text-left leading-tight">
            <span
              className={`font-tech text-sm font-bold tracking-wide transition-colors ${
                isDay ? 'text-slate-900 group-hover:text-sky-600' : 'text-white group-hover:text-[#FF7B61]'
              }`}
            >
              {profile.name}
            </span>
            <span className={`text-[10px] font-mono ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>
              BEST <strong className={isDay ? 'text-amber-600' : 'text-[#F5B942]'}>{profile.bestWPM} WPM</strong> •{' '}
              {profile.racesWon} WINS
            </span>
          </div>
          <ChevronRight
            className={`w-3.5 h-3.5 opacity-60 transition-transform duration-300 group-hover:translate-x-0.5 group-hover:opacity-100 ${
              isDay ? 'text-slate-700' : 'text-[#94A3B8]'
            }`}
          />
        </button>

        {/* Nav Actions + Day/Night Switch + Animated Audio Equalizer */}
        <nav className="pointer-events-auto flex items-center gap-2">
          {navItems.map((item) => (
            <button
              key={item.key}
              onClick={item.onClick}
              title={item.title}
              className={`glass-panel btn-shine nav-laser group flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-xl font-tech text-sm font-bold tracking-wide cursor-pointer ${item.buttonStyle}`}
            >
              {item.icon}
              <span className={item.hideLabelOnMobile ? 'hidden sm:inline' : ''}>{item.label}</span>
              {item.badge !== undefined && (
                <span
                  className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded-full transition-transform duration-300 group-hover:scale-105 ${item.badgeStyle}`}
                >
                  {item.badge}
                </span>
              )}
            </button>
          ))}

          {/* Day / Night Mode Toggle */}
          <button
            onClick={toggleTheme}
            aria-label={isDay ? 'Switch to Night Mode' : 'Switch to Day Mode'}
            title={isDay ? 'Switch to Night Mode' : 'Switch to Day Mode'}
            className={`glass-panel btn-shine nav-laser group flex items-center gap-1.5 px-3 py-2 rounded-xl font-mono text-xs font-bold cursor-pointer ${
              isDay
                ? 'text-amber-600 border-amber-500/40 hover:border-amber-600'
                : 'text-[#F5B942] border-[#F5B942]/35 hover:border-[#F5B942]'
            }`}
          >
            {isDay ? (
              <Sun className="w-4 h-4 transition-transform duration-500 group-hover:rotate-90" />
            ) : (
              <Moon className="w-4 h-4 text-[#38BDF8] transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110" />
            )}
            <span className="hidden md:inline">{isDay ? 'DAY' : 'NIGHT'}</span>
          </button>

          {/* Animated Audio Equalizer Toggle */}
          <button
            onClick={toggleMute}
            aria-label={settings.muted ? 'Unmute audio' : 'Mute audio'}
            title={settings.muted ? 'Unmute Audio' : 'Mute Audio'}
            className={`glass-panel btn-shine group w-9 h-9 rounded-xl flex items-center justify-center cursor-pointer ${
              isDay ? 'text-slate-800 hover:border-red-500/50' : 'text-[#E2E8F0] hover:border-[#38BDF8]/60'
            }`}
          >
            {settings.muted ? (
              <VolumeX className="w-4 h-4 text-[#FF4D3D] transition-transform duration-200 group-hover:scale-110" />
            ) : (
              <span className="flex items-end gap-[2.5px] h-3.5" aria-hidden="true">
                <span className={`w-[2.5px] h-full rounded-full eq-bar-1 ${isDay ? 'bg-sky-600' : 'bg-[#38BDF8]'}`} />
                <span className={`w-[2.5px] h-full rounded-full eq-bar-2 ${isDay ? 'bg-amber-500' : 'bg-[#FF4D3D]'}`} />
                <span className={`w-[2.5px] h-full rounded-full eq-bar-3 ${isDay ? 'bg-sky-600' : 'bg-[#F5B942]'}`} />
              </span>
            )}
          </button>
        </nav>
      </header>

      {/* ---------- Compact Upper Hero Lockup (Gives 3D Car Wide-Open Breathing Room) ---------- */}
      <div className="animate-slideUp-d1 pointer-events-none relative z-20 w-full max-w-4xl mx-auto flex flex-col items-center text-center px-4 pt-1">
        <div
          className={`inline-flex items-center gap-2 backdrop-blur-md px-3.5 py-1 rounded-full text-[10px] sm:text-[11px] font-mono font-bold uppercase tracking-[0.24em] mb-1.5 border ${
            isDay
              ? 'bg-white/80 border-sky-500/35 text-sky-700 shadow-sm'
              : 'bg-[#070b18]/78 border-[#FF4D3D]/35 text-[#E2E8F0] shadow-[0_0_24px_rgba(255,77,61,0.16)]'
          }`}
        >
          <span className="relative flex h-2 w-2">
            <span
              className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                isDay ? 'bg-amber-500' : 'bg-[#FF4D3D]'
              }`}
            />
            <span
              className={`relative inline-flex rounded-full h-2 w-2 ${
                isDay ? 'bg-amber-500' : 'bg-[#FF4D3D]'
              }`}
            />
          </span>
          <span>{isDay ? 'Daylight Circuit • 5-Lane 3D Grand Prix' : 'Midnight Circuit • 5-Lane 3D Grand Prix'}</span>
        </div>

        <div className="flex items-center justify-center gap-3.5 sm:gap-5">
          <div className="transition-transform duration-300 hover:scale-105 pointer-events-auto">
            <BrandLogo size="lg" />
          </div>

          <div className="flex flex-col items-start text-left">
            <h1 className="font-display italic font-black tracking-tight leading-[0.92] text-[2.35rem] sm:text-[3.55rem] lg:text-[4.15rem] uppercase">
              <span
                className={`text-transparent bg-clip-text ${
                  isDay
                    ? 'bg-gradient-to-b from-slate-900 via-slate-800 to-slate-600'
                    : 'bg-gradient-to-b from-white via-[#E2E8F0] to-[#94A3B8]'
                }`}
                style={{
                  filter: isDay
                    ? 'drop-shadow(0 4px 14px rgba(255,255,255,0.7))'
                    : 'drop-shadow(0 6px 24px rgba(0,0,0,0.85))',
                }}
              >
                APEX{' '}
              </span>
              <span
                className="text-transparent bg-clip-text bg-gradient-to-b from-[#FF7B61] via-[#FF4D3D] to-[#C81E1E]"
                style={{
                  filter: isDay
                    ? 'drop-shadow(0 4px 16px rgba(255,77,61,0.32))'
                    : 'drop-shadow(0 0 26px rgba(255,77,61,0.5))',
                }}
              >
                TYPE
              </span>
            </h1>
            <div
              className={`inline-flex items-center gap-2 mt-1.5 px-3 py-0.5 rounded-full backdrop-blur-sm border ${
                isDay
                  ? 'bg-white/80 border-slate-900/12 shadow-sm'
                  : 'bg-[#040711]/55 border-white/10'
              }`}
            >
              <span className="h-[2px] w-5 rounded-full bg-gradient-to-r from-[#FF4D3D] to-[#F5B942]" />
              <span
                className={`font-tech font-bold text-xs sm:text-sm tracking-wider uppercase ${
                  isDay ? 'text-slate-800' : 'text-[#CBD5E1]'
                }`}
              >
                Outrun <span className={isDay ? 'text-amber-700' : 'text-[#F5B942]'}>Rex</span>,{' '}
                <span className={isDay ? 'text-sky-700' : 'text-[#38BDF8]'}>Vega</span>,{' '}
                <span className={isDay ? 'text-slate-900' : 'text-white'}>Bolt</span> &amp;{' '}
                <span className={isDay ? 'text-purple-700' : 'text-[#C084FC]'}>Nova</span>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* ---------- Center Open 3D Stage Band ---------- */}
      <div className="pointer-events-none relative z-20 flex-1 min-h-[250px] sm:min-h-[300px] flex items-end justify-center pb-2.5">
        <div
          className={`animate-float-slow inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.22em] backdrop-blur-md border px-3.5 py-1 rounded-full shadow-lg ${
            isDay
              ? 'bg-white/78 border-slate-900/12 text-slate-700'
              : 'bg-[#040711]/72 border-white/12 text-[#CBD5E1]'
          }`}
        >
          <Move3d className={`w-3.5 h-3.5 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
          <span>Drag stage to inspect 360°</span>
        </div>
      </div>

      {/* ---------- Bottom Command Dock ---------- */}
      <footer className="animate-slideUp-d2 pointer-events-none relative z-20 w-full max-w-7xl mx-auto px-4 sm:px-8 pb-4 sm:pb-5">
        <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3.5">
          {/* Active Machine Telemetry Dock */}
          <div
            className="pointer-events-auto glass-panel group relative overflow-hidden rounded-2xl p-3.5 sm:px-5 sm:py-3.5 flex flex-col sm:flex-row items-start sm:items-center gap-4 lg:min-w-[490px] transition-all duration-300 hover:border-white/25"
          >
            {/* Subtle top vehicle accent beam */}
            <div
              className="pointer-events-none absolute inset-x-6 top-0 h-[2px] rounded-full opacity-80"
              style={{
                background: `linear-gradient(90deg, transparent, ${selectedVehicle.primaryColor}, #F5B942, transparent)`,
              }}
            />

            <div className="flex items-center gap-3.5">
              <div
                className="w-18 h-12 rounded-xl border border-white/20 shadow-lg flex items-center justify-center shrink-0 p-1 overflow-hidden"
                style={{
                  background: isDay
                    ? `radial-gradient(circle at 50% 65%, ${selectedVehicle.primaryColor}38, #e2e8f0 85%)`
                    : `radial-gradient(circle at 50% 65%, ${selectedVehicle.primaryColor}38, #060913 85%)`,
                }}
              >
                <img
                  src={thumbnails[selectedVehicle.id]}
                  alt={selectedVehicle.name}
                  className="w-full h-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.48)] transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-2"
                />
              </div>

              <div className="flex flex-col">
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[10px] font-mono font-bold uppercase tracking-widest ${
                      isDay ? 'text-sky-600' : 'text-[#38BDF8]'
                    }`}
                  >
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
                <span
                  className={`font-display font-extrabold text-base sm:text-lg tracking-tight ${
                    isDay ? 'text-slate-900' : 'text-white'
                  }`}
                >
                  {selectedVehicle.name}
                </span>
              </div>
            </div>

            <div className={`hidden sm:block h-11 w-px ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`} />

            <div className="flex-1 w-full sm:w-auto flex flex-col gap-1.5 min-w-[140px]">
              {telemetryStats.map((stat) => (
                <div key={stat.label} className="flex items-center gap-2 text-[10px] font-mono">
                  <span className={`w-7 ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>{stat.label}</span>
                  <div
                    className={`flex-1 h-1.5 rounded-full overflow-hidden ${
                      isDay ? 'bg-slate-900/12' : 'bg-white/10'
                    }`}
                  >
                    <div
                      className={`telemetry-bar-fill h-full rounded-full bg-gradient-to-r ${stat.gradient}`}
                      style={{ width: `${stat.pct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <button
              onClick={() => handleNav('cars')}
              className={`btn-shine group/garage flex items-center gap-1.5 px-3.5 py-2 rounded-xl border font-tech text-sm font-bold tracking-wide whitespace-nowrap cursor-pointer self-end sm:self-center ${
                isDay
                  ? 'bg-sky-500/10 border-sky-500/30 text-sky-700 hover:bg-sky-500/20 hover:border-sky-600'
                  : 'bg-[#38BDF8]/10 border-[#38BDF8]/30 text-[#38BDF8] hover:bg-[#38BDF8]/20 hover:text-white hover:border-[#38BDF8]'
              }`}
            >
              <span>All {VEHICLES.length} Cars</span>
              <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover/garage:translate-x-1" />
            </button>
          </div>

          {/* Primary Play Action Cluster */}
          <div className="pointer-events-auto flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* Animated AI Pace Tachometer Selector */}
            <button
              onClick={cycleDifficulty}
              className={`glass-panel btn-shine group px-4 py-3 rounded-2xl flex items-center justify-center gap-2.5 cursor-pointer border ${
                isDay ? paceMeta.dayAccent : paceMeta.accent
              }`}
              title="Click to cycle AI pace difficulty"
            >
              <Gauge className="w-4 h-4 transition-transform duration-300 group-hover:rotate-45" />
              <div className="flex flex-col text-left leading-tight">
                <span className={`text-[9px] font-mono uppercase tracking-widest ${isDay ? 'text-slate-500' : 'text-[#94A3B8]'}`}>
                  AI Pace
                </span>
                <span className={`font-display text-xs font-black uppercase ${isDay ? 'text-slate-900' : 'text-white'}`}>
                  {settings.difficulty}
                </span>
              </div>
              <div className="flex items-end gap-1 h-4 pl-1" aria-hidden="true">
                {[1, 2, 3].map((idx) => {
                  const active = idx <= paceMeta.bars;
                  const barHeight = idx === 1 ? 'h-1.5' : idx === 2 ? 'h-2.5' : 'h-3.5';
                  return (
                    <span
                      key={idx}
                      className={`w-1 rounded-full transition-all duration-300 ${barHeight} ${
                        active
                          ? `${paceMeta.barColor} ${settings.difficulty === 'hard' && idx === 3 ? 'animate-pulse' : ''}`
                          : isDay
                          ? 'bg-slate-900/15'
                          : 'bg-white/15'
                      }`}
                    />
                  );
                })}
              </div>
            </button>

            {/* Multiplayer Custom Race CTA */}
            <button
              onClick={() => handleNav('custom')}
              className={`glass-panel btn-shine nav-laser group relative px-5 py-3 rounded-2xl flex items-center justify-center gap-2.5 cursor-pointer border ${
                isDay
                  ? 'border-sky-500/45 hover:border-sky-600 text-slate-900 hover:shadow-[0_10px_28px_rgba(2,132,199,0.22)]'
                  : 'border-[#38BDF8]/45 hover:border-[#38BDF8] text-white shadow-[0_0_22px_rgba(56,189,248,0.16)] hover:shadow-[0_0_30px_rgba(56,189,248,0.34)]'
              }`}
            >
              <Users
                className={`w-4 h-4 transition-transform duration-300 group-hover:scale-110 ${
                  isDay ? 'text-sky-600' : 'text-[#38BDF8]'
                }`}
              />
              <div className="flex flex-col text-left leading-tight">
                <span className="font-display font-extrabold text-sm tracking-wide">CUSTOM RACE</span>
                <span className={`text-[9px] font-mono uppercase tracking-widest ${isDay ? 'text-sky-700' : 'text-[#38BDF8]'}`}>
                  Multiplayer Room
                </span>
              </div>
            </button>

            {/* Primary Solo Race Hero Launch Button */}
            <button
              onClick={() => handleNav('race')}
              className="btn-launch-cta cta-shimmer group bg-gradient-to-r from-[#FF5A3D] via-[#FF3D2E] to-[#C81E1E] text-white font-display font-black px-7 py-3.5 rounded-2xl border border-white/25 flex items-center justify-center gap-3 cursor-pointer"
            >
              <Flag className="w-5 h-5 fill-white/20 transition-transform duration-300 group-hover:-rotate-12 group-hover:scale-110" />
              <div className="flex flex-col text-left leading-tight">
                <span className="text-base sm:text-lg tracking-wider">SOLO RACE</span>
                <span className="text-[9px] font-mono font-bold uppercase tracking-[0.2em] text-[#FFE8D6]">
                  5-Car Grid Launch
                </span>
              </div>
              <div className="flex items-center">
                <Zap className="w-4 h-4 text-[#F5B942] fill-[#F5B942] transition-transform duration-300 group-hover:scale-125 group-hover:rotate-12" />
                <ChevronRight className="w-4 h-4 -ml-0.5 text-white/90 transition-transform duration-300 group-hover:translate-x-1" />
              </div>
            </button>
          </div>
        </div>

        {/* Crisp Legible Status Strip */}
        <div className="hidden lg:flex items-center justify-center mt-2.5">
          <div
            className={`inline-flex items-center gap-4 px-4 py-1 rounded-full backdrop-blur-sm border text-[11px] font-mono ${
              isDay
                ? 'bg-white/80 border-slate-900/10 text-slate-700'
                : 'bg-[#040711]/70 border-white/10 text-[#CBD5E1]'
            }`}
          >
            <span className="flex items-center gap-1.5">
              <User className={`w-3.5 h-3.5 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
              {profile.racesPlayed} Races Completed
            </span>
            <span className={isDay ? 'text-slate-400' : 'text-white/25'}>•</span>
            <span>
              Grammar: <strong className={isDay ? 'text-emerald-700' : 'text-emerald-300'}>{activeGrammar.name}</strong>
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
