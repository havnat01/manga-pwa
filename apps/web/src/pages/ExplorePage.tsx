import {
  AlertTriangle,
  BookOpen,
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

function parseCategory(raw: string | null): ExploreCategory {
  if (raw && VALID_CATEGORIES.has(raw as ExploreCategory)) {
    return raw as ExploreCategory;
  }
  return 'latest';
}

export function ExplorePage() {
  const { settings, settingsLoaded } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const category = parseCategory(searchParams.get('tab'));
  const cacheKey = `${category}::${settings.sourceBaseUrl}::${settings.proxyUrl}`;
  const cached = exploreSessionCache.get(cacheKey);

  const [items, setItems] = useState<ComicSummary[]>(cached?.items ?? []);
  const [page, setPage] = useState(cached?.page ?? 1);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(cached?.hasMore ?? true);

  const abortControllerRef = useRef<AbortController | null>(null);
  const requestSeqRef = useRef(0);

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
          const nextItems = append ? [...prev, ...list] : list;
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

  const showRank = category === 'top-week' || category === 'top-month';

  return (
    <div className="space-y-4">
      {/* Category Tabs + Refresh */}
      <div className="flex items-center justify-between gap-2.5">
        <div
          role="tablist"
          aria-label="Danh mục truyện"
          className="flex items-center gap-1 rounded-xl bg-zinc-900 p-1 border border-zinc-800/90 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0 flex-1 sm:flex-initial"
        >
          {CATEGORY_TABS.map(({ id, label, icon: Icon }) => {
            const active = category === id;
            return (
              <button
                key={id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => {
                  setSearchParams(id === 'latest' ? {} : { tab: id });
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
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
          <span className="hidden sm:inline">Làm mới</span>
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
            {items.map((comic, idx) => (
              <ComicCard
                key={`${comic.sourceId}:${comic.id}`}
                comic={comic}
                rank={showRank ? idx + 1 : undefined}
              />
            ))}
          </div>

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => {
                  const next = page + 1;
                  setPage(next);
                  void loadPage(category, cacheKey, next, true);
                }}
                className="px-5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-700/80 text-sm font-medium text-zinc-100 hover:bg-zinc-800 disabled:opacity-50 active:scale-95 transition-all"
              >
                {loadingMore ? 'Đang tải...' : 'Tải thêm truyện'}
              </button>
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
