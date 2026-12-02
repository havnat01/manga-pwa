import {
  AlertTriangle,
  BookOpen,
  ChevronUp,
  Clock,
  Flame,
  Heart,
  Layers,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ComicCard } from '../components/ComicCard';
import { useApp } from '../context/AppContext';
import { getBookmarkedKeys, makeComicKey, toggleBookmark } from '../services/db';
import { isAbortError } from '../services/fetcher';
import { truyenqqSource } from '../sources/truyenqq';
import type { ComicSummary, ExploreCategory } from '../sources/types';

const CATEGORY_TABS: Array<{
  id: ExploreCategory;
  label: string;
  icon: typeof Clock;
}> = [
  { id: 'latest', label: 'Mới cập nhật', icon: Clock },
  { id: 'top-week', label: 'Top Tuần', icon: Flame },
  { id: 'top-month', label: 'Top Tháng', icon: Trophy },
  { id: 'manhwa', label: 'Manhwa', icon: BookOpen },
  { id: 'manhua', label: 'Manhua', icon: Layers },
  { id: 'romance', label: 'Romance', icon: Heart },
];

export const exploreSessionCache = new Map<
  string,
  { items: ComicSummary[]; page: number; hasMore: boolean }
>();

const VALID_CATEGORIES = new Set<ExploreCategory>(CATEGORY_TABS.map((t) => t.id));
const EXPLORE_LAST_TAB_KEY = 'mangaflow:explore-last-tab';

function parseCategory(raw: string | null): ExploreCategory {
  if (raw && VALID_CATEGORIES.has(raw as ExploreCategory)) {
    return raw as ExploreCategory;
  }
  return 'latest';
}

function getSavedCategory(): ExploreCategory {
  try {
    return parseCategory(window.localStorage.getItem(EXPLORE_LAST_TAB_KEY));
  } catch {
    return 'latest';
  }
}

function saveCategory(category: ExploreCategory): void {
  try {
    window.localStorage.setItem(EXPLORE_LAST_TAB_KEY, category);
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export function ExplorePage() {
  const { settings, settingsLoaded } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const category = tabParam ? parseCategory(tabParam) : getSavedCategory();
  const cacheKey = `${category}::${settings.sourceBaseUrl}::${settings.proxyUrl}`;
  const cached = exploreSessionCache.get(cacheKey);

  const [items, setItems] = useState<ComicSummary[]>(cached?.items ?? []);
  const [page, setPage] = useState(cached?.page ?? 1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(cached?.hasMore ?? true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [bookmarkedKeys, setBookmarkedKeys] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let active = true;
    void getBookmarkedKeys().then((keys) => {
      if (active) setBookmarkedKeys(keys);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleBookmark = useCallback(async (comic: ComicSummary) => {
    const key = makeComicKey(comic.id, comic.sourceId);
    const added = await toggleBookmark({
      sourceId: comic.sourceId,
      comicId: comic.id,
      title: comic.title,
      url: comic.url,
      coverUrl: comic.coverUrl,
      coverReferer: comic.coverReferer,
      latestChapterId: comic.latestChapterUrl,
      latestChapterTitle: comic.latestChapter,
      latestChapterUpdatedAt: comic.latestChapterTime,
    });
    setBookmarkedKeys((prev) => {
      const next = new Set(prev);
      if (added) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
  }, []);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  const abortInFlight = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    requestSeqRef.current += 1;
  }, []);

  const loadPage = useCallback(
    async (
      targetCategory: ExploreCategory,
      targetCacheKey: string,
      targetPage: number,
      append: boolean
    ) => {
      abortInFlight();
      const seq = requestSeqRef.current;
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setLoadingMore(false);
      }
      setError(null);

      try {
        const list = await truyenqqSource.getByCategory(
          targetCategory,
          targetPage,
          settings.proxyUrl,
          controller.signal,
          settings.sourceBaseUrl
        );

        // Ignore stale response if tab changed or a newer request started
        if (controller.signal.aborted || seq !== requestSeqRef.current) {
          return;
        }

        const nextHasMore = list.length >= 12;
        setItems((prev) => {
          let nextItems = list;
          if (append) {
            const seen = new Set(prev.map((c) => c.id));
            nextItems = [...prev, ...list.filter((c) => !seen.has(c.id))];
          }
          exploreSessionCache.set(targetCacheKey, {
            items: nextItems,
            page: targetPage,
            hasMore: nextHasMore,
          });
          return nextItems;
        });
        setHasMore(nextHasMore);
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err) || seq !== requestSeqRef.current) {
          return;
        }
        setError((err as Error).message || 'Không tải được danh sách truyện.');
      } finally {
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setLoading(false);
          setLoadingMore(false);
          if (abortControllerRef.current === controller) {
            abortControllerRef.current = null;
          }
        }
      }
    },
    [abortInFlight, settings.proxyUrl, settings.sourceBaseUrl]
  );

  useEffect(() => {
    if (!settingsLoaded) return;

    // Cancel any previous tab's in-flight request before checking cache or fetching
    abortInFlight();

    const hit = exploreSessionCache.get(cacheKey);
    if (hit && hit.items.length > 0) {
      setItems(hit.items);
      setPage(hit.page);
      setHasMore(hit.hasMore);
      setLoading(false);
      setLoadingMore(false);
      setError(null);
      return;
    }

    setItems([]);
    setPage(1);
    setHasMore(true);
    void loadPage(category, cacheKey, 1, false);

    return () => {
      abortInFlight();
    };
  }, [settingsLoaded, category, cacheKey, abortInFlight, loadPage]);

  // Infinite scroll: automatically load next page when sentinel enters viewport
  useEffect(() => {
    if (
      typeof IntersectionObserver === 'undefined' ||
      !hasMore ||
      loading ||
      loadingMore ||
      Boolean(error) ||
      items.length === 0
    ) {
      return;
    }

    const node = loadMoreRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          const next = page + 1;
          setPage(next);
          void loadPage(category, cacheKey, next, true);
        }
      },
      { rootMargin: '400px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loading, loadingMore, error, items.length, page, category, cacheKey, loadPage]);

  const showRank = category === 'top-week' || category === 'top-month';
  const activeTab = CATEGORY_TABS.find((t) => t.id === category) ?? CATEGORY_TABS[0];
  const ActiveIcon = activeTab.icon;

  return (
    <div className="space-y-4">
      {/* Compact Header + Refresh */}
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <ActiveIcon className="w-5 h-5 text-indigo-400 shrink-0" />
          <h1 className="text-base sm:text-lg font-bold text-zinc-100 truncate">
            {activeTab.label}
          </h1>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => {
            exploreSessionCache.delete(cacheKey);
            setPage(1);
            void loadPage(category, cacheKey, 1, false);
          }}
          className="inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Floating Category Buttons */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/45 backdrop-blur-[1px]"
          onClick={() => setMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      <div className="fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] md:bottom-6 z-30 flex flex-col items-end gap-2">
        {menuOpen && (
          <div
            role="menu"
            aria-label="Danh mục truyện"
            className="flex flex-col items-end gap-2"
          >
            {CATEGORY_TABS.map(({ id, label, icon: Icon }) => {
              const active = category === id;
              return (
                <button
                  key={id}
                  role="menuitemradio"
                  aria-checked={active}
                  type="button"
                  onClick={() => {
                    saveCategory(id);
                    setSearchParams(id === 'latest' ? {} : { tab: id });
                    setMenuOpen(false);
                  }}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full text-xs sm:text-sm font-medium shadow-lg border backdrop-blur-md transition-all active:scale-95 ${
                    active
                      ? 'bg-indigo-600 text-white border-indigo-400/50'
                      : 'bg-zinc-900/95 text-zinc-200 border-zinc-700/80 hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-label={`Chọn danh mục: ${activeTab.label}`}
          onClick={() => setMenuOpen((prev) => !prev)}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold shadow-lg shadow-indigo-950/60 border border-indigo-400/30 active:scale-95 transition-all"
        >
          <ActiveIcon className="w-4 h-4 shrink-0" />
          <span>{activeTab.label}</span>
          <ChevronUp
            className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
              menuOpen ? 'rotate-180' : ''
            }`}
          />
        </button>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4 text-sm text-amber-200 space-y-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">Không thể tải dữ liệu từ TruyenQQ</p>
              <p className="text-xs text-amber-200/80 leading-relaxed">{error}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void loadPage(category, cacheKey, 1, false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-xs font-medium"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Thử lại
            </button>
            <Link
              to="/settings"
              className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100"
            >
              Kiểm tra Proxy trong Cài đặt
            </Link>
          </div>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && items.length === 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {Array.from({ length: 10 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl bg-zinc-900 border border-zinc-800/80 overflow-hidden animate-pulse"
            >
              <div className="aspect-[3/4] bg-zinc-800" />
              <div className="px-2.5 py-2 space-y-1.5">
                <div className="h-3.5 bg-zinc-800 rounded w-4/5" />
                <div className="h-3.5 bg-zinc-800 rounded w-3/5" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Comic Grid */}
      {items.length > 0 && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {items.map((comic, idx) => {
              const key = makeComicKey(comic.id, comic.sourceId);
              return (
                <ComicCard
                  key={key}
                  comic={comic}
                  rank={showRank ? idx + 1 : undefined}
                  bookmarked={bookmarkedKeys.has(key)}
                  onToggleBookmark={(target) => void handleToggleBookmark(target)}
                />
              );
            })}
          </div>

          {hasMore && (
            <div ref={loadMoreRef} className="py-4 flex justify-center min-h-[40px]">
              {loadingMore && (
                <div className="inline-flex items-center gap-2 text-xs text-zinc-400">
                  <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
                  <span>Đang tải thêm truyện...</span>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="py-16 text-center text-sm text-zinc-400">
          Không tìm thấy truyện nào.
        </div>
      )}
    </div>
  );
}
