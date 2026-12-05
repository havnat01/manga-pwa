import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_GOOGLE_CLIENT_ID,
  DEFAULT_SETTINGS,
  getSettings,
  saveSettings,
  subscribeDataChanges,
  type UserSettings,
} from '../services/db';
import {
  getLastSyncedAt,
  getStoredAuthSession,
  signInWithGoogle,
  signOutGoogle,
  syncWithGoogleDrive,
  type GoogleUserProfile,
  type SyncResult,
} from '../services/googleSync';

export type SyncStatus = 'idle' | 'syncing' | 'success' | 'error';

interface AppContextValue {
  settings: UserSettings;
  settingsLoaded: boolean;
  updateSettings: (partial: Partial<Omit<UserSettings, 'key'>>) => Promise<void>;
  googleUser: GoogleUserProfile | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSyncedAt: number | null;
  syncVersion: number;
  signInGoogle: (clientIdOverride?: string) => Promise<void>;
  signOutGoogleAccount: () => void;
  syncNow: (interactive?: boolean) => Promise<SyncResult | null>;
}

const AppContext = createContext<AppContextValue | null>(null);

const AUTO_SYNC_DEBOUNCE_MS = 5000;

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  const [googleUser, setGoogleUser] = useState<GoogleUserProfile | null>(() => {
    return getStoredAuthSession()?.user ?? null;
  });
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(() => getLastSyncedAt());
  const [syncVersion, setSyncVersion] = useState(0);

  const initialAutoSyncedRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);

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

  const effectiveClientId = (settings.googleClientId || DEFAULT_GOOGLE_CLIENT_ID).trim();

  const updateSettings = useCallback(async (partial: Partial<Omit<UserSettings, 'key'>>) => {
    const updated = await saveSettings(partial);
    setSettings(updated);
  }, []);

  const syncNow = useCallback(
    async (interactive = false): Promise<SyncResult | null> => {
      if (!googleUser) return null;
      if (!effectiveClientId) {
        setSyncStatus('error');
        setSyncError('Chưa cấu hình Google Client ID.');
        return null;
      }

      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const result = await syncWithGoogleDrive(effectiveClientId, { interactive });
        const refreshedSettings = await getSettings();
        setSettings(refreshedSettings);
        setLastSyncedAt(result.syncedAt);
        setSyncStatus('success');
        setSyncVersion((v) => v + 1);
        return result;
      } catch (err) {
        setSyncStatus('error');
        setSyncError((err as Error).message);
        return null;
      }
    },
    [googleUser, effectiveClientId]
  );

  const signInGoogle = useCallback(
    async (clientIdOverride?: string) => {
      const clientId = (clientIdOverride ?? effectiveClientId).trim();
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const session = await signInWithGoogle(clientId);
        setGoogleUser(session.user);
        const result = await syncWithGoogleDrive(clientId, { interactive: true });
        const refreshedSettings = await getSettings();
        setSettings(refreshedSettings);
        setLastSyncedAt(result.syncedAt);
        setSyncStatus('success');
        setSyncVersion((v) => v + 1);
      } catch (err) {
        setSyncStatus('error');
        setSyncError((err as Error).message);
        throw err;
      }
    },
    [effectiveClientId]
  );

  const signOutGoogleAccount = useCallback(() => {
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    signOutGoogle();
    setGoogleUser(null);
    setLastSyncedAt(null);
    setSyncStatus('idle');
    setSyncError(null);
  }, []);

  // Auto-sync once on app startup when signed in
  useEffect(() => {
    if (!settingsLoaded || !googleUser || !effectiveClientId) return;
    if (settings.autoSync === false) return;
    if (initialAutoSyncedRef.current) return;
    initialAutoSyncedRef.current = true;
    void syncNow(false);
  }, [settingsLoaded, googleUser, effectiveClientId, settings.autoSync, syncNow]);

  // Debounced auto-sync when local bookmarks/history/settings change
  useEffect(() => {
    if (!settingsLoaded || !googleUser || !effectiveClientId) return;
    if (settings.autoSync === false) return;

    return subscribeDataChanges(() => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = window.setTimeout(() => {
        debounceTimerRef.current = null;
        void syncNow(false);
      }, AUTO_SYNC_DEBOUNCE_MS);
    });
  }, [settingsLoaded, googleUser, effectiveClientId, settings.autoSync, syncNow]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      settings,
      settingsLoaded,
      updateSettings,
      googleUser,
      syncStatus,
      syncError,
      lastSyncedAt,
      syncVersion,
      signInGoogle,
      signOutGoogleAccount,
      syncNow,
    }),
    [
      settings,
      settingsLoaded,
      updateSettings,
      googleUser,
      syncStatus,
      syncError,
      lastSyncedAt,
      syncVersion,
      signInGoogle,
      signOutGoogleAccount,
      syncNow,
    ]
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
