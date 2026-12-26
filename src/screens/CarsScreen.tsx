import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  CarFront,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Moon,
  Move3d,
  RotateCw,
  ShieldCheck,
  Sparkles,
  Sun,
  Unlock,
} from 'lucide-react';
import type { GraphicsQuality, PlayerProfile, ThemeMode, Vehicle } from '../types/game';
import { VEHICLES } from '../data/vehicles';
import { GarageShowroom } from '../components/3d/GarageShowroom';
import { getCarThumbnailsMap } from '../components/3d/carThumbnails';
import { preloadExternalCarModel } from '../components/3d/externalCarModels';
import { BrandLogo } from '../components/ui/BrandLogo';
import { audio } from '../utils/audio';

interface CarsScreenProps {
  profile: PlayerProfile;
  selectedVehicleId: string;
  graphicsQuality: GraphicsQuality;
  themeMode: ThemeMode;
  onToggleTheme: () => void;
  onSelectVehicle: (vehicleId: string) => void;
  onStartRace: () => void;
  onBack: () => void;
}

const CATEGORIES = ['All', ...Array.from(new Set(VEHICLES.map((v) => v.category)))];

export const CarsScreen: React.FC<CarsScreenProps> = ({
  profile,
  selectedVehicleId,
  graphicsQuality,
  themeMode,
  onToggleTheme,
  onSelectVehicle,
  onStartRace,
  onBack,
}) => {
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [previewId, setPreviewId] = useState<string>(selectedVehicleId);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const isDay = themeMode === 'day';

  const thumbnails = useMemo(() => getCarThumbnailsMap(VEHICLES), []);

  useEffect(() => {
    const idx = VEHICLES.findIndex((v) => v.id === previewId);
    if (idx < 0) return;
    const prev = VEHICLES[(idx - 1 + VEHICLES.length) % VEHICLES.length];
    const next = VEHICLES[(idx + 1) % VEHICLES.length];
    if (prev?.modelUrl) preloadExternalCarModel(prev.modelUrl, graphicsQuality);
    if (next?.modelUrl) preloadExternalCarModel(next.modelUrl, graphicsQuality);
  }, [previewId, graphicsQuality]);

  const filteredVehicles = useMemo(
    () =>
      activeCategory === 'All'
        ? VEHICLES
        : VEHICLES.filter((v) => v.category === activeCategory),
    [activeCategory],
  );

  const previewIndex = Math.max(
    0,
    VEHICLES.findIndex((v) => v.id === previewId),
  );
  const previewVehicle = VEHICLES[previewIndex] || VEHICLES[0];
  const isEquipped = selectedVehicleId === previewVehicle.id;

  const handleSelectCard = (vehicle: Vehicle) => {
    audio.playClick();
    audio.playCarRev(vehicle.bodyStyle);
    setPreviewId(vehicle.id);
    onSelectVehicle(vehicle.id);
  };

  const cyclePreview = (dir: -1 | 1) => {
    audio.playClick();
    const list = filteredVehicles.length > 0 ? filteredVehicles : VEHICLES;
    const currentIdx = Math.max(
      0,
      list.findIndex((v) => v.id === previewVehicle.id),
    );
    const nextVehicle = list[(currentIdx + dir + list.length) % list.length];
    if (nextVehicle) {
      audio.playCarRev(nextVehicle.bodyStyle);
      setPreviewId(nextVehicle.id);
      onSelectVehicle(nextVehicle.id);
    }
  };

  const statRows = [
    { label: 'Top Speed', value: previewVehicle.topSpeed, max: 150, color: 'from-[#FF4D3D] to-[#F5B942]' },
    { label: 'Acceleration', value: previewVehicle.acceleration, max: 140, color: 'from-[#38BDF8] to-[#818CF8]' },
    { label: 'Handling', value: previewVehicle.handling, max: 140, color: 'from-[#10B981] to-[#34D399]' },
  ];

  return (
    <div
      className={`relative w-full min-h-screen px-4 py-3.5 sm:px-6 sm:py-4 select-none carbon-grid ${
        isDay ? 'text-slate-900' : 'text-[#F4F6FB]'
      }`}
    >
      <div className="max-w-7xl mx-auto flex flex-col gap-3">
        {/* Compact Top Bar */}
        <div className="flex flex-wrap justify-between items-center gap-2.5">
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                audio.playClick();
                onBack();
              }}
              className={`glass-panel btn-hover font-bold px-3.5 py-2 rounded-xl flex items-center gap-2 cursor-pointer text-xs sm:text-sm ${
                isDay ? 'text-slate-900' : 'text-[#F4F6FB]'
              }`}
            >
              <ArrowLeft className="w-4 h-4 text-[#FF4D3D]" />
              <span>Back to Home</span>
            </button>

            <button
              onClick={onToggleTheme}
              className={`glass-panel btn-hover font-mono font-bold px-3 py-2 rounded-xl flex items-center gap-1.5 cursor-pointer text-xs ${
                isDay ? 'text-amber-600' : 'text-[#38BDF8]'
              }`}
              title={isDay ? 'Switch to Night Mode' : 'Switch to Day Mode'}
            >
              {isDay ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              <span>{isDay ? 'DAY' : 'NIGHT'}</span>
            </button>
          </div>

          <div className="flex items-center gap-3">
            <BrandLogo size="sm" isDay={isDay} onClick={onBack} />
            <span
              className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-black uppercase px-2.5 py-1 rounded-full border ${
                isDay
                  ? 'bg-emerald-500/15 border-emerald-600/30 text-emerald-700'
                  : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              }`}
            >
              <Unlock className="w-3 h-3" />
              {Math.max(profile.unlockedVehicles.length, VEHICLES.length)} / {VEHICLES.length} UNLOCKED
            </span>
            <h1
              className={`font-display text-lg sm:text-2xl font-black italic tracking-tight text-transparent bg-clip-text ${
                isDay
                  ? 'bg-gradient-to-r from-slate-900 via-sky-700 to-[#FF4D3D]'
                  : 'bg-gradient-to-r from-white via-[#38BDF8] to-[#FF4D3D]'
              }`}
            >
              CARS COLLECTION
            </h1>
          </div>
        </div>

        {/* Category Filter Chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {CATEGORIES.map((cat) => {
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                onClick={() => {
                  audio.playClick();
                  setActiveCategory(cat);
                  const firstInCat =
                    cat === 'All' ? VEHICLES[0] : VEHICLES.find((v) => v.category === cat);
                  if (firstInCat) {
                    setPreviewId(firstInCat.id);
                    onSelectVehicle(firstInCat.id);
                  }
                }}
                className={`px-3 py-1 rounded-full font-tech text-xs sm:text-sm font-bold whitespace-nowrap border transition-all cursor-pointer ${
                  active
                    ? isDay
                      ? 'bg-sky-500/20 border-sky-600 text-slate-900 shadow-sm'
                      : 'bg-[#38BDF8]/20 border-[#38BDF8] text-white shadow-[0_0_14px_rgba(56,189,248,0.25)]'
                    : isDay
                    ? 'bg-white/75 border-slate-900/12 text-slate-600 hover:border-slate-900/30 hover:text-slate-900'
                    : 'bg-[#090e1a] border-white/10 text-[#94A3B8] hover:border-white/30 hover:text-white'
                }`}
              >
                {cat === 'All' ? `All (${VEHICLES.length})` : cat}
              </button>
            );
          })}
        </div>

        {/* Balanced 3D Showroom + Spec Sheet Row */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div
            className={`lg:col-span-7 relative h-[275px] sm:h-[320px] rounded-3xl overflow-hidden border shadow-[0_20px_50px_rgba(0,0,0,0.35)] ${
              isDay ? 'border-slate-900/12 bg-[#9ec5f8]' : 'border-white/12 bg-[#03050d]'
            }`}
          >
            <GarageShowroom
              vehicle={previewVehicle}
              autoRotate={autoRotate}
              locked={false}
              graphicsQuality={graphicsQuality}
              themeMode={themeMode}
            />

            <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
              <span
                className={`glass-panel px-2.5 py-1 rounded-full text-[10px] font-mono font-bold flex items-center gap-1.5 ${
                  isDay ? 'text-slate-800' : 'text-[#E2E8F0]'
                }`}
              >
                <Move3d className={`w-3.5 h-3.5 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
                Drag to inspect • Scroll to zoom
              </span>
            </div>

            <button
              onClick={() => {
                audio.playClick();
                setAutoRotate((r) => !r);
              }}
              className={`absolute top-3 right-3 glass-panel btn-hover px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1.5 cursor-pointer ${
                autoRotate
                  ? isDay
                    ? 'text-sky-700 border-sky-600/40'
                    : 'text-[#38BDF8] border-[#38BDF8]/40'
                  : isDay
                  ? 'text-slate-500'
                  : 'text-[#94A3B8]'
              }`}
            >
              <RotateCw className={`w-3 h-3 ${autoRotate ? 'animate-spin' : ''}`} style={{ animationDuration: '4s' }} />
              <span>{autoRotate ? 'Spin ON' : 'Spin OFF'}</span>
            </button>

            <button
              onClick={() => cyclePreview(-1)}
              aria-label="Previous car"
              className={`absolute left-3 top-1/2 -translate-y-1/2 glass-panel btn-hover p-2 rounded-full cursor-pointer ${
                isDay ? 'text-slate-900 hover:border-sky-600' : 'text-white hover:border-[#38BDF8]'
              }`}
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => cyclePreview(1)}
              aria-label="Next car"
              className={`absolute right-3 top-1/2 -translate-y-1/2 glass-panel btn-hover p-2 rounded-full cursor-pointer ${
                isDay ? 'text-slate-900 hover:border-sky-600' : 'text-white hover:border-[#38BDF8]'
              }`}
            >
              <ChevronRight className="w-4 h-4" />
            </button>

            <div
              className={`pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 glass-panel px-3 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                isDay ? 'text-slate-800' : 'text-[#CBD5E1]'
              }`}
            >
              #{String(previewIndex + 1).padStart(2, '0')} / {VEHICLES.length} • {previewVehicle.category.toUpperCase()}
            </div>
          </div>

          {/* Right Spec Sheet */}
          <div className="lg:col-span-5 glass-panel rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-2.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span
                    className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-black uppercase tracking-[0.2em] px-2.5 py-0.5 rounded-full border ${
                      isDay
                        ? 'text-sky-700 bg-sky-500/15 border-sky-500/30'
                        : 'text-[#38BDF8] bg-[#38BDF8]/10 border-[#38BDF8]/30'
                    }`}
                  >
                    <CarFront className="w-3 h-3" />
                    {previewVehicle.category}
                  </span>
                  <h2 className={`font-display text-xl sm:text-2xl font-black mt-1.5 ${isDay ? 'text-slate-900' : 'text-white'}`}>
                    {previewVehicle.name}
                  </h2>
                </div>

                <div
                  className={`w-24 h-14 rounded-xl border shrink-0 p-1 flex items-center justify-center shadow-inner overflow-hidden ${
                    isDay ? 'border-slate-900/12' : 'border-white/15'
                  }`}
                  style={{
                    background: isDay
                      ? `radial-gradient(circle at 50% 60%, ${previewVehicle.primaryColor}30, #e2e8f0 85%)`
                      : `radial-gradient(circle at 50% 60%, ${previewVehicle.primaryColor}30, #070b17 85%)`,
                  }}
                >
                  <img
                    src={thumbnails[previewVehicle.id]}
                    alt={previewVehicle.name}
                    className="w-full h-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)]"
                  />
                </div>
              </div>

              <p className={`text-xs sm:text-sm leading-snug ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>
                {previewVehicle.description}
              </p>

              <div
                className={`rounded-xl px-3 py-2 flex items-center justify-between border ${
                  isDay ? 'bg-slate-900/[0.04] border-slate-900/10' : 'bg-white/[0.04] border-white/10'
                }`}
              >
                <span className={`text-xs font-bold flex items-center gap-1.5 ${isDay ? 'text-slate-700' : 'text-[#CBD5E1]'}`}>
                  <Sparkles className={`w-3.5 h-3.5 ${isDay ? 'text-amber-500' : 'text-[#F5B942]'}`} />
                  Nitro Boost Multiplier
                </span>
                <span className={`font-mono font-black text-base ${isDay ? 'text-amber-600' : 'text-[#F5B942]'}`}>
                  {previewVehicle.boostMultiplier}x
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {statRows.map((stat) => {
                  const pct = Math.min(100, Math.round((stat.value / stat.max) * 100));
                  return (
                    <div key={stat.label} className="flex flex-col gap-1">
                      <div className="flex justify-between text-[11px] font-bold">
                        <span className={isDay ? 'text-slate-600' : 'text-[#94A3B8]'}>{stat.label}</span>
                        <span className={`font-mono ${isDay ? 'text-slate-900' : 'text-white'}`}>{stat.value}</span>
                      </div>
                      <div className={`h-1.5 w-full rounded-full overflow-hidden ${isDay ? 'bg-slate-900/12' : 'bg-white/10'}`}>
                        <div
                          className={`h-full rounded-full bg-gradient-to-r ${stat.color} transition-all duration-500`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2">
              {isEquipped ? (
                <div
                  className={`w-full font-bold text-[11px] py-2 px-3 rounded-xl flex items-center justify-center gap-2 border ${
                    isDay
                      ? 'bg-emerald-500/15 border-emerald-600/35 text-emerald-700'
                      : 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>EQUIPPED FOR NEXT RACE</span>
                </div>
              ) : (
                <button
                  onClick={() => {
                    audio.playClick();
                    onSelectVehicle(previewVehicle.id);
                  }}
                  className={`btn-hover w-full font-bold py-2 rounded-xl cursor-pointer text-xs border ${
                    isDay
                      ? 'bg-slate-900/5 hover:bg-slate-900/10 border-slate-900/15 text-slate-900'
                      : 'bg-white/10 hover:bg-white/15 border-white/20 text-white'
                  }`}
                >
                  Equip {previewVehicle.name}
                </button>
              )}

              <button
                onClick={() => {
                  audio.playClick();
                  onSelectVehicle(previewVehicle.id);
                  onStartRace();
                }}
                className="cta-shimmer btn-hover w-full bg-gradient-to-r from-[#FF5A3D] to-[#D91B1B] text-white font-display font-black py-3 rounded-xl shadow-[0_8px_24px_rgba(255,77,61,0.38)] flex items-center justify-center gap-2 cursor-pointer text-xs sm:text-sm tracking-wide"
              >
                <Flag className="w-4 h-4" />
                <span>RACE WITH THIS CAR</span>
              </button>
            </div>
          </div>
        </div>

        {/* All 10 Cars Selection Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
          {filteredVehicles.map((vehicle) => {
            const globalIndex = VEHICLES.findIndex((v) => v.id === vehicle.id) + 1;
            const isPreview = previewVehicle.id === vehicle.id;
            const equipped = selectedVehicleId === vehicle.id;

            return (
              <button
                key={vehicle.id}
                onClick={() => handleSelectCard(vehicle)}
                className={`group relative glass-panel btn-hover flex flex-col items-start text-left p-2.5 rounded-2xl cursor-pointer transition-all ${
                  isPreview
                    ? isDay
                      ? 'border-sky-600 shadow-[0_0_20px_rgba(2,132,199,0.22)] ring-1 ring-sky-600/40'
                      : 'border-[#38BDF8] shadow-[0_0_22px_rgba(56,189,248,0.28)] ring-1 ring-[#38BDF8]/50'
                    : isDay
                    ? 'hover:border-slate-900/25'
                    : 'hover:border-white/25'
                }`}
              >
                <div
                  className={`relative w-full h-16 rounded-xl border mb-2 flex items-center justify-center overflow-hidden px-2 ${
                    isDay ? 'border-slate-900/10' : 'border-white/10'
                  }`}
                  style={{
                    background: isDay
                      ? `radial-gradient(circle at 50% 65%, ${vehicle.primaryColor}2a, #e2e8f0 85%)`
                      : `radial-gradient(circle at 50% 65%, ${vehicle.primaryColor}2a, #060913 85%)`,
                  }}
                >
                  <img
                    src={thumbnails[vehicle.id]}
                    alt={vehicle.name}
                    className="w-full h-full object-contain drop-shadow-[0_4px_10px_rgba(0,0,0,0.45)] transition-transform duration-300 group-hover:scale-105"
                  />

                  <span className={`absolute top-1.5 left-2 text-[9px] font-mono font-bold ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>
                    #{String(globalIndex).padStart(2, '0')}
                  </span>

                  {equipped ? (
                    <span
                      className={`absolute top-1.5 right-1.5 text-[8px] font-mono font-black uppercase px-1.5 py-0.5 rounded-full flex items-center gap-0.5 border ${
                        isDay
                          ? 'bg-[#FF4D3D]/15 text-[#D91B1B] border-[#FF4D3D]/40'
                          : 'bg-[#FF4D3D]/25 text-[#FF8A7A] border-[#FF4D3D]/50'
                      }`}
                    >
                      <ShieldCheck className="w-2.5 h-2.5" />
                      Active
                    </span>
                  ) : (
                    <span className={`absolute top-1.5 right-2 text-[8px] font-mono font-bold uppercase ${isDay ? 'text-sky-700' : 'text-[#38BDF8]'}`}>
                      {vehicle.category}
                    </span>
                  )}
                </div>

                <span className={`font-display font-bold text-xs leading-tight ${isDay ? 'text-slate-900' : 'text-white'}`}>
                  {vehicle.name}
                </span>

                <div className={`w-full flex items-center justify-between text-[10px] font-mono mt-0.5 ${isDay ? 'text-slate-600' : 'text-[#94A3B8]'}`}>
                  <span>{vehicle.boostMultiplier}x BOOST</span>
                  <span className={isDay ? 'text-slate-900 font-semibold' : 'text-[#CBD5E1]'}>SPD {vehicle.topSpeed}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
