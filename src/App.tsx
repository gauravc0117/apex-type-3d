import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import type { Screen, PlayerProfile, GameSettings, GrammarCategoryId } from './types/game';
import { VEHICLES } from './data/vehicles';
import { getStoredProfile, getStoredSettings, saveProfile, saveSettings } from './utils/storage';
import { audio } from './utils/audio';

import { HomeScreen } from './screens/HomeScreen';

const CarsScreen = lazy(() =>
  import('./screens/CarsScreen').then((m) => ({ default: m.CarsScreen })),
);
const GrammarScreen = lazy(() =>
  import('./screens/GrammarScreen').then((m) => ({ default: m.GrammarScreen })),
);
const ProfileScreen = lazy(() =>
  import('./screens/ProfileScreen').then((m) => ({ default: m.ProfileScreen })),
);
const SettingsScreen = lazy(() =>
  import('./screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })),
);
const RaceScreen = lazy(() =>
  import('./screens/RaceScreen').then((m) => ({ default: m.RaceScreen })),
);
const CustomRaceScreen = lazy(() =>
  import('./screens/CustomRaceScreen').then((m) => ({ default: m.CustomRaceScreen })),
);

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [profileState, setProfile] = useState<PlayerProfile>(() => getStoredProfile());
  const [settings, setSettings] = useState<GameSettings>(() => getStoredSettings());

  const profile = useMemo<PlayerProfile>(() => {
    const defaultIds = VEHICLES.filter((v) => v.unlockCondition.type === 'default').map((v) => v.id);
    const merged = Array.from(new Set([...profileState.unlockedVehicles, ...defaultIds]));
    return merged.length === profileState.unlockedVehicles.length
      ? profileState
      : { ...profileState, unlockedVehicles: merged };
  }, [profileState]);

  useEffect(() => {
    saveProfile(profile);
  }, [profile]);

  const selectedVehicle = VEHICLES.find((v) => v.id === profile.selectedVehicleId) || VEHICLES[0];

  useEffect(() => {
    audio.updateSettings(settings);
  }, [settings]);

  // Start background menu music when on non-race screens
  useEffect(() => {
    if (screen !== 'race') {
      audio.startMusic('menu');
    } else {
      audio.stopMusic();
    }
  }, [screen]);

  const handleSelectVehicle = (vehicleId: string) => {
    const updated = { ...profile, selectedVehicleId: vehicleId };
    setProfile(updated);
    saveProfile(updated);
  };

  const handleUpdateSettings = (newSettings: GameSettings) => {
    setSettings(newSettings);
    saveSettings(newSettings);
    audio.updateSettings(newSettings);
  };

  const isDay = settings.themeMode === 'day';

  const handleToggleTheme = () => {
    audio.playClick();
    handleUpdateSettings({
      ...settings,
      themeMode: isDay ? 'night' : 'day',
    });
  };

  const handleSelectGrammar = (grammarCategory: GrammarCategoryId) => {
    handleUpdateSettings({
      ...settings,
      grammarCategory,
    });
  };

  return (
    <div className={`w-full min-h-screen overflow-y-auto ${isDay ? 'theme-day bg-[#eaf2fb]' : 'bg-[#07080d]'}`}>
      {screen === 'home' && (
        <HomeScreen
          selectedVehicle={selectedVehicle}
          profile={profile}
          settings={settings}
          onUpdateSettings={handleUpdateSettings}
          onNavigate={setScreen}
        />
      )}

      <Suspense
        fallback={
          <div className="min-h-screen w-screen flex items-center justify-center font-mono text-xs uppercase tracking-widest opacity-60">
            Loading Circuit...
          </div>
        }
      >
        {screen === 'cars' && (
          <CarsScreen
            profile={profile}
            selectedVehicleId={profile.selectedVehicleId}
            graphicsQuality={settings.graphicsQuality}
            themeMode={settings.themeMode}
            onToggleTheme={handleToggleTheme}
            onSelectVehicle={handleSelectVehicle}
            onStartRace={() => setScreen('race')}
            onBack={() => setScreen('home')}
          />
        )}

        {screen === 'grammar' && (
          <GrammarScreen
            selectedCategory={settings.grammarCategory}
            themeMode={settings.themeMode}
            onSelectCategory={handleSelectGrammar}
            onStartRace={() => setScreen('race')}
            onStartCustom={() => setScreen('custom')}
            onBack={() => setScreen('home')}
          />
        )}

        {screen === 'profile' && (
          <ProfileScreen
            profile={profile}
            themeMode={settings.themeMode}
            onUpdateProfile={setProfile}
            onBack={() => setScreen('home')}
          />
        )}

        {screen === 'settings' && (
          <SettingsScreen
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onBack={() => setScreen('home')}
          />
        )}

        {screen === 'race' && (
          <RaceScreen
            playerVehicle={selectedVehicle}
            profile={profile}
            settings={settings}
            onUpdateProfile={setProfile}
            onExit={() => setScreen('home')}
          />
        )}

        {screen === 'custom' && (
          <CustomRaceScreen
            profile={profile}
            selectedVehicle={selectedVehicle}
            settings={settings}
            onSelectVehicle={handleSelectVehicle}
            onUpdateProfile={setProfile}
            onBack={() => setScreen('home')}
          />
        )}
      </Suspense>
    </div>
  );
}

export default App;
