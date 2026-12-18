import React from 'react';
import type { GraphicsQuality, ThemeMode, Vehicle } from '../../types/game';
import { ShowroomStage } from './ShowroomStage';

interface GarageShowroomProps {
  vehicle: Vehicle;
  autoRotate?: boolean;
  locked?: boolean;
  graphicsQuality?: GraphicsQuality;
  themeMode?: ThemeMode;
}

export const GarageShowroom: React.FC<GarageShowroomProps> = ({
  vehicle,
  autoRotate = true,
  locked = false,
  graphicsQuality = 'high',
  themeMode = 'night',
}) => {
  return (
    <ShowroomStage
      vehicle={vehicle}
      variant="garage"
      autoRotate={autoRotate}
      interactive={true}
      enableZoom={true}
      locked={locked}
      graphicsQuality={graphicsQuality}
      themeMode={themeMode}
      className="w-full h-full rounded-2xl overflow-hidden"
    />
  );
};
