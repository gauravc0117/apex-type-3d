import React from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Flag,
  Sparkles,
  Users,
} from 'lucide-react';
import type { GrammarCategoryId, ThemeMode } from '../types/game';
import { GRAMMAR_PACKS, getGrammarPackById } from '../data/words';
import { BrandLogo } from '../components/ui/BrandLogo';
import { audio } from '../utils/audio';

interface GrammarScreenProps {
  selectedCategory: GrammarCategoryId;
  themeMode: ThemeMode;
  onSelectCategory: (categoryId: GrammarCategoryId) => void;
  onStartRace: () => void;
  onStartCustom: () => void;
  onBack: () => void;
}

export const GrammarScreen: React.FC<GrammarScreenProps> = ({
  selectedCategory,
  themeMode,
  onSelectCategory,
  onStartRace,
  onStartCustom,
  onBack,
}) => {
  const isDay = themeMode === 'day';
  const activePack = getGrammarPackById(selectedCategory);

  const handleSelect = (id: GrammarCategoryId) => {
    audio.playClick();
    onSelectCategory(id);
  };

  return (
    <div
      className={`min-h-screen w-screen overflow-y-auto px-5 md:px-10 py-6 transition-colors duration-300 ${
        isDay
          ? 'bg-gradient-to-br from-[#F0F7FF] via-[#E2EFFC] to-[#F8FAFC] text-slate-900'
          : 'bg-gradient-to-br from-[#03050C] via-[#090F20] to-[#040711] text-white'
      }`}
    >
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                audio.playClick();
                onBack();
              }}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-mono font-bold tracking-wider uppercase transition cursor-pointer ${
                isDay
                  ? 'bg-white/90 hover:bg-white border-slate-200 text-slate-800 shadow-sm'
                  : 'bg-[#080C18]/85 hover:bg-[#11182C] border-white/15 text-white'
              }`}
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Home
            </button>
            <BrandLogo size="sm" showWordmark isDay={isDay} onClick={onBack} />
          </div>

          <div
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-full border text-xs font-mono font-bold tracking-wider uppercase ${
              isDay
                ? 'bg-white/90 border-sky-300 text-sky-700 shadow-sm'
                : 'bg-[#0A1120] border-[#38BDF8]/35 text-[#38BDF8]'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Active Grammar: {activePack.name}</span>
          </div>
        </header>

        {/* Title Banner */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <div
              className={`inline-flex items-center gap-1.5 text-[11px] font-mono font-bold uppercase tracking-widest mb-2 ${
                isDay ? 'text-sky-600' : 'text-[#38BDF8]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              10 CURATED VOCABULARY PACKS • 480 RACING WORDS
            </div>
            <h1 className="font-display italic font-black text-3xl sm:text-4xl lg:text-5xl tracking-tight">
              CHOOSE YOUR <span className="text-[#FF4D3D]">GRAMMAR</span> PACK
            </h1>
            <p
              className={`mt-1.5 text-sm max-w-2xl ${
                isDay ? 'text-slate-600' : 'text-slate-300'
              }`}
            >
              Select a subject pack below. Every word in Solo Race will come exclusively from your
              selected category — and in Multiplayer Rooms, the Host can switch categories live.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => {
                audio.playClick();
                onStartCustom();
              }}
              className={`px-4 py-3 rounded-2xl border font-display font-bold text-xs sm:text-sm tracking-wide flex items-center gap-2 transition cursor-pointer ${
                isDay
                  ? 'bg-white hover:bg-slate-50 border-sky-400 text-slate-900 shadow-sm'
                  : 'bg-[#0C1426] hover:bg-[#131F3A] border-[#38BDF8]/45 text-white'
              }`}
            >
              <Users className="w-4 h-4 text-[#38BDF8]" />
              CUSTOM ROOM
            </button>
            <button
              onClick={() => {
                audio.playClick();
                onStartRace();
              }}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-[#FF4D3D] to-[#D91B1B] hover:from-[#FF6152] hover:to-[#EF2B2B] text-white font-display font-black text-xs sm:text-sm tracking-wider shadow-[0_8px_24px_rgba(255,77,61,0.35)] flex items-center gap-2 transition cursor-pointer"
            >
              <Flag className="w-4 h-4" />
              SOLO RACE ({activePack.shortLabel.toUpperCase()})
            </button>
          </div>
        </div>

        {/* 10 Grammar Category Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
          {GRAMMAR_PACKS.map((pack) => {
            const isSelected = pack.id === activePack.id;
            return (
              <button
                key={pack.id}
                onClick={() => handleSelect(pack.id)}
                className={`group text-left rounded-2xl p-4 border flex flex-col justify-between transition-all cursor-pointer relative overflow-hidden ${
                  isSelected
                    ? isDay
                      ? 'bg-white border-[#FF4D3D] ring-2 ring-[#FF4D3D]/30 shadow-[0_14px_32px_rgba(255,77,61,0.16)] -translate-y-0.5'
                      : 'bg-[#0F172B] border-[#FF4D3D] ring-2 ring-[#FF4D3D]/35 shadow-[0_12px_32px_rgba(255,77,61,0.22)] -translate-y-0.5'
                    : isDay
                    ? 'bg-white/90 hover:bg-white border-slate-200 hover:border-slate-300 shadow-sm'
                    : 'bg-[#0A101E]/85 hover:bg-[#0F172A] border-white/10 hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span
                      className="text-[10px] font-mono font-bold tracking-wider uppercase px-2 py-0.5 rounded-md border"
                      style={{
                        color: pack.accentColor,
                        borderColor: `${pack.accentColor}55`,
                        backgroundColor: `${pack.accentColor}15`,
                      }}
                    >
                      {pack.badge}
                    </span>

                    {isSelected && (
                      <span className="w-5 h-5 rounded-full bg-[#FF4D3D] text-white flex items-center justify-center shrink-0">
                        <Check className="w-3 h-3" />
                      </span>
                    )}
                  </div>

                  <h2 className="font-display font-black text-lg tracking-tight mb-1">
                    {pack.name}
                  </h2>
                  <p
                    className={`text-xs leading-relaxed mb-3 ${
                      isDay ? 'text-slate-600' : 'text-slate-400'
                    }`}
                  >
                    {pack.description}
                  </p>
                </div>

                {/* Word Samples */}
                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-white/10">
                  {pack.words.slice(0, 5).map((word) => (
                    <span
                      key={word}
                      className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold ${
                        isDay
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-[#060914] text-slate-300 border border-white/10'
                      }`}
                    >
                      {word}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Full Word Preview Panel for Selected Pack */}
        <div
          className={`rounded-3xl p-5 md:p-6 border ${
            isDay
              ? 'bg-white/95 border-slate-200 shadow-md'
              : 'bg-[#0A101E]/90 border-white/12 shadow-xl'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-3 h-3 rounded-full"
                style={{ backgroundColor: activePack.accentColor }}
              />
              <h3 className="font-display font-black text-base sm:text-lg tracking-tight">
                {activePack.name} — Word Pool Preview ({activePack.words.length} Words)
              </h3>
            </div>
            <span
              className={`text-xs font-mono ${
                isDay ? 'text-slate-500' : 'text-slate-400'
              }`}
            >
              Active for next race
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activePack.words.map((word) => (
              <span
                key={word}
                className={`px-2.5 py-1 rounded-lg text-xs font-mono font-medium border ${
                  isDay
                    ? 'bg-slate-50 border-slate-200 text-slate-700'
                    : 'bg-[#050812] border-white/10 text-slate-200'
                }`}
              >
                {word}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
