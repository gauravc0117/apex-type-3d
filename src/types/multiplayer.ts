import type { GrammarCategoryId, ThemeMode } from './game';

export type RoomStatus = 'waiting' | 'countdown' | 'racing' | 'finished';

export interface RoomRacerSnapshot {
  id: string;
  name: string;
  avatar: string;
  vehicleId: string;
  color?: string;
  isHost: boolean;
  isAI: boolean;
  ready?: boolean;
  connected?: boolean;
  lane: number;
  distance: number;
  speed: number;
  wpm: number;
  accuracy: number;
  correctWords?: number;
  wrongWords?: number;
  finished: boolean;
  finishTime: number | null;
}

export interface RoomState {
  code: string;
  hostId: string;
  status: RoomStatus;
  durationSeconds: number;
  trackLength: number;
  includeAI: boolean;
  themeMode: ThemeMode;
  grammarCategory: GrammarCategoryId;
  timeRemainingMs: number;
  players: RoomRacerSnapshot[];
  aiBots: RoomRacerSnapshot[];
}

export interface MultiplayerStanding {
  id: string;
  name: string;
  avatar: string;
  vehicleId: string;
  isHost: boolean;
  isAI: boolean;
  position: number;
  distance: number;
  wpm: number;
  accuracy: number;
  correctWords: number;
  wrongWords: number;
  matchScore: number;
  finished: boolean;
  finishTime: number | null;
}
