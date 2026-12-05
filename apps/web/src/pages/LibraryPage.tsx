import { BookMarked, Cloud, History, Play, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import {
  db,
  deleteBookmark,
  deleteHistory,
  getAllHistory,
  updateBookmarkLatest,
  type BookmarkRecord,
  type HistoryRecord,
} from '../services/db';
import {
  formatChapterTimeAgo,
  formatRelativeTime,
  hasNewerChapter,
  isDateOnlyChapterTime,
  normalizeChaptersNewestFirst,
} from '../sources/chapters';
import { truyenqqSource } from '../sources/truyenqq';
import type { ComicSummary } from '../sources/types';

const AUTO_CHECK_STALE_MS = 10 * 60 * 1000;
const LATEST_FEED_PAGES = 2;

function normalizeComicPath(idOrUrl: string): string {
  try {
    return new URL(idOrUrl).pathname.replace(/\/+$/, '');
  } catch {
    return idOrUrl.replace(/\/+$/, '');
  }
}

function renderReadStatusBadge(scrollPercent: number) {
  const pct = Math.min(100, Math.max(0, Math.round(scrollPercent)));
  if (pct >= 95) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-semibold text-emerald-300 shrink-0">
        Đã đọc xong
      </span>
    );
  }
  if (pct > 0) {
    return (
      <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-indigo-500/15 border border-indigo-500/30 text-[10px] font-semibold text-indigo-300 shrink-0">
        {pct}%
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-zinc-800 border border-zinc-700/80 text-[10px] font-medium text-zinc-400 shrink-0">
      Mới mở
    </span>
  );
}

export function LibraryPage() {
  const {
    settings,
    settingsLoaded,
    googleUser,
    syncStatus,
    syncError,
    lastSyncedAt,
    syncVersion,
    syncNow,
  } = useApp();
  const [tab, setTab] = useState<'bookmarks' | 'history'>('bookmarks');
  const [bookmarks, setBookmarks] = useState<BookmarkRecord[]>([]);
  const [history, setHistory] = useState<HistoryRecord[]>([]);
  const [checking, setChecking] = useState(false);
  const [checkProgress, setCheckProgress] = useState('');
  const autoCheckedRef = useRef(false);

  const loadData = useCallback(async () => {
    const [rawBms, hist] = await Promise.all([
      db.bookmarks.toArray(),
      getAllHistory(),
    ]);
    const bms = [...rawBms].sort((a, b) => {
      const timeA = a.latestChapterUpdatedAtMs ?? 0;
      const timeB = b.latestChapterUpdatedAtMs ?? 0;
      if (timeB !== timeA) return timeB - timeA;
      return b.addedAt - a.addedAt;
    });
    setBookmarks(bms);
    setHistory(hist);
    return bms;
  }, []);

  const historyMap = useMemo(() => {
    const map = new Map<string, HistoryRecord>();
    for (const item of history) {
      map.set(item.key, item);
    }
    return map;
  }, [history]);

  const checkUpdates = useCallback(
    async (items: BookmarkRecord[], forceAll: boolean) => {
      if (items.length === 0 || checking || !settings.proxyUrl) return;
      const now = Date.now();
      const targets = forceAll
        ? items
        : items.filter((bm) => !bm.lastCheckedAt || now - bm.lastCheckedAt > AUTO_CHECK_STALE_MS);

      if (targets.length === 0) return;

      setChecking(true);
      setCheckProgress('Đang quét mới nhất...');

      try {
        // 1. Fast bulk check: 2 requests to 'latest' feed cover ~84 recently updated comics
        const feedMap = new Map<string, ComicSummary>();
        const feedPages = await Promise.allSettled(
          Array.from({ length: LATEST_FEED_PAGES }, (_, i) =>
            truyenqqSource.getByCategory(
              'latest',
              i + 1,
              settings.proxyUrl,
              undefined,
              settings.sourceBaseUrl
            )
          )
        );
        for (const res of feedPages) {
          if (res.status !== 'fulfilled') continue;
          for (const comic of res.value) {
            const pathKey = normalizeComicPath(comic.id);
            if (!feedMap.has(pathKey)) {
              feedMap.set(pathKey, comic);
            }
          }
        }

        const remaining: BookmarkRecord[] = [];
        for (const bm of targets) {
          const matched = feedMap.get(normalizeComicPath(bm.comicId));
          if (matched && matched.latestChapter) {
            await updateBookmarkLatest(
              bm.sourceId,
              bm.comicId,
              matched.latestChapterUrl,
              matched.latestChapter,
              matched.latestChapterTime
            );
          } else if (forceAll || !bm.latestChapterId || !bm.latestChapterUpdatedAtMs) {
            remaining.push(bm);
          }
        }

        // 2. Fallback detail fetch only for unmatched comics (or never-checked ones)
        if (remaining.length > 0) {
          let completed = 0;
          setCheckProgress(`0/${remaining.length}`);
          const queue = [...remaining];
          const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
            while (queue.length > 0) {
              const bm = queue.shift();
              if (!bm) break;
              try {
                const detail = await truyenqqSource.getComicDetail(
                  bm.comicId,
                  settings.proxyUrl,
                  undefined,
                  settings.sourceBaseUrl
                );
                const latest = normalizeChaptersNewestFirst(detail.chapters)[0];
                if (latest) {
                  await updateBookmarkLatest(
                    bm.sourceId,
                    bm.comicId,
                    latest.id,
                    latest.title,
                    latest.updatedAt
                  );
                }
              } catch {
                // Skip single failed comic check silently
              } finally {
                completed += 1;
                setCheckProgress(`${completed}/${remaining.length}`);
              }
            }
          });
          await Promise.all(workers);
        }

        await loadData();
      } finally {
        setChecking(false);
        setCheckProgress('');
      }
    },
    [checking, settings.proxyUrl, settings.sourceBaseUrl, loadData]
  );

  useEffect(() => {
    if (!settingsLoaded) return;
    let active = true;
    (async () => {
      const bms = await loadData();
      if (!active || autoCheckedRef.current) return;
      autoCheckedRef.current = true;
      void checkUpdates(bms, false);
    })();
    return () => {
      active = false;
    };
  }, [settingsLoaded, loadData, checkUpdates]);

  useEffect(() => {
    if (!settingsLoaded) return;
    void loadData();
  }, [settingsLoaded, syncVersion, loadData]);

  const removeHistory = async (key: string) => {
    await deleteHistory(key);
    setHistory((prev) => prev.filter((item) => item.key !== key));
  };

  const removeBookmark = async (key: string) => {
    await deleteBookmark(key);
    setBookmarks((prev) => prev.filter((item) => item.key !== key));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg sm:text-xl font-bold text-zinc-100">Tủ truyện cá nhân</h1>

        <div className="flex rounded-xl bg-zinc-900 p-1 border border-zinc-800">
          <button
            type="button"
            onClick={() => setTab('bookmarks')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              tab === 'bookmarks' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span>Theo dõi ({bookmarks.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setTab('history')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              tab === 'history' ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Lịch sử ({history.length})</span>
          </button>
        </div>
      </div>

      {/* Google Sync Status Bar */}
      {googleUser ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-900/60 border border-zinc-800/80 px-3 py-2">
          <div className="flex items-center gap-2 min-w-0 text-xs">
            <Cloud className="w-4 h-4 text-indigo-400 shrink-0" />
            <span className="text-zinc-200 font-medium truncate">{googleUser.email}</span>
            {syncError ? (
              <span className="text-rose-300 truncate">• {syncError}</span>
            ) : lastSyncedAt ? (
              <span className="text-zinc-400 hidden sm:inline">
                • Đồng bộ {formatRelativeTime(lastSyncedAt)}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            disabled={syncStatus === 'syncing'}
            onClick={() => void syncNow(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 text-xs font-medium text-zinc-200 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`} />
            <span>{syncStatus === 'syncing' ? 'Đang đồng bộ...' : 'Đồng bộ'}</span>
          </button>
        </div>
      ) : (
        <Link
          to="/settings"
          className="flex items-center justify-between gap-2 rounded-xl bg-zinc-900/40 hover:bg-zinc-900/70 border border-zinc-800/70 px-3 py-2 text-xs text-zinc-400 hover:text-zinc-200 transition-colors"
        >
          <span className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-indigo-400 shrink-0" />
            <span>Đăng nhập bằng Google để đồng bộ tủ truyện & lịch sử giữa các thiết bị</span>
          </span>
          <span className="text-indigo-400 font-medium shrink-0">Cài đặt →</span>
        </Link>
      )}

      {tab === 'bookmarks' && (
        <>
          {bookmarks.length > 0 && (
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs text-zinc-400">
                Hiển thị chap đọc gần nhất và thông báo khi có chap mới.
              </p>
              <button
                type="button"
                disabled={checking}
                onClick={() => void checkUpdates(bookmarks, true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                <span>
                  {checking ? `Đang kiểm tra ${checkProgress}` : 'Kiểm tra chap mới'}
                </span>
              </button>
            </div>
          )}

          {bookmarks.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <p className="text-sm text-zinc-400">Chưa có truyện nào trong tủ theo dõi.</p>
              <Link
                to="/"
                className="inline-block text-xs text-indigo-400 hover:text-indigo-300 underline underline-offset-4"
              >
                Khám phá truyện ngay
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {bookmarks.map((bm) => {
                const hist = historyMap.get(bm.key);
                const hasNew = hasNewerChapter(
                  bm.latestChapterId,
                  bm.latestChapterTitle,
                  hist?.chapterId,
                  hist?.chapterTitle
                );
                const detailUrl = `/comic?id=${encodeURIComponent(bm.comicId)}`;
                const continueChapterId = hist?.chapterId || bm.latestChapterId;
                const readUrl = continueChapterId
                  ? `/read?comic=${encodeURIComponent(bm.comicId)}&chapter=${encodeURIComponent(
                      continueChapterId
                    )}`
                  : detailUrl;

                return (
                  <div
                    key={bm.key}
                    className={`flex gap-3 p-3 rounded-xl border transition-colors ${
                      hasNew
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : 'bg-zinc-900/70 border-zinc-800/80'
                    }`}
                  >
                    <Link
                      to={detailUrl}
                      className="w-20 aspect-[3/4] shrink-0 rounded-lg overflow-hidden bg-zinc-900 relative"
                    >
                      <SafeImage
                        src={bm.coverUrl}
                        alt={bm.title}
                        referer={settings.sourceBaseUrl}
                        alreadyProxied={
                          bm.coverUrl.includes('/image?') || bm.coverUrl.startsWith('data:')
                        }
                        proxyUrl={settings.proxyUrl}
                        loading="eager"
                        wrapperClassName="w-full h-full"
                        className="w-full h-full object-cover"
                      />
                    </Link>

                    <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                      <div className="space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <Link
                            to={detailUrl}
                            className="text-sm font-semibold text-zinc-100 line-clamp-2 leading-snug hover:text-indigo-300"
                          >
                            {bm.title}
                          </Link>
                          {hasNew && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-[10px] font-bold text-emerald-300 shrink-0">
                              <Sparkles className="w-3 h-3" />
                              Có chap mới
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 min-w-0">
                          <p className="text-xs text-indigo-300 truncate">
                            {hist
                              ? `Đọc gần nhất: ${hist.chapterTitle}`
                              : 'Đọc gần nhất: Chưa đọc'}
                          </p>
                          {hist && renderReadStatusBadge(hist.scrollPercent)}
                        </div>

                        {bm.latestChapterTitle && (() => {
                          const relativeTime = isDateOnlyChapterTime(bm.latestChapterUpdatedAt)
                            ? formatChapterTimeAgo(bm.latestChapterUpdatedAt)
                            : formatRelativeTime(bm.latestChapterUpdatedAtMs) ??
                              formatChapterTimeAgo(bm.latestChapterUpdatedAt, bm.lastCheckedAt);
                          return (
                            <p
                              className={`text-xs truncate ${
                                hasNew ? 'text-emerald-300 font-medium' : 'text-zinc-400'
                              }`}
                            >
                              Mới nhất: {bm.latestChapterTitle}
                              {relativeTime ? ` • ${relativeTime}` : ''}
                            </p>
                          );
                        })()}
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <Link
                          to={readUrl}
                          className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-white ${
                            hasNew
                              ? 'bg-emerald-600 hover:bg-emerald-500'
                              : 'bg-indigo-600 hover:bg-indigo-500'
                          }`}
                        >
                          <Play className="w-3 h-3" />
                          <span>
                            {hist ? 'Đọc tiếp' : bm.latestChapterId ? 'Đọc mới nhất' : 'Chi tiết'}
                          </span>
                        </Link>

                        <button
                          type="button"
                          onClick={() => void removeBookmark(bm.key)}
                          aria-label="Bỏ theo dõi"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {tab === 'history' && (
        <>
          {history.length === 0 ? (
            <div className="py-16 text-center text-sm text-zinc-400">
              Bạn chưa đọc chương truyện nào gần đây.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {history.map((item) => {
                const detailUrl = `/comic?id=${encodeURIComponent(item.comicId)}`;
                const readUrl = `/read?comic=${encodeURIComponent(
                  item.comicId
                )}&chapter=${encodeURIComponent(item.chapterId)}`;

                return (
                  <div
                    key={item.key}
                    className="flex gap-3 p-3 rounded-xl bg-zinc-900/70 border border-zinc-800/80"
                  >
                    <Link
                      to={detailUrl}
                      className="w-16 aspect-[3/4] shrink-0 rounded-lg overflow-hidden bg-zinc-900"
                    >
                      <SafeImage
                        src={item.coverUrl}
                        alt={item.title}
                        referer={settings.sourceBaseUrl}
                        alreadyProxied={
                          item.coverUrl.includes('/image?') || item.coverUrl.startsWith('data:')
                        }
                        proxyUrl={settings.proxyUrl}
                        loading="eager"
                        wrapperClassName="w-full h-full"
                        className="w-full h-full object-cover"
                      />
                    </Link>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <Link
                          to={detailUrl}
                          className="text-sm font-semibold text-zinc-100 line-clamp-1 hover:text-indigo-300"
                        >
                          {item.title}
                        </Link>
                        <div className="mt-1 flex items-center gap-1.5 min-w-0">
                          <p className="text-xs text-indigo-300 truncate">
                            {item.chapterTitle}
                          </p>
                          {renderReadStatusBadge(item.scrollPercent)}
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-2">
                        <Link
                          to={readUrl}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white"
                        >
                          <Play className="w-3 h-3" />
                          <span>Đọc tiếp</span>
                        </Link>

                        <button
                          type="button"
                          onClick={() => void removeHistory(item.key)}
                          aria-label="Xóa khỏi lịch sử"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
