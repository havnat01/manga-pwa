import {
  Check,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  RotateCcw,
  Search as SearchIcon,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ComicCard } from '../components/ComicCard';
import { useApp } from '../context/AppContext';
import { getBookmarkedKeys, makeComicKey, toggleBookmark } from '../services/db';
import { isAbortError } from '../services/fetcher';
import {
  DEFAULT_ADVANCED_SEARCH_PARAMS,
  TRUYENQQ_COUNTRIES,
  TRUYENQQ_GENRES,
  TRUYENQQ_MIN_CHAPTERS,
  TRUYENQQ_SORTS,
  TRUYENQQ_STATUSES,
  truyenqqSource,
} from '../sources/truyenqq';
import type { AdvancedSearchParams, ComicSummary } from '../sources/types';

type SearchMode = 'keyword' | 'advanced';
type GenreState = 'neutral' | 'include' | 'exclude';

const SEARCH_MODE_STORAGE_KEY = 'mangaflow:search-last-mode';
const SEARCH_QUERY_STORAGE_KEY = 'mangaflow:search-last-query';
const SEARCH_FILTERS_STORAGE_KEY = 'mangaflow:search-advanced-filters';

interface SearchSessionState {
  mode: SearchMode;
  query: string;
  searchedQuery: string;
  filters: AdvancedSearchParams;
  filtersExpanded: boolean;
  appliedFilters: AdvancedSearchParams | null;
  advPage: number;
  advHasMore: boolean;
  results: ComicSummary[];
  hasSearched: boolean;
}

export const searchSessionCache = new Map<string, SearchSessionState>();

function loadSavedMode(): SearchMode {
  try {
    const raw = window.localStorage.getItem(SEARCH_MODE_STORAGE_KEY);
    return raw === 'advanced' ? 'advanced' : 'keyword';
  } catch {
    return 'keyword';
  }
}

function saveMode(mode: SearchMode): void {
  try {
    window.localStorage.setItem(SEARCH_MODE_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors
  }
}

function loadSavedQuery(): string {
  try {
    return window.localStorage.getItem(SEARCH_QUERY_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

function saveQuery(query: string): void {
  try {
    window.localStorage.setItem(SEARCH_QUERY_STORAGE_KEY, query);
  } catch {
    // Ignore storage errors
  }
}

function loadSavedFilters(): AdvancedSearchParams {
  try {
    const raw = window.localStorage.getItem(SEARCH_FILTERS_STORAGE_KEY);
    if (!raw) return DEFAULT_ADVANCED_SEARCH_PARAMS;
    const parsed = JSON.parse(raw) as Partial<AdvancedSearchParams>;
    return {
      includeGenres: Array.isArray(parsed.includeGenres)
        ? parsed.includeGenres.filter((x): x is string => typeof x === 'string')
        : [],
      excludeGenres: Array.isArray(parsed.excludeGenres)
        ? parsed.excludeGenres.filter((x): x is string => typeof x === 'string')
        : [],
      country:
        typeof parsed.country === 'string'
          ? parsed.country
          : DEFAULT_ADVANCED_SEARCH_PARAMS.country,
      status:
        typeof parsed.status === 'string'
          ? parsed.status
          : DEFAULT_ADVANCED_SEARCH_PARAMS.status,
      minChapter:
        typeof parsed.minChapter === 'string'
          ? parsed.minChapter
          : DEFAULT_ADVANCED_SEARCH_PARAMS.minChapter,
      sort:
        typeof parsed.sort === 'string'
          ? parsed.sort
          : DEFAULT_ADVANCED_SEARCH_PARAMS.sort,
    };
  } catch {
    return DEFAULT_ADVANCED_SEARCH_PARAMS;
  }
}

function saveFilters(filters: AdvancedSearchParams): void {
  try {
    window.localStorage.setItem(SEARCH_FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {
    // Ignore storage errors
  }
}

export function SearchPage() {
  const { settings } = useApp();
  const sessionKey = `${settings.sourceBaseUrl}::${settings.proxyUrl}`;
  const cached = searchSessionCache.get(sessionKey);

  const [mode, setMode] = useState<SearchMode>(() => cached?.mode ?? loadSavedMode());

  // Keyword search state
  const [query, setQuery] = useState(() => cached?.query ?? loadSavedQuery());
  const [searchedQuery, setSearchedQuery] = useState(() => cached?.searchedQuery ?? '');

  // Advanced search state
  const [filters, setFilters] = useState<AdvancedSearchParams>(
    () => cached?.filters ?? loadSavedFilters()
  );
  const [filtersExpanded, setFiltersExpanded] = useState(() => cached?.filtersExpanded ?? true);
  const [appliedFilters, setAppliedFilters] = useState<AdvancedSearchParams | null>(
    () => cached?.appliedFilters ?? null
  );
  const [advPage, setAdvPage] = useState(() => cached?.advPage ?? 1);
  const [advHasMore, setAdvHasMore] = useState(() => cached?.advHasMore ?? false);

  // Shared results / loading / bookmark state
  const [results, setResults] = useState<ComicSummary[]>(() => cached?.results ?? []);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasSearched, setHasSearched] = useState(() => cached?.hasSearched ?? false);
  const [bookmarkedKeys, setBookmarkedKeys] = useState<Set<string>>(() => new Set());

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    void getBookmarkedKeys().then((keys) => {
      if (active) setBookmarkedKeys(keys);
    });
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, []);

  // Persist current filters and session state
  useEffect(() => {
    saveFilters(filters);
  }, [filters]);

  useEffect(() => {
    searchSessionCache.set(sessionKey, {
      mode,
      query,
      searchedQuery,
      filters,
      filtersExpanded,
      appliedFilters,
      advPage,
      advHasMore,
      results,
      hasSearched,
    });
  }, [
    sessionKey,
    mode,
    query,
    searchedQuery,
    filters,
    filtersExpanded,
    appliedFilters,
    advPage,
    advHasMore,
    results,
    hasSearched,
  ]);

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
      if (added) next.add(key);
      else next.delete(key);
      return next;
    });
  }, []);

  const runKeywordSearch = async (term: string) => {
    const clean = term.trim();
    if (!clean) return;

    saveMode('keyword');
    saveQuery(clean);

    abortRef.current?.abort();
    const seq = ++seqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setLoadingMore(false);
    setError(null);
    setSearchedQuery(clean);
    setHasSearched(true);
    setAdvHasMore(false);

    try {
      const list = await truyenqqSource.search(
        clean,
        1,
        settings.proxyUrl,
        controller.signal,
        settings.sourceBaseUrl
      );
      if (controller.signal.aborted || seq !== seqRef.current) return;
      setResults(list);
    } catch (err) {
      if (controller.signal.aborted || isAbortError(err) || seq !== seqRef.current) return;
      setError((err as Error).message || 'Tìm kiếm thất bại.');
    } finally {
      if (!controller.signal.aborted && seq === seqRef.current) {
        setLoading(false);
      }
    }
  };

  const runAdvancedSearch = useCallback(
    async (targetParams: AdvancedSearchParams, targetPage: number, append: boolean) => {
      saveMode('advanced');
      saveFilters(targetParams);

      abortRef.current?.abort();
      const seq = ++seqRef.current;
      const controller = new AbortController();
      abortRef.current = controller;

      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
        setLoadingMore(false);
        setAppliedFilters(targetParams);
        setAdvPage(targetPage);
        setHasSearched(true);
      }
      setError(null);

      try {
        const list = await truyenqqSource.advancedSearch(
          targetParams,
          targetPage,
          settings.proxyUrl,
          controller.signal,
          settings.sourceBaseUrl
        );
        if (controller.signal.aborted || seq !== seqRef.current) return;

        setAdvHasMore(list.length >= 12);
        setResults((prev) => {
          if (!append) return list;
          const seen = new Set(prev.map((c) => c.id));
          return [...prev, ...list.filter((c) => !seen.has(c.id))];
        });
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err) || seq !== seqRef.current) return;
        setError((err as Error).message || 'Tìm kiếm nâng cao thất bại.');
      } finally {
        if (!controller.signal.aborted && seq === seqRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [settings.proxyUrl, settings.sourceBaseUrl]
  );

  // Infinite scroll for advanced search results
  useEffect(() => {
    if (
      mode !== 'advanced' ||
      !appliedFilters ||
      typeof IntersectionObserver === 'undefined' ||
      !advHasMore ||
      loading ||
      loadingMore ||
      Boolean(error) ||
      results.length === 0
    ) {
      return;
    }

    const node = loadMoreRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          const next = advPage + 1;
          setAdvPage(next);
          void runAdvancedSearch(appliedFilters, next, true);
        }
      },
      { rootMargin: '400px 0px' }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [
    mode,
    appliedFilters,
    advHasMore,
    loading,
    loadingMore,
    error,
    results.length,
    advPage,
    runAdvancedSearch,
  ]);

  const getGenreState = (id: string): GenreState => {
    if (filters.includeGenres.includes(id)) return 'include';
    if (filters.excludeGenres.includes(id)) return 'exclude';
    return 'neutral';
  };

  const cycleGenreState = (id: string) => {
    setFilters((prev) => {
      const current = prev.includeGenres.includes(id)
        ? 'include'
        : prev.excludeGenres.includes(id)
        ? 'exclude'
        : 'neutral';
      const includeGenres = prev.includeGenres.filter((g) => g !== id);
      const excludeGenres = prev.excludeGenres.filter((g) => g !== id);

      if (current === 'neutral') {
        includeGenres.push(id);
      } else if (current === 'include') {
        excludeGenres.push(id);
      }
      return { ...prev, includeGenres, excludeGenres };
    });
  };

  const switchMode = (nextMode: SearchMode) => {
    if (nextMode === mode) return;
    abortRef.current?.abort();
    saveMode(nextMode);
    setMode(nextMode);
    setResults([]);
    setError(null);
    setHasSearched(false);
    setLoading(false);
    setLoadingMore(false);
    setAdvHasMore(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <h1 className="text-lg sm:text-xl font-bold text-zinc-100">Tìm kiếm truyện</h1>
          <p className="text-xs text-zinc-400">
            {mode === 'keyword'
              ? 'Nhập tên truyện muốn tìm trên TruyenQQ.'
              : 'Lọc theo thể loại, quốc gia, tình trạng và số chương.'}
          </p>
        </div>

        <div className="flex rounded-xl bg-zinc-900 p-1 border border-zinc-800">
          <button
            type="button"
            onClick={() => switchMode('keyword')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === 'keyword'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <SearchIcon className="w-3.5 h-3.5" />
            <span>Theo tên</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode('advanced')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              mode === 'advanced'
                ? 'bg-indigo-600 text-white'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Nâng cao</span>
          </button>
        </div>
      </div>

      {mode === 'keyword' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runKeywordSearch(query);
          }}
          className="flex gap-2"
        >
          <div className="relative flex-1">
            <SearchIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              inputMode="search"
              enterKeyHint="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                saveQuery(e.target.value);
              }}
              placeholder="Nhập tên truyện cần tìm..."
              className="w-full rounded-xl bg-zinc-900 border border-zinc-700/80 pl-10 pr-9 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            {query && (
              <button
                type="button"
                aria-label="Xóa từ khóa"
                onClick={() => {
                  setQuery('');
                  saveQuery('');
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-zinc-400 hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-sm font-semibold text-white active:scale-95 transition-all"
          >
            Tìm
          </button>
        </form>
      ) : (
        <div className="rounded-2xl bg-zinc-900/70 border border-zinc-800/80 p-3.5 sm:p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setFiltersExpanded((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200 hover:text-white"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
              <span>{filtersExpanded ? 'Ẩn bộ lọc nâng cao' : 'Hiện bộ lọc nâng cao'}</span>
              {filtersExpanded ? (
                <ChevronUp className="w-4 h-4 text-zinc-400" />
              ) : (
                <ChevronDown className="w-4 h-4 text-zinc-400" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setFilters(DEFAULT_ADVANCED_SEARCH_PARAMS);
                saveFilters(DEFAULT_ADVANCED_SEARCH_PARAMS);
              }}
              className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-zinc-200"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại</span>
            </button>
          </div>

          {filtersExpanded && (
            <div className="space-y-4 pt-1">
              {/* 3-state Genre Legend + Pills */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-400">
                  <span className="font-semibold text-zinc-300">Thể loại (bấm để đổi):</span>
                  <span className="inline-flex items-center gap-1 text-indigo-300">
                    <Check className="w-3 h-3" /> Chọn
                  </span>
                  <span className="inline-flex items-center gap-1 text-rose-300">
                    <X className="w-3 h-3" /> Loại trừ
                  </span>
                  <span>Mặc định</span>
                </div>

                <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto pr-1">
                  {TRUYENQQ_GENRES.map((genre) => {
                    const state = getGenreState(genre.id);
                    return (
                      <button
                        key={genre.id}
                        type="button"
                        onClick={() => cycleGenreState(genre.id)}
                        aria-label={`${genre.label}: ${
                          state === 'include'
                            ? 'đang chọn'
                            : state === 'exclude'
                            ? 'đang loại trừ'
                            : 'mặc định'
                        }`}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors ${
                          state === 'include'
                            ? 'bg-indigo-600/25 border-indigo-500/60 text-indigo-200'
                            : state === 'exclude'
                            ? 'bg-rose-600/20 border-rose-500/60 text-rose-200'
                            : 'bg-zinc-950/80 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                        }`}
                      >
                        {state === 'include' && <Check className="w-3 h-3 shrink-0" />}
                        {state === 'exclude' && <X className="w-3 h-3 shrink-0" />}
                        <span>{genre.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Select filters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-zinc-400">Quốc gia</span>
                  <select
                    aria-label="Quốc gia"
                    value={filters.country}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, country: e.target.value }))
                    }
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700/80 px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {TRUYENQQ_COUNTRIES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-zinc-400">Tình trạng</span>
                  <select
                    aria-label="Tình trạng"
                    value={filters.status}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, status: e.target.value }))
                    }
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700/80 px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {TRUYENQQ_STATUSES.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-zinc-400">Số chương</span>
                  <select
                    aria-label="Số chương tối thiểu"
                    value={filters.minChapter}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, minChapter: e.target.value }))
                    }
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700/80 px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {TRUYENQQ_MIN_CHAPTERS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="space-y-1">
                  <span className="block text-[11px] font-medium text-zinc-400">Sắp xếp</span>
                  <select
                    aria-label="Sắp xếp"
                    value={filters.sort}
                    onChange={(e) =>
                      setFilters((prev) => ({ ...prev, sort: e.target.value }))
                    }
                    className="w-full rounded-xl bg-zinc-950 border border-zinc-700/80 px-2.5 py-2 text-xs text-zinc-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {TRUYENQQ_SORTS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => void runAdvancedSearch(filters, 1, false)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs sm:text-sm font-semibold text-white active:scale-95 transition-all"
              >
                {loading ? 'Đang tìm...' : 'Tìm kiếm'}
              </button>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="aspect-[3/4] rounded-xl bg-zinc-900 animate-pulse" />
          ))}
        </div>
      )}

      {!loading && results.length > 0 && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
            {results.map((comic) => {
              const key = makeComicKey(comic.id, comic.sourceId);
              return (
                <ComicCard
                  key={key}
                  comic={comic}
                  bookmarked={bookmarkedKeys.has(key)}
                  onToggleBookmark={(target) => void handleToggleBookmark(target)}
                />
              );
            })}
          </div>

          {mode === 'advanced' && advHasMore && (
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

      {!loading && hasSearched && results.length === 0 && !error && (
        <div className="py-12 text-center text-sm text-zinc-400">
          {mode === 'keyword' && searchedQuery
            ? `Không có kết quả nào cho "${searchedQuery}".`
            : 'Không tìm thấy truyện nào phù hợp với bộ lọc.'}
        </div>
      )}
    </div>
  );
}
