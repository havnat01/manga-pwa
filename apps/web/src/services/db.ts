import Dexie, { type Table } from 'dexie';
import { isDateOnlyChapterTime, parseChapterUpdatedAt } from '../sources/chapters';
import { TRUYENQQ_BASE_URL, TRUYENQQ_SOURCE_ID } from '../sources/truyenqq';

export interface BookmarkRecord {
  key: string; // `${sourceId}:${comicId}`
  sourceId: string;
  comicId: string;
  title: string;
  url: string;
  coverUrl: string;
  coverReferer?: string;
  latestChapterId?: string;
  latestChapterTitle?: string;
  latestChapterUpdatedAt?: string;
  latestChapterUpdatedAtMs?: number;
  lastCheckedAt?: number;
  addedAt: number;
}

export interface HistoryRecord {
  key: string; // `${sourceId}:${comicId}`
  sourceId: string;
  comicId: string;
  title: string;
  url: string;
  coverUrl: string;
  coverReferer?: string;
  chapterId: string;
  chapterTitle: string;
  scrollPercent: number; // 0..100
  pageIndex?: number;
  updatedAt: number;
}

export interface UserSettings {
  key: 'user-settings';
  proxyUrl: string;
  sourceBaseUrl: string;
  skipFirstAndLastPage: boolean;
}

export const DEFAULT_PROXY_URL = import.meta.env.DEV
  ? '/proxy-api'
  : (import.meta.env.VITE_PROXY_URL as string | undefined) || '/api';

export const DEFAULT_SETTINGS: UserSettings = {
  key: 'user-settings',
  proxyUrl: DEFAULT_PROXY_URL,
  sourceBaseUrl: TRUYENQQ_BASE_URL,
  skipFirstAndLastPage: true,
};

class MangaDatabase extends Dexie {
  bookmarks!: Table<BookmarkRecord, string>;
  history!: Table<HistoryRecord, string>;
  settings!: Table<UserSettings, string>;

  constructor() {
    super('mangaflow-reader-db');
    this.version(1).stores({
      bookmarks: 'key, sourceId, addedAt',
      history: 'key, sourceId, updatedAt',
      settings: 'key',
      customSources: 'id, enabled',
    });
    this.version(2).stores({
      bookmarks: 'key, sourceId, addedAt',
      history: 'key, sourceId, updatedAt',
      settings: 'key',
      customSources: null,
    });
  }
}

export const db = new MangaDatabase();

export function makeComicKey(comicId: string, sourceId = TRUYENQQ_SOURCE_ID): string {
  return `${sourceId}:${comicId}`;
}

export async function getSettings(): Promise<UserSettings> {
  const existing = await db.settings.get('user-settings');
  return {
    key: 'user-settings',
    proxyUrl: existing?.proxyUrl || DEFAULT_SETTINGS.proxyUrl,
    sourceBaseUrl: existing?.sourceBaseUrl || DEFAULT_SETTINGS.sourceBaseUrl,
    skipFirstAndLastPage:
      existing?.skipFirstAndLastPage ?? DEFAULT_SETTINGS.skipFirstAndLastPage,
  };
}

export async function saveSettings(
  partial: Partial<Omit<UserSettings, 'key'>>
): Promise<UserSettings> {
  const current = await getSettings();
  const next: UserSettings = {
    ...current,
    ...partial,
    key: 'user-settings',
  };
  await db.settings.put(next);
  return next;
}

export async function isBookmarked(comicId: string, sourceId = TRUYENQQ_SOURCE_ID): Promise<boolean> {
  return Boolean(await db.bookmarks.get(makeComicKey(comicId, sourceId)));
}

export async function getBookmarkedKeys(): Promise<Set<string>> {
  try {
    const keys = await db.bookmarks.toCollection().primaryKeys();
    return new Set(keys);
  } catch {
    return new Set();
  }
}

export async function toggleBookmark(
  record: Omit<BookmarkRecord, 'key' | 'addedAt'>
): Promise<boolean> {
  const key = makeComicKey(record.comicId, record.sourceId);
  const existing = await db.bookmarks.get(key);
  if (existing) {
    await db.bookmarks.delete(key);
    return false;
  }
  const latestChapterUpdatedAtMs =
    record.latestChapterUpdatedAtMs ??
    parseChapterUpdatedAt(record.latestChapterUpdatedAt);
  await db.bookmarks.put({
    ...record,
    latestChapterUpdatedAtMs,
    key,
    addedAt: Date.now(),
    lastCheckedAt: record.latestChapterId ? Date.now() : undefined,
  });
  return true;
}

export async function updateBookmarkLatest(
  sourceId: string,
  comicId: string,
  latestChapterId?: string,
  latestChapterTitle?: string,
  latestChapterUpdatedAt?: string
): Promise<void> {
  const key = makeComicKey(comicId, sourceId);
  const existing = await db.bookmarks.get(key);
  if (!existing) return;

  const sameChapter =
    Boolean(latestChapterTitle) && existing.latestChapterTitle === latestChapterTitle;
  const keepPreciseExistingTime =
    sameChapter &&
    Boolean(existing.latestChapterUpdatedAt) &&
    !isDateOnlyChapterTime(existing.latestChapterUpdatedAt) &&
    isDateOnlyChapterTime(latestChapterUpdatedAt);

  const nextUpdatedAt = keepPreciseExistingTime
    ? existing.latestChapterUpdatedAt
    : latestChapterUpdatedAt ?? existing.latestChapterUpdatedAt;
  const parsedUpdatedAtMs = keepPreciseExistingTime
    ? existing.latestChapterUpdatedAtMs
    : latestChapterUpdatedAt
    ? parseChapterUpdatedAt(latestChapterUpdatedAt)
    : existing.latestChapterUpdatedAtMs;

  await db.bookmarks.put({
    ...existing,
    latestChapterId: latestChapterId ?? existing.latestChapterId,
    latestChapterTitle: latestChapterTitle ?? existing.latestChapterTitle,
    latestChapterUpdatedAt: nextUpdatedAt,
    latestChapterUpdatedAtMs: parsedUpdatedAtMs,
    lastCheckedAt: Date.now(),
  });
}

let pendingHistoryWrite: Promise<void> = Promise.resolve();

export function upsertHistory(
  record: Omit<HistoryRecord, 'key' | 'updatedAt'>
): Promise<void> {
  const key = makeComicKey(record.comicId, record.sourceId);
  const task = db.history
    .put({
      ...record,
      key,
      updatedAt: Date.now(),
    })
    .then(() => undefined);
  pendingHistoryWrite = task.catch(() => undefined);
  return task;
}

export async function getComicHistory(
  comicId: string,
  sourceId = TRUYENQQ_SOURCE_ID
): Promise<HistoryRecord | undefined> {
  await pendingHistoryWrite;
  return db.history.get(makeComicKey(comicId, sourceId));
}

export async function getAllHistory(): Promise<HistoryRecord[]> {
  await pendingHistoryWrite;
  return db.history.orderBy('updatedAt').reverse().toArray();
}
