import type { PlayerProfile, GameSettings, RaceRecord } from '../types/game';
import { VEHICLES } from '../data/vehicles';
import { DEFAULT_RACER_AVATAR, resolveAvatarSrc } from '../data/avatars';
import { GRAMMAR_PACKS } from '../data/words';
import { detectRecommendedGraphicsQuality } from './deviceTier';

const PROFILE_KEY = 'tpd_racer_profile_v1';
const SETTINGS_KEY = 'tpd_racer_settings_v1';
const HISTORY_KEY = 'tpd_racer_history_v1';

const DEFAULT_UNLOCKED_IDS = VEHICLES.map((v) => v.id);
const VALID_VEHICLE_SET = new Set(VEHICLES.map((v) => v.id));
const VALID_GRAMMAR_SET = new Set(GRAMMAR_PACKS.map((g) => g.id));

function sanitizeDriverName(raw: unknown): string {
  const noCtrl = Array.from(String(raw || ''))
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('');
  const cleaned = noCtrl
    .replace(/[<>"'`]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned.length >= 2 ? cleaned : DEFAULT_PROFILE.name;
}

function clampNonNegInt(raw: unknown, max: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.min(Math.round(num), max);
}

const DEFAULT_PROFILE: PlayerProfile = {
  name: 'SpeedyTyper',
  avatar: DEFAULT_RACER_AVATAR,
  racesPlayed: 0,
  racesWon: 0,
  bestWPM: 0,
  totalWPM: 0,
  wpmCount: 0,
  unlockedVehicles: DEFAULT_UNLOCKED_IDS,
  selectedVehicleId: 'apex_comet',
};

const DEFAULT_SETTINGS: GameSettings = {
  musicVolume: 0.5,
  sfxVolume: 0.7,
  muted: false,
  difficulty: 'normal',
  graphicsQuality: 'high',
  themeMode: 'night',
  grammarCategory: 'race',
};

function getInitialDefaultSettings(): GameSettings {
  return {
    ...DEFAULT_SETTINGS,
    graphicsQuality: detectRecommendedGraphicsQuality().quality,
  };
}

export function getStoredProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw);
    const mergedUnlocked = new Set<string>([
      ...DEFAULT_UNLOCKED_IDS,
      ...(Array.isArray(parsed.unlockedVehicles) ? parsed.unlockedVehicles : []),
    ]);
    const baseProfile: PlayerProfile = {
      ...DEFAULT_PROFILE,
      name: sanitizeDriverName(parsed.name),
      avatar: resolveAvatarSrc(typeof parsed.avatar === 'string' ? parsed.avatar : undefined),
      racesPlayed: clampNonNegInt(parsed.racesPlayed, 100000),
      racesWon: clampNonNegInt(parsed.racesWon, 100000),
      bestWPM: clampNonNegInt(parsed.bestWPM, 250),
      totalWPM: clampNonNegInt(parsed.totalWPM, 25000000),
      wpmCount: clampNonNegInt(parsed.wpmCount, 100000),
      selectedVehicleId:
        typeof parsed.selectedVehicleId === 'string' && VALID_VEHICLE_SET.has(parsed.selectedVehicleId)
          ? parsed.selectedVehicleId
          : DEFAULT_PROFILE.selectedVehicleId,
      unlockedVehicles: Array.from(mergedUnlocked).filter((id) => VALID_VEHICLE_SET.has(id)),
    };
    const { updatedProfile } = checkAndUnlockVehicles(baseProfile);
    return updatedProfile;
  } catch {
    return DEFAULT_PROFILE;
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch (e) {
    console.error('Failed to save profile', e);
  }
}

export function getStoredSettings(): GameSettings {
  const initialDefaults = getInitialDefaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return initialDefaults;
    const parsed = JSON.parse(raw);
    const clampVol = (v: unknown, fb: number) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : fb;
    };
    return {
      musicVolume: clampVol(parsed.musicVolume, initialDefaults.musicVolume),
      sfxVolume: clampVol(parsed.sfxVolume, initialDefaults.sfxVolume),
      muted: Boolean(parsed.muted),
      difficulty:
        parsed.difficulty === 'easy' || parsed.difficulty === 'normal' || parsed.difficulty === 'hard'
          ? parsed.difficulty
          : initialDefaults.difficulty,
      graphicsQuality:
        parsed.graphicsQuality === 'low' ||
        parsed.graphicsQuality === 'medium' ||
        parsed.graphicsQuality === 'high'
          ? parsed.graphicsQuality
          : initialDefaults.graphicsQuality,
      themeMode: parsed.themeMode === 'day' || parsed.themeMode === 'night' ? parsed.themeMode : 'night',
      grammarCategory: VALID_GRAMMAR_SET.has(parsed.grammarCategory)
        ? parsed.grammarCategory
        : initialDefaults.grammarCategory,
    };
  } catch {
    return initialDefaults;
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch (e) {
    console.error('Failed to save settings', e);
  }
}

export function getRaceHistory(): RaceRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function addRaceRecord(record: RaceRecord): void {
  try {
    const history = getRaceHistory();
    history.unshift(record);
    const trimmed = history.slice(0, 20);
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch (e) {
    console.error('Failed to save race record', e);
  }
}

export function checkAndUnlockVehicles(profile: PlayerProfile): {
  newUnlocked: string[];
  updatedProfile: PlayerProfile;
} {
  const newUnlocked: string[] = [];
  const currentUnlocked = new Set(profile.unlockedVehicles);

  VEHICLES.forEach((vehicle) => {
    if (currentUnlocked.has(vehicle.id)) return;

    const { type, value } = vehicle.unlockCondition;
    let unlocked = false;

    if (type === 'default') unlocked = true;
    else if (type === 'wins' && profile.racesWon >= value) unlocked = true;
    else if (type === 'races' && profile.racesPlayed >= value) unlocked = true;
    else if (type === 'wpm' && profile.bestWPM >= value) unlocked = true;

    if (unlocked) {
      currentUnlocked.add(vehicle.id);
      newUnlocked.push(vehicle.name);
    }
  });

  const updatedProfile: PlayerProfile = {
    ...profile,
    unlockedVehicles: Array.from(currentUnlocked),
  };

  if (newUnlocked.length > 0) {
    saveProfile(updatedProfile);
  }

  return { newUnlocked, updatedProfile };
}
