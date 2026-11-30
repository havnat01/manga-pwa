import { Search as SearchIcon, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ComicCard } from '../components/ComicCard';
import { useApp } from '../context/AppContext';
import { isAbortError } from '../services/fetcher';
import { truyenqqSource } from '../sources/truyenqq';
import type { ComicSummary } from '../sources/types';

export function SearchPage() {
  const { settings } = useApp();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ComicSummary[]>([]);
  const [searchedQuery, setSearchedQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const seqRef = useRef(0);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const runSearch = async (term: string) => {
    const clean = term.trim();
    if (!clean) return;

    abortRef.current?.abort();
    const seq = ++seqRef.current;
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    setSearchedQuery(clean);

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

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-lg sm:text-xl font-bold text-zinc-100">Tìm kiếm truyện</h1>
        <p className="text-xs text-zinc-400">Nhập tên truyện muốn tìm trên TruyenQQ.</p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query);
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
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Nhập tên truyện cần tìm..."
            className="w-full rounded-xl bg-zinc-900 border border-zinc-700/80 pl-10 pr-9 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          {query && (
            <button
              type="button"
              aria-label="Xóa từ khóa"
              onClick={() => setQuery('')}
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
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3 sm:gap-4">
          {results.map((comic) => (
            <ComicCard key={comic.id} comic={comic} />
          ))}
        </div>
      )}

      {!loading && searchedQuery && results.length === 0 && !error && (
        <div className="py-12 text-center text-sm text-zinc-400">
          Không có kết quả nào cho &ldquo;{searchedQuery}&rdquo;.
        </div>
      )}
    </div>
  );
}
