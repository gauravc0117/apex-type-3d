import React, { useState } from 'react';
import {
  ArrowLeft,
  Award,
  CarFront,
  Check,
  Flame,
  Gauge,
  History,
  Trophy,
} from 'lucide-react';
import type { PlayerProfile, RaceRecord, ThemeMode } from '../types/game';
import { VEHICLES } from '../data/vehicles';
import { RACER_AVATARS, resolveAvatarSrc } from '../data/avatars';
import { AvatarBadge } from '../components/ui/AvatarBadge';
import { BrandLogo } from '../components/ui/BrandLogo';
import { getRaceHistory, saveProfile } from '../utils/storage';
import { audio } from '../utils/audio';

interface ProfileScreenProps {
  profile: PlayerProfile;
  themeMode?: ThemeMode;
  onUpdateProfile: (profile: PlayerProfile) => void;
  onBack: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  themeMode = 'night',
  onUpdateProfile,
  onBack,
}) => {
  const isDay = themeMode === 'day';
  const [name, setName] = useState(profile.name);
  const [avatar, setAvatar] = useState(() => resolveAvatarSrc(profile.avatar));
  const [savedFlash, setSavedFlash] = useState(false);
  const [history] = useState<RaceRecord[]>(() => getRaceHistory());

  const activeAvatarMeta =
    RACER_AVATARS.find((item) => item.image === avatar) || RACER_AVATARS[0];

  const winRate = profile.racesPlayed > 0 ? Math.round((profile.racesWon / profile.racesPlayed) * 100) : 0;
  const avgWPM = profile.wpmCount > 0 ? Math.round(profile.totalWPM / profile.wpmCount) : 0;

  const handleSave = () => {
    audio.playClick();
    const updated: PlayerProfile = {
      ...profile,
      name: name.trim() || 'SpeedyTyper',
      avatar,
    };
    saveProfile(updated);
    onUpdateProfile(updated);
    setSavedFlash(true);
    setTimeout(() => setSavedFlash(false), 1600);
  };

  return (
    <div className={`relative w-full min-h-screen p-4 sm:p-8 select-none carbon-grid ${isDay ? 'text-slate-900' : 'text-[#F4F6FB]'}`}>
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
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
                  : 'bg-gradient-to-r from-white via-[#F4F6FB] to-[#FF4D3D]'
              }`}
            >
              DRIVER PROFILE
            </h1>
          </div>
        </div>

        {/* Profile Customization Card */}
        <div className="glass-panel rounded-3xl p-6 flex flex-col md:flex-row gap-6 items-center">
          <div className="flex flex-col items-center gap-3">
            <div className="relative">
              <div
                className={`w-28 h-28 rounded-2xl shadow-lg overflow-hidden border-2 p-0.5 ${
                  isDay ? 'bg-white border-slate-900/15' : 'bg-[#0B0E17] border-white/20'
                }`}
                style={{
                  boxShadow: `0 10px 30px ${activeAvatarMeta.accent}45`,
                  borderColor: activeAvatarMeta.accent,
                }}
              >
                <AvatarBadge
                  avatar={avatar}
                  alt={activeAvatarMeta.name}
                  className="w-full h-full rounded-[14px]"
                />
              </div>
              <span
                className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap px-2.5 py-0.5 rounded-full text-[9px] font-mono font-black tracking-wider uppercase text-white shadow"
                style={{ backgroundColor: activeAvatarMeta.accent }}
              >
                {activeAvatarMeta.name}
              </span>
            </div>

            <div className="grid grid-cols-5 gap-2 pt-2">
              {RACER_AVATARS.map((item) => {
                const selected = avatar === item.image;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      audio.playClick();
                      setAvatar(item.image);
                    }}
                    title={item.name}
                    className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden border-2 transition-all cursor-pointer ${
                      selected
                        ? 'scale-110 shadow-[0_0_16px_rgba(255,77,61,0.45)] z-10'
                        : isDay
                        ? 'border-slate-900/15 hover:border-slate-900/40 opacity-85 hover:opacity-100'
                        : 'border-white/15 hover:border-white/40 opacity-80 hover:opacity-100'
                    }`}
                    style={selected ? { borderColor: item.accent } : undefined}
                  >
                    <AvatarBadge
                      avatar={item.image}
                      alt={item.name}
                      className="w-full h-full rounded-none"
                    />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex-1 flex flex-col gap-4 w-full">
            <div className="flex flex-col gap-1.5">
              <label className={`text-[10px] font-mono font-black uppercase tracking-widest ${isDay ? 'text-slate-600' : 'text-[#8B94AD]'}`}>
                Driver Callsign
              </label>
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={18}
                  className={`border focus:border-[#FF4D3D] font-bold text-lg py-2.5 px-4 rounded-xl outline-none flex-1 shadow-inner ${
                    isDay
                      ? 'bg-white/85 border-slate-900/15 text-slate-900'
                      : 'bg-[#0B0E17] border-white/15 text-white'
                  }`}
                />
                <button
                  onClick={handleSave}
                  className="btn-hover bg-gradient-to-r from-[#FF5A3D] to-[#D91B1B] text-white font-display font-black px-6 py-2.5 rounded-xl shadow-[0_6px_20px_rgba(255,77,61,0.35)] cursor-pointer flex items-center justify-center gap-2 text-sm"
                >
                  {savedFlash ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>SAVED</span>
                    </>
                  ) : (
                    <span>SAVE PROFILE</span>
                  )}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-3 text-xs font-mono">
              <span
                className={`px-3.5 py-2 rounded-xl flex items-center gap-2 border ${
                  isDay ? 'bg-white/75 border-slate-900/12 text-slate-600' : 'bg-[#0B0E17] border-white/10 text-[#94A3B8]'
                }`}
              >
                <CarFront className="w-4 h-4 text-[#FF4D3D]" />
                Machines Unlocked:{' '}
                <strong className={isDay ? 'text-slate-900' : 'text-white'}>
                  {profile.unlockedVehicles.length} / {VEHICLES.length}
                </strong>
              </span>
              <span
                className={`px-3.5 py-2 rounded-xl flex items-center gap-2 border ${
                  isDay ? 'bg-white/75 border-slate-900/12 text-slate-600' : 'bg-[#0B0E17] border-white/10 text-[#94A3B8]'
                }`}
              >
                <Gauge className={`w-4 h-4 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
                Avg Pace: <strong className={isDay ? 'text-slate-900' : 'text-white'}>{avgWPM} WPM</strong>
              </span>
            </div>
          </div>
        </div>

        {/* Lifetime Stats Dashboard */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="glass-panel p-5 rounded-2xl flex flex-col items-center text-center">
            <FlagIcon isDay={isDay} />
            <span className={`text-[10px] font-mono uppercase font-bold tracking-widest mt-2 ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
              Races Played
            </span>
            <span className={`font-display text-3xl font-black mt-1 ${isDay ? 'text-slate-900' : 'text-white'}`}>{profile.racesPlayed}</span>
          </div>

          <div className="glass-panel p-5 rounded-2xl flex flex-col items-center text-center">
            <Trophy className={`w-5 h-5 ${isDay ? 'text-amber-500' : 'text-[#F5B942]'}`} />
            <span className={`text-[10px] font-mono uppercase font-bold tracking-widest mt-2 ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
              Races Won
            </span>
            <span className={`font-display text-3xl font-black mt-1 ${isDay ? 'text-amber-600' : 'text-[#F5B942]'}`}>{profile.racesWon}</span>
          </div>

          <div className="glass-panel p-5 rounded-2xl flex flex-col items-center text-center">
            <Award className={`w-5 h-5 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`} />
            <span className={`text-[10px] font-mono uppercase font-bold tracking-widest mt-2 ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
              Win Rate
            </span>
            <span className={`font-display text-3xl font-black mt-1 ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`}>{winRate}%</span>
          </div>

          <div className="glass-panel p-5 rounded-2xl flex flex-col items-center text-center">
            <Flame className="w-5 h-5 text-[#FF4D3D]" />
            <span className={`text-[10px] font-mono uppercase font-bold tracking-widest mt-2 ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>
              Best WPM
            </span>
            <span className="font-display text-3xl font-black text-[#FF4D3D] mt-1">{profile.bestWPM}</span>
          </div>
        </div>

        {/* Race History Log */}
        <div className="glass-panel rounded-3xl p-6 flex flex-col gap-4">
          <div className="flex justify-between items-center">
            <h2 className={`font-display text-lg font-extrabold flex items-center gap-2 ${isDay ? 'text-slate-900' : 'text-white'}`}>
              <History className="w-5 h-5 text-[#FF4D3D]" />
              <span>RECENT TELEMETRY LOG</span>
            </h2>
            <span className={`text-xs font-mono ${isDay ? 'text-slate-500' : 'text-[#8B94AD]'}`}>Last {Math.min(history.length, 10)} races</span>
          </div>

          {history.length === 0 ? (
            <div
              className={`text-center py-8 font-medium text-sm rounded-2xl border ${
                isDay ? 'bg-white/70 border-slate-900/10 text-slate-600' : 'bg-[#0B0E17]/70 border-white/5 text-[#8B94AD]'
              }`}
            >
              No races completed yet. Hit the circuit to record your telemetry!
            </div>
          ) : (
            <div
              className={`rounded-2xl overflow-hidden divide-y border ${
                isDay ? 'bg-white/75 border-slate-900/10 divide-slate-900/10' : 'bg-[#0B0E17] border-white/10 divide-white/5'
              }`}
            >
              {history.slice(0, 10).map((item) => (
                <div key={item.id} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-black/[0.02]">
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`font-display font-black text-sm w-8 text-center py-1 rounded-lg ${
                        item.position === 1
                          ? isDay
                            ? 'bg-amber-500/15 text-amber-700 border border-amber-500/30'
                            : 'bg-[#F5B942]/15 text-[#F5B942] border border-[#F5B942]/30'
                          : item.position === 2
                          ? isDay
                            ? 'bg-slate-200 text-slate-900'
                            : 'bg-white/10 text-white'
                          : isDay
                          ? 'bg-slate-100 text-slate-500'
                          : 'bg-white/5 text-[#8B94AD]'
                      }`}
                    >
                      #{item.position}
                    </span>
                    <div className="flex flex-col">
                      <span className={`font-bold ${isDay ? 'text-slate-900' : 'text-white'}`}>{item.vehicleName}</span>
                      <span className="text-[11px] font-mono text-[#64748B]">{item.date}</span>
                    </div>
                  </div>

                  <div className="flex items-center gap-5">
                    <div className="hidden sm:flex flex-col items-end">
                      <span className={`text-xs font-mono font-bold ${isDay ? 'text-sky-600' : 'text-[#38BDF8]'}`}>{item.accuracy}% ACC</span>
                      <span className="text-[10px] font-mono text-[#64748B]">{item.timeSeconds}s</span>
                    </div>
                    <span className="font-mono font-black text-base text-[#FF4D3D]">{item.wpm} WPM</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

function FlagIcon({ isDay }: { isDay: boolean }) {
  return (
    <svg className={`w-5 h-5 ${isDay ? 'text-slate-900' : 'text-white'}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z" />
      <line x1="4" y1="22" x2="4" y2="15" />
    </svg>
  );
}
