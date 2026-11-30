import { ArrowDownUp, ArrowLeft, Bookmark, BookmarkCheck, Play } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { SafeImage } from '../components/SafeImage';
import { useApp } from '../context/AppContext';
import {
  getComicHistory,
  isBookmarked,
  toggleBookmark,
  updateBookmarkLatest,
  type HistoryRecord,
} from '../services/db';
import { normalizeChaptersNewestFirst } from '../sources/chapters';
import { TRUYENQQ_SOURCE_ID, truyenqqSource } from '../sources/truyenqq';
import type { ComicDetail } from '../sources/types';

export function DetailPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, settingsLoaded } = useApp();

  const comicId = searchParams.get('id') || '';

  const [detail, setDetail] = useState<ComicDetail | null>(null);
  const [bookmarked, setBookmarked] = useState(false);
  const [history, setHistory] = useState<HistoryRecord | undefined>(undefined);
  const [ascending, setAscending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!settingsLoaded || !comicId) return;
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const [loadedDetail, bm, hist] = await Promise.all([
          truyenqqSource.getComicDetail(
            comicId,
            settings.proxyUrl,
            controller.signal,
            settings.sourceBaseUrl
          ),
          isBookmarked(comicId, TRUYENQQ_SOURCE_ID),
          getComicHistory(comicId, TRUYENQQ_SOURCE_ID),
        ]);

        if (!active || controller.signal.aborted) return;
        const normalizedChapters = normalizeChaptersNewestFirst(loadedDetail.chapters);
        setDetail({
          ...loadedDetail,
          chapters: normalizedChapters,
        });
        setBookmarked(bm);
        setHistory(hist);
        if (bm && normalizedChapters[0]) {
          void updateBookmarkLatest(
            TRUYENQQ_SOURCE_ID,
            comicId,
            normalizedChapters[0].id,
            normalizedChapters[0].title,
            normalizedChapters[0].updatedAt
          );
        }
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError((err as Error).message || 'Không tải được chi tiết truyện.');
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [settingsLoaded, comicId, settings.proxyUrl, settings.sourceBaseUrl]);

  const displayedChapters = useMemo(() => {
    if (!detail) return [];
    return ascending ? [...detail.chapters].reverse() : detail.chapters;
  }, [detail, ascending]);

  const firstChapter = detail?.chapters[detail.chapters.length - 1];
  const resumeChapter = history
    ? detail?.chapters.find((c) => c.id === history.chapterId) ?? {
        id: history.chapterId,
        title: history.chapterTitle,
        url: history.chapterId,
      }
    : undefined;

  const makeReadUrl = (chapterId: string) =>
    `/read?comic=${encodeURIComponent(comicId)}&chapter=${encodeURIComponent(chapterId)}`;

  const handleToggleBookmark = async () => {
    if (!detail) return;
    const latest = detail.chapters[0];
    const next = await toggleBookmark({
      sourceId: TRUYENQQ_SOURCE_ID,
      comicId: detail.id,
      title: detail.title,
      url: detail.url,
      coverUrl: detail.coverUrl,
      coverReferer: detail.coverReferer,
      latestChapterId: latest?.id,
      latestChapterTitle: latest?.title,
      latestChapterUpdatedAt: latest?.updatedAt,
    });
    setBookmarked(next);
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-8 w-24 rounded-lg bg-zinc-900" />
        <div className="flex flex-col sm:flex-row gap-5">
          <div className="w-40 aspect-[3/4] rounded-xl bg-zinc-900 mx-auto sm:mx-0" />
          <div className="flex-1 space-y-3">
            <div className="h-6 w-3/4 rounded bg-zinc-900" />
            <div className="h-4 w-1/3 rounded bg-zinc-900" />
            <div className="h-24 w-full rounded bg-zinc-900" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-sm text-zinc-300 hover:text-white"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại</span>
        </button>
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-sm text-rose-200">
          {error || 'Không tìm thấy truyện.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <button
        type="button"
        onClick={() => navigate(-1)}
        className="inline-flex items-center gap-1.5 text-sm text-zinc-400 hover:text-zinc-100"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Quay lại</span>
      </button>

      {/* Comic Header */}
      <div className="flex flex-col sm:flex-row gap-5">
        <div className="w-40 sm:w-48 shrink-0 mx-auto sm:mx-0 rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-900 aspect-[3/4]">
          <SafeImage
            src={detail.coverUrl}
            alt={detail.title}
            referer={detail.coverReferer}
            alreadyProxied={detail.coverUrl.includes('/image?') || detail.coverUrl.startsWith('data:')}
            proxyUrl={settings.proxyUrl}
            loading="eager"
            wrapperClassName="w-full h-full"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="flex-1 space-y-3">
          <h1 className="text-xl sm:text-2xl font-bold text-zinc-100 leading-snug">
            {detail.title}
          </h1>

          <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-400">
            {detail.author && <span>Tác giả: {detail.author}</span>}
            {detail.status && <span className="capitalize">Trạng thái: {detail.status}</span>}
            <span>Tổng số chương: {detail.chapters.length}</span>
          </div>

          {detail.genres.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {detail.genres.slice(0, 12).map((genre) => (
                <span
                  key={genre}
                  className="px-2.5 py-0.5 rounded-full bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300"
                >
                  {genre}
                </span>
              ))}
            </div>
          )}

          {detail.description && (
            <p className="text-sm text-zinc-300 leading-relaxed whitespace-pre-line line-clamp-5">
              {detail.description}
            </p>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-2.5 pt-2">
            {(resumeChapter || firstChapter) && (
              <Link
                to={makeReadUrl((resumeChapter ?? firstChapter)!.id)}
                className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-sm font-semibold text-white active:scale-95 transition-all"
              >
                <Play className="w-4 h-4" />
                <span>
                  {resumeChapter
                    ? `Đọc tiếp (${resumeChapter.title})`
                    : `Đọc từ đầu (${firstChapter?.title})`}
                </span>
              </Link>
            )}

            <button
              type="button"
              onClick={() => void handleToggleBookmark()}
              className={`inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium active:scale-95 transition-all ${
                bookmarked
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-200 hover:bg-zinc-800'
              }`}
            >
              {bookmarked ? (
                <>
                  <BookmarkCheck className="w-4 h-4" />
                  <span>Đã theo dõi</span>
                </>
              ) : (
                <>
                  <Bookmark className="w-4 h-4" />
                  <span>Theo dõi</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Chapter List */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-zinc-100">
            Danh sách chương ({detail.chapters.length})
          </h2>
          <button
            type="button"
            onClick={() => setAscending((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-300 hover:bg-zinc-800"
          >
            <ArrowDownUp className="w-3.5 h-3.5" />
            <span>{ascending ? 'Cũ nhất trước' : 'Mới nhất trước'}</span>
          </button>
        </div>

        {displayedChapters.length === 0 ? (
          <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-6 text-center text-sm text-zinc-400">
            Chưa có chương nào được tìm thấy.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {displayedChapters.map((ch) => {
              const isLastRead = history?.chapterId === ch.id;
              return (
                <Link
                  key={ch.id}
                  to={makeReadUrl(ch.id)}
                  className={`flex items-center justify-between gap-2 px-3.5 py-3 rounded-xl border text-sm transition-colors ${
                    isLastRead
                      ? 'bg-indigo-600/15 border-indigo-500/50 text-indigo-200'
                      : 'bg-zinc-900/70 border-zinc-800/80 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-900'
                  }`}
                >
                  <div className="min-w-0 flex flex-col gap-0.5">
                    <span className="truncate font-medium">{ch.title}</span>
                    {ch.updatedAt && (
                      <span className="text-[11px] text-zinc-400 truncate">
                        Cập nhật: {ch.updatedAt}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px] text-zinc-400">
                    {isLastRead && (
                      <span className="px-1.5 py-0.5 rounded bg-indigo-500/30 text-indigo-200 font-semibold">
                        Đang đọc
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
