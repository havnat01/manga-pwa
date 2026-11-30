import {
  db,
  DEFAULT_SETTINGS,
  type BookmarkRecord,
  type HistoryRecord,
  type UserSettings,
} from './db';

export interface BackupPayload {
  version: 1;
  exportedAt: string;
  bookmarks: BookmarkRecord[];
  history: HistoryRecord[];
  settings?: Partial<UserSettings>;
}

export async function exportBackupJson(): Promise<string> {
  const [bookmarks, history, settings] = await Promise.all([
    db.bookmarks.toArray(),
    db.history.toArray(),
    db.settings.get('user-settings'),
  ]);

  const payload: BackupPayload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    bookmarks,
    history,
    settings,
  };

  return JSON.stringify(payload, null, 2);
}

export async function importBackupJson(rawJson: string): Promise<{
  bookmarks: number;
  history: number;
}> {
  const parsed = JSON.parse(rawJson) as Partial<BackupPayload>;
  if (parsed.version !== 1 || !Array.isArray(parsed.bookmarks) || !Array.isArray(parsed.history)) {
    throw new Error('File sao lưu không hợp lệ hoặc sai phiên bản.');
  }

  await db.transaction('rw', db.bookmarks, db.history, db.settings, async () => {
    if (parsed.bookmarks && parsed.bookmarks.length > 0) {
      await db.bookmarks.bulkPut(parsed.bookmarks);
    }
    if (parsed.history && parsed.history.length > 0) {
      await db.history.bulkPut(parsed.history);
    }
    if (parsed.settings) {
      const existing = await db.settings.get('user-settings');
      await db.settings.put({
        key: 'user-settings',
        proxyUrl: parsed.settings.proxyUrl ?? existing?.proxyUrl ?? '',
        sourceBaseUrl:
          parsed.settings.sourceBaseUrl ?? existing?.sourceBaseUrl ?? DEFAULT_SETTINGS.sourceBaseUrl,
        skipFirstAndLastPage:
          parsed.settings.skipFirstAndLastPage ??
          existing?.skipFirstAndLastPage ??
          DEFAULT_SETTINGS.skipFirstAndLastPage,
      });
    }
  });

  return {
    bookmarks: parsed.bookmarks.length,
    history: parsed.history.length,
  };
}
