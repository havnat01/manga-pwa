import {
  db,
  DEFAULT_SETTINGS,
  type BookmarkRecord,
  type HistoryRecord,
  type SyncTombstone,
} from './db';

export interface GoogleUserProfile {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

export interface GoogleAuthSession {
  user: GoogleUserProfile;
  accessToken: string;
  expiresAt: number;
}

export interface SyncableSettings {
  sourceBaseUrl: string;
  skipFirstAndLastPage: boolean;
  updatedAt?: number;
}

export interface CloudSyncPayload {
  version: 2;
  updatedAt: number;
  bookmarks: BookmarkRecord[];
  history: HistoryRecord[];
  tombstones: SyncTombstone[];
  settings?: SyncableSettings;
}

export interface SyncResult {
  mergedBookmarks: number;
  mergedHistory: number;
  syncedAt: number;
  uploaded: boolean;
}

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const USERINFO_API = 'https://www.googleapis.com/oauth2/v3/userinfo';
const SYNC_FILENAME = 'mangaflow-sync.json';
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/userinfo.profile',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

const AUTH_STORAGE_KEY = 'mangaflow.google.auth.v1';
const LAST_SYNC_STORAGE_KEY = 'mangaflow.google.lastSync.v1';
const TOMBSTONE_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const TOKEN_EXPIRY_BUFFER_MS = 60 * 1000; // Refresh 1 min before expiry

interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleTokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; hint?: string }) => void;
}

interface GoogleAccountsGlobal {
  accounts?: {
    oauth2?: {
      initTokenClient: (config: {
        client_id: string;
        scope: string;
        callback: (response: GoogleTokenResponse) => void;
        error_callback?: (error: { type?: string; message?: string }) => void;
      }) => GoogleTokenClient;
      revoke?: (token: string, done?: () => void) => void;
    };
  };
}

let gisLoadPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Sign-In chỉ hỗ trợ trên trình duyệt.'));
  }
  const win = window as unknown as { google?: GoogleAccountsGlobal };
  if (win.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_URL}"]`
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => {
          gisLoadPromise = null;
          reject(new Error('Không thể tải Google Identity Services.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Không thể tải Google Identity Services. Kiểm tra kết nối mạng.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export function getStoredAuthSession(): GoogleAuthSession | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<GoogleAuthSession>;
    if (!parsed.user?.email || !parsed.accessToken || !parsed.expiresAt) return null;
    return parsed as GoogleAuthSession;
  } catch {
    return null;
  }
}

function saveAuthSession(session: GoogleAuthSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
    } else {
      localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function getLastSyncedAt(): number | null {
  try {
    const raw = localStorage.getItem(LAST_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function setLastSyncedAt(ts: number): void {
  try {
    localStorage.setItem(LAST_SYNC_STORAGE_KEY, String(ts));
  } catch {
    // Ignore
  }
}

async function requestGoogleToken(
  clientId: string,
  options: { prompt?: string; hint?: string } = {}
): Promise<{ accessToken: string; expiresAt: number }> {
  if (!clientId.trim()) {
    throw new Error('Chưa cấu hình Google Client ID (VITE_GOOGLE_CLIENT_ID).');
  }
  await loadGoogleIdentityScript();
  const win = window as unknown as { google?: GoogleAccountsGlobal };
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth2 chưa sẵn sàng.');
  }

  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId.trim(),
      scope: GOOGLE_SCOPES,
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(
            new Error(resp.error_description || resp.error || 'Đăng nhập Google thất bại.')
          );
          return;
        }
        const expiresInSec = resp.expires_in ?? 3600;
        resolve({
          accessToken: resp.access_token,
          expiresAt: Date.now() + expiresInSec * 1000,
        });
      },
      error_callback: (err) => {
        if (err.type === 'popup_closed') {
          reject(new Error('Bạn đã đóng cửa sổ đăng nhập Google.'));
        } else {
          reject(new Error(err.message || 'Không thể mở cửa sổ đăng nhập Google.'));
        }
      },
    });
    client.requestAccessToken(options);
  });
}

async function fetchGoogleUserProfile(accessToken: string): Promise<GoogleUserProfile> {
  const res = await fetch(USERINFO_API, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Không thể lấy thông tin tài khoản Google (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as Partial<GoogleUserProfile>;
  if (!data.email || !data.sub) {
    throw new Error('Phản hồi thông tin người dùng Google không hợp lệ.');
  }
  return {
    sub: data.sub,
    email: data.email,
    name: data.name || data.email,
    picture: data.picture,
  };
}

export async function signInWithGoogle(clientId: string): Promise<GoogleAuthSession> {
  const { accessToken, expiresAt } = await requestGoogleToken(clientId, {
    prompt: 'select_account',
  });
  const user = await fetchGoogleUserProfile(accessToken);
  const session: GoogleAuthSession = { user, accessToken, expiresAt };
  saveAuthSession(session);
  return session;
}

export function signOutGoogle(): void {
  const existing = getStoredAuthSession();
  saveAuthSession(null);
  try {
    localStorage.removeItem(LAST_SYNC_STORAGE_KEY);
  } catch {
    // Ignore
  }
  if (existing?.accessToken && typeof window !== 'undefined') {
    const win = window as unknown as { google?: GoogleAccountsGlobal };
    win.google?.accounts?.oauth2?.revoke?.(existing.accessToken);
  }
}

export async function getValidAccessToken(
  clientId: string,
  interactive: boolean
): Promise<string | null> {
  const session = getStoredAuthSession();
  if (!session) return null;

  if (Date.now() + TOKEN_EXPIRY_BUFFER_MS < session.expiresAt) {
    return session.accessToken;
  }

  try {
    const refreshed = await requestGoogleToken(clientId, {
      prompt: interactive ? 'select_account' : '',
      hint: session.user.email,
    });
    const nextSession: GoogleAuthSession = {
      ...session,
      accessToken: refreshed.accessToken,
      expiresAt: refreshed.expiresAt,
    };
    saveAuthSession(nextSession);
    return refreshed.accessToken;
  } catch {
    return null;
  }
}

function mergeTombstones(
  local: SyncTombstone[],
  remote: SyncTombstone[],
  now = Date.now()
): SyncTombstone[] {
  const map = new Map<string, SyncTombstone>();
  for (const item of [...local, ...remote]) {
    if (now - item.deletedAt > TOMBSTONE_TTL_MS) continue;
    const prev = map.get(item.key);
    if (!prev || item.deletedAt > prev.deletedAt) {
      map.set(item.key, item);
    }
  }
  return Array.from(map.values());
}

function pickNewerBookmark(a: BookmarkRecord, b: BookmarkRecord): BookmarkRecord {
  const aLatestTime = a.latestChapterUpdatedAtMs ?? 0;
  const bLatestTime = b.latestChapterUpdatedAtMs ?? 0;
  const aChecked = a.lastCheckedAt ?? 0;
  const bChecked = b.lastCheckedAt ?? 0;

  const newer = bChecked > aChecked || bLatestTime > aLatestTime ? b : a;
  const older = newer === b ? a : b;

  return {
    ...older,
    ...newer,
    addedAt: Math.min(a.addedAt, b.addedAt),
    latestChapterId: newer.latestChapterId || older.latestChapterId,
    latestChapterTitle: newer.latestChapterTitle || older.latestChapterTitle,
    latestChapterUpdatedAt: newer.latestChapterUpdatedAt || older.latestChapterUpdatedAt,
    latestChapterUpdatedAtMs: newer.latestChapterUpdatedAtMs ?? older.latestChapterUpdatedAtMs,
    lastCheckedAt: Math.max(aChecked, bChecked) || undefined,
  };
}

export function mergeSyncPayloads(
  local: CloudSyncPayload,
  remote: CloudSyncPayload | null,
  now = Date.now()
): CloudSyncPayload {
  if (!remote) {
    return {
      ...local,
      updatedAt: now,
    };
  }

  const tombstones = mergeTombstones(local.tombstones || [], remote.tombstones || [], now);
  const tombstoneMap = new Map<string, number>();
  for (const t of tombstones) {
    tombstoneMap.set(t.key, t.deletedAt);
  }

  const bookmarkMap = new Map<string, BookmarkRecord>();
  for (const bm of [...local.bookmarks, ...remote.bookmarks]) {
    const deletedAt = tombstoneMap.get(`bookmark:${bm.key}`);
    if (deletedAt !== undefined && deletedAt >= bm.addedAt) {
      continue;
    }
    const existing = bookmarkMap.get(bm.key);
    bookmarkMap.set(bm.key, existing ? pickNewerBookmark(existing, bm) : bm);
  }

  const historyMap = new Map<string, HistoryRecord>();
  for (const h of [...local.history, ...remote.history]) {
    const deletedAt = tombstoneMap.get(`history:${h.key}`);
    if (deletedAt !== undefined && deletedAt >= h.updatedAt) {
      continue;
    }
    const existing = historyMap.get(h.key);
    if (!existing || h.updatedAt > existing.updatedAt) {
      historyMap.set(h.key, h);
    }
  }

  const localSettingsTime = local.settings?.updatedAt ?? 0;
  const remoteSettingsTime = remote.settings?.updatedAt ?? 0;
  const mergedSettings: SyncableSettings | undefined =
    remote.settings && remoteSettingsTime > localSettingsTime
      ? remote.settings
      : local.settings;

  return {
    version: 2,
    updatedAt: now,
    bookmarks: Array.from(bookmarkMap.values()),
    history: Array.from(historyMap.values()),
    tombstones,
    settings: mergedSettings,
  };
}

async function findDriveSyncFileId(accessToken: string): Promise<string | null> {
  const params = new URLSearchParams({
    spaces: 'appDataFolder',
    q: `name='${SYNC_FILENAME}' and trashed=false`,
    fields: 'files(id, name, modifiedTime)',
    pageSize: '1',
  });
  const res = await fetch(`${DRIVE_FILES_API}?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new Error('TOKEN_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Lỗi truy vấn Google Drive (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

async function downloadDriveSyncFile(
  accessToken: string,
  fileId: string
): Promise<CloudSyncPayload | null> {
  const res = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (res.status === 401) {
    throw new Error('TOKEN_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Không thể tải dữ liệu đồng bộ (HTTP ${res.status}).`);
  }
  try {
    const parsed = (await res.json()) as Partial<CloudSyncPayload>;
    if (!Array.isArray(parsed.bookmarks) || !Array.isArray(parsed.history)) {
      return null;
    }
    return {
      version: 2,
      updatedAt: parsed.updatedAt ?? 0,
      bookmarks: parsed.bookmarks,
      history: parsed.history,
      tombstones: Array.isArray(parsed.tombstones) ? parsed.tombstones : [],
      settings: parsed.settings,
    };
  } catch {
    return null;
  }
}

async function uploadDriveSyncFile(
  accessToken: string,
  fileId: string | null,
  payload: CloudSyncPayload
): Promise<void> {
  const boundary = `mangaflow_boundary_${Date.now()}`;
  const metadata = fileId
    ? { name: SYNC_FILENAME }
    : { name: SYNC_FILENAME, parents: ['appDataFolder'] };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload)}\r\n` +
    `--${boundary}--`;

  const url = fileId
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(fileId)}?uploadType=multipart`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart`;

  const res = await fetch(url, {
    method: fileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (res.status === 401) {
    throw new Error('TOKEN_EXPIRED');
  }
  if (!res.ok) {
    throw new Error(`Không thể lưu dữ liệu lên Google Drive (HTTP ${res.status}).`);
  }
}

async function readLocalSyncPayload(): Promise<CloudSyncPayload> {
  const [bookmarks, history, tombstones, settings] = await Promise.all([
    db.bookmarks.toArray(),
    db.history.toArray(),
    db.tombstones.toArray(),
    db.settings.get('user-settings'),
  ]);

  return {
    version: 2,
    updatedAt: Date.now(),
    bookmarks,
    history,
    tombstones,
    settings: settings
      ? {
          sourceBaseUrl: settings.sourceBaseUrl,
          skipFirstAndLastPage: settings.skipFirstAndLastPage,
          updatedAt: settings.updatedAt,
        }
      : {
          sourceBaseUrl: DEFAULT_SETTINGS.sourceBaseUrl,
          skipFirstAndLastPage: DEFAULT_SETTINGS.skipFirstAndLastPage,
        },
  };
}

async function applyMergedPayloadLocally(merged: CloudSyncPayload): Promise<void> {
  await db.transaction('rw', db.bookmarks, db.history, db.tombstones, db.settings, async () => {
    await db.bookmarks.clear();
    if (merged.bookmarks.length > 0) {
      await db.bookmarks.bulkPut(merged.bookmarks);
    }

    await db.history.clear();
    if (merged.history.length > 0) {
      await db.history.bulkPut(merged.history);
    }

    await db.tombstones.clear();
    if (merged.tombstones.length > 0) {
      await db.tombstones.bulkPut(merged.tombstones);
    }

    if (merged.settings) {
      const existing = await db.settings.get('user-settings');
      await db.settings.put({
        key: 'user-settings',
        proxyUrl: existing?.proxyUrl || DEFAULT_SETTINGS.proxyUrl,
        sourceBaseUrl:
          merged.settings.sourceBaseUrl || existing?.sourceBaseUrl || DEFAULT_SETTINGS.sourceBaseUrl,
        skipFirstAndLastPage:
          merged.settings.skipFirstAndLastPage ??
          existing?.skipFirstAndLastPage ??
          DEFAULT_SETTINGS.skipFirstAndLastPage,
        googleClientId: existing?.googleClientId ?? DEFAULT_SETTINGS.googleClientId,
        autoSync: existing?.autoSync ?? DEFAULT_SETTINGS.autoSync,
        updatedAt: merged.settings.updatedAt ?? existing?.updatedAt,
      });
    }
  });
}

let inFlightSync: Promise<SyncResult> | null = null;

export async function syncWithGoogleDrive(
  clientId: string,
  options: { interactive?: boolean } = {}
): Promise<SyncResult> {
  if (inFlightSync) return inFlightSync;

  const run = async (): Promise<SyncResult> => {
    const token = await getValidAccessToken(clientId, Boolean(options.interactive));
    if (!token) {
      throw new Error('Phiên đăng nhập Google đã hết hạn. Vui lòng đăng nhập lại.');
    }

    const executeWithToken = async (accessToken: string): Promise<SyncResult> => {
      const fileId = await findDriveSyncFileId(accessToken);
      const remotePayload = fileId ? await downloadDriveSyncFile(accessToken, fileId) : null;
      const localPayload = await readLocalSyncPayload();
      const merged = mergeSyncPayloads(localPayload, remotePayload);

      await applyMergedPayloadLocally(merged);
      await uploadDriveSyncFile(accessToken, fileId, merged);

      const syncedAt = Date.now();
      setLastSyncedAt(syncedAt);

      return {
        mergedBookmarks: merged.bookmarks.length,
        mergedHistory: merged.history.length,
        syncedAt,
        uploaded: true,
      };
    };

    try {
      return await executeWithToken(token);
    } catch (err) {
      if ((err as Error).message === 'TOKEN_EXPIRED') {
        const session = getStoredAuthSession();
        const refreshed = await requestGoogleToken(clientId, {
          prompt: options.interactive ? 'select_account' : '',
          hint: session?.user.email,
        });
        if (session) {
          saveAuthSession({
            ...session,
            accessToken: refreshed.accessToken,
            expiresAt: refreshed.expiresAt,
          });
        }
        return await executeWithToken(refreshed.accessToken);
      }
      throw err;
    }
  };

  inFlightSync = run().finally(() => {
    inFlightSync = null;
  });
  return inFlightSync;
}
