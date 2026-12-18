import React from 'react';
import { audio } from '../../utils/audio';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  isDay?: boolean;
  onClick?: () => void;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'sm',
  showWordmark = false,
  isDay = false,
  onClick,
}) => {
  const dim =
    size === 'lg'
      ? 'w-16 h-16 sm:w-20 sm:h-20 rounded-2xl'
      : size === 'md'
      ? 'w-11 h-11 rounded-xl'
      : 'w-9 h-9 rounded-xl';

  const content = (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`${dim} border border-white/25 bg-[#070a12] shadow-[0_6px_22px_rgba(255,77,61,0.34)] overflow-hidden shrink-0`}
      >
        <img
          src="/brand-logo.jpg"
          alt="APEX TYPE Logo"
          className="w-full h-full object-cover scale-115"
          draggable={false}
        />
      </div>
      {showWordmark && (
        <span className="font-display italic font-black tracking-tight text-sm sm:text-base uppercase">
          <span className={isDay ? 'text-slate-900' : 'text-white'}>APEX </span>
          <span className="text-[#FF4D3D]">TYPE</span>
        </span>
      )}
    </div>
  );

  if (!onClick) return content;

  return (
    <button
      type="button"
      onClick={() => {
        audio.playClick();
        onClick();
      }}
      className="cursor-pointer hover:opacity-90 transition-opacity"
      title="APEX TYPE Home"
    >
      {content}
    </button>
  );
};
