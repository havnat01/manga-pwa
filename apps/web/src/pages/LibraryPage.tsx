import { BookMarked, History, Play, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import {
  db,
  getAllHistory,
  updateBookmarkLatest,
  type BookmarkRecord,
  type HistoryRecord,
} from '../services/db';
import {
  formatChapterTimeAgo,
  formatRelativeTime,
  hasNewerChapter,
  normalizeChaptersNewestFirst,
} from '../sources/chapters';
import { truyenqqSource } from '../sources/truyenqq';

const AUTO_CHECK_STALE_MS = 10 * 60 * 1000;

export function LibraryPage() {
  const { settings, settingsLoaded } = useApp();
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
      let completed = 0;
      setCheckProgress(`0/${targets.length}`);

      try {
        const queue = [...targets];
        const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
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
              setCheckProgress(`${completed}/${targets.length}`);
            }
          }
        });
        await Promise.all(workers);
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

  const removeHistory = async (key: string) => {
    await db.history.delete(key);
    setHistory((prev) => prev.filter((item) => item.key !== key));
  };

  const removeBookmark = async (key: string) => {
    await db.bookmarks.delete(key);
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

                        <div className="space-y-1">
                          <p className="text-xs text-indigo-300 truncate">
                            {hist
                              ? `Đọc gần nhất: ${hist.chapterTitle}`
                              : 'Đọc gần nhất: Chưa đọc'}
                          </p>
                          {hist && (
                            <div
                              role="progressbar"
                              aria-label={`Tiến độ đọc ${hist.chapterTitle}`}
                              aria-valuenow={Math.min(100, Math.max(0, hist.scrollPercent))}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden"
                            >
                              <div
                                className="h-full rounded-full bg-indigo-500 transition-[width] duration-150"
                                style={{
                                  width: `${Math.min(100, Math.max(0, hist.scrollPercent))}%`,
                                }}
                              />
                            </div>
                          )}
                        </div>

                        {bm.latestChapterTitle && (() => {
                          const relativeTime =
                            formatRelativeTime(bm.latestChapterUpdatedAtMs) ??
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
                        <div className="mt-1 space-y-1">
                          <p className="text-xs text-indigo-300 truncate">
                            {item.chapterTitle}
                          </p>
                          <div
                            role="progressbar"
                            aria-label={`Tiến độ đọc ${item.chapterTitle}`}
                            aria-valuenow={Math.min(100, Math.max(0, item.scrollPercent))}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden"
                          >
                            <div
                              className="h-full rounded-full bg-indigo-500 transition-[width] duration-150"
                              style={{
                                width: `${Math.min(100, Math.max(0, item.scrollPercent))}%`,
                              }}
                            />
                          </div>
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
