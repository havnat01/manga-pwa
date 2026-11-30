import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS, getSettings, saveSettings, type UserSettings } from '../services/db';

interface AppContextValue {
  settings: UserSettings;
  settingsLoaded: boolean;
  updateSettings: (partial: Partial<Omit<UserSettings, 'key'>>) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const loadedSettings = await getSettings();
      if (!active) return;
      setSettings(loadedSettings);
      setSettingsLoaded(true);
    })();
    return () => {
      active = false;
    };
  }, []);

  const updateSettings = useCallback(async (partial: Partial<Omit<UserSettings, 'key'>>) => {
    const updated = await saveSettings(partial);
    setSettings(updated);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      settingsLoaded,
      updateSettings,
    }),
    [settings, settingsLoaded, updateSettings]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
