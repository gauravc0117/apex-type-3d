import React from 'react';
import type { GraphicsQuality, ThemeMode, Vehicle } from '../../types/game';
import { ShowroomStage } from './ShowroomStage';

interface HeroShowroomProps {
  vehicle: Vehicle;
  autoRotate?: boolean;
  graphicsQuality?: GraphicsQuality;
  themeMode?: ThemeMode;
}

export const HeroShowroom: React.FC<HeroShowroomProps> = ({
  vehicle,
  autoRotate = true,
  graphicsQuality = 'high',
  themeMode = 'night',
}) => {
  return (
    <ShowroomStage
      vehicle={vehicle}
      variant="hero"
      autoRotate={autoRotate}
      interactive={true}
      enableZoom={false}
      graphicsQuality={graphicsQuality}
      themeMode={themeMode}
      className="w-full h-full"
    />
  );
};
