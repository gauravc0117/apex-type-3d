export type Screen = 'home' | 'cars' | 'grammar' | 'profile' | 'settings' | 'race' | 'custom';

export type GrammarCategoryId =
  | 'race'
  | 'science'
  | 'coding'
  | 'space'
  | 'nature'
  | 'sports'
  | 'gaming'
  | 'english'
  | 'business'
  | 'daily';

export interface GrammarPack {
  id: GrammarCategoryId;
  name: string;
  shortLabel: string;
  badge: string;
  description: string;
  accentColor: string;
  words: string[];
}

export type AIDifficulty = 'easy' | 'normal' | 'hard';
export type GraphicsQuality = 'low' | 'medium' | 'high';
export type ThemeMode = 'night' | 'day';

export type CarBodyStyle =
  | 'sedan'
  | 'supercar'
  | 'muscle'
  | 'drift'
  | 'gt'
  | 'buggy'
  | 'cyber'
  | 'ev'
  | 'speedster'
  | 'formula'
  | 'suv';

export interface Vehicle {
  id: string;
  name: string;
  category: string;
  description: string;
  bodyStyle: CarBodyStyle;
  modelUrl?: string;
  primaryColor: string;
  secondaryColor: string;
  topSpeed: number;
  acceleration: number;
  handling: number;
  boostMultiplier: number;
  unlockCondition: {
    type: 'default' | 'wins' | 'wpm' | 'races';
    value: number;
    description: string;
  };
}

export interface PlayerProfile {
  name: string;
  avatar: string;
  racesPlayed: number;
  racesWon: number;
  bestWPM: number;
  totalWPM: number;
  wpmCount: number;
  unlockedVehicles: string[];
  selectedVehicleId: string;
}

export interface GameSettings {
  musicVolume: number; // 0 to 1
  sfxVolume: number; // 0 to 1
  muted: boolean;
  difficulty: AIDifficulty;
  graphicsQuality: GraphicsQuality;
  themeMode: ThemeMode;
  grammarCategory: GrammarCategoryId;
}

export interface RaceRecord {
  id: string;
  date: string;
  position: number;
  wpm: number;
  accuracy: number;
  timeSeconds: number;
  vehicleName: string;
}

export interface Racer {
  id: string;
  name: string;
  avatar?: string;
  isPlayer: boolean;
  lane: number; // 0 to 4
  vehicleId: string;
  color: string;
  distance: number; // 0 to trackLength
  speed: number; // current speed in KM/H
  targetSpeed: number; // target speed in KM/H
  wpm: number;
  position: number; // 1st to 5th
  finished: boolean;
  finishTime: number | null;
}

export interface WordMatchResult {
  word: string;
  typed: string;
  wpm: number;
  accuracy: number;
  isCorrect: boolean;
}
