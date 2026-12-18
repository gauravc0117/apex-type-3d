import React from 'react';
import { resolveAvatarSrc } from '../../data/avatars';

interface AvatarBadgeProps {
  avatar?: string;
  alt?: string;
  className?: string;
}

export const AvatarBadge: React.FC<AvatarBadgeProps> = ({
  avatar,
  alt = 'Driver avatar',
  className = 'w-9 h-9 rounded-full',
}) => {
  const src = resolveAvatarSrc(avatar);
  return (
    <img
      src={src}
      alt={alt}
      className={`object-cover bg-[#090d16] shrink-0 select-none ${className}`}
      draggable={false}
    />
  );
};
