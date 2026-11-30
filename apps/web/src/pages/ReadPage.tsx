import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ReaderOverlay } from '../components/reader/ReaderOverlay';
import { VerticalReader } from '../components/reader/VerticalReader';
import { useApp } from '../context/AppContext';
import { getComicHistory, upsertHistory } from '../services/db';
import { getAdjacentChapters, normalizeChaptersNewestFirst } from '../sources/chapters';
import { TRUYENQQ_SOURCE_ID, truyenqqSource } from '../sources/truyenqq';
import type { ComicDetail, PageImage } from '../sources/types';

export function ReadPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { settings, settingsLoaded } = useApp();

  const comicId = searchParams.get('comic') || '';
  const chapterId = searchParams.get('chapter') || '';

  const [detail, setDetail] = useState<ComicDetail | null>(null);
  const [pages, setPages] = useState<PageImage[]>([]);
  const [overlayVisible, setOverlayVisible] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [initialScrollPercent, setInitialScrollPercent] = useState(0);
  const [initialPageIndex, setInitialPageIndex] = useState<number | undefined>(undefined);
  const [progressLabel, setProgressLabel] = useState('0%');

  const loadedComicRef = useRef<string>('');
  const detailRef = useRef<ComicDetail | null>(null);
  detailRef.current = detail;

  useEffect(() => {
    if (!settingsLoaded || !comicId) return;
    if (loadedComicRef.current === comicId && detailRef.current) return;

    let active = true;
    const controller = new AbortController();
    (async () => {
      try {
        const loaded = await truyenqqSource.getComicDetail(
          comicId,
          settings.proxyUrl,
          controller.signal,
          settings.sourceBaseUrl
        );
        if (!active || controller.signal.aborted) return;
        loadedComicRef.current = comicId;
        setDetail({
          ...loaded,
          chapters: normalizeChaptersNewestFirst(loaded.chapters),
        });
      } catch {
        // Detail metadata is optional if direct chapter load succeeds
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [settingsLoaded, comicId, settings.proxyUrl, settings.sourceBaseUrl]);

  useEffect(() => {
    if (!settingsLoaded || !chapterId) return;
    let active = true;
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    (async () => {
      try {
        const [loadedPages, hist] = await Promise.all([
          truyenqqSource.getChapterPages(
            chapterId,
            settings.proxyUrl,
            controller.signal,
            settings.sourceBaseUrl,
            settings.skipFirstAndLastPage
          ),
          comicId ? getComicHistory(comicId, TRUYENQQ_SOURCE_ID) : Promise.resolve(undefined),
        ]);
        if (!active || controller.signal.aborted) return;
        setPages(loadedPages);
        if (hist && hist.chapterId === chapterId) {
          setInitialScrollPercent(hist.scrollPercent);
          setInitialPageIndex(hist.pageIndex);
          setProgressLabel(`${hist.scrollPercent}%`);
        } else {
          setInitialScrollPercent(0);
          setInitialPageIndex(undefined);
          setProgressLabel('0%');
        }
      } catch (err) {
        if (!active || controller.signal.aborted) return;
        setError((err as Error).message || 'Không tải được ảnh chương này.');
      } finally {
        if (active && !controller.signal.aborted) setLoading(false);
      }
    })();

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    settingsLoaded,
    comicId,
    chapterId,
    settings.proxyUrl,
    settings.sourceBaseUrl,
    settings.skipFirstAndLastPage,
  ]);

  const chapters = detail?.chapters ?? [];
  const { currentChapter, prevChapter, nextChapter } = useMemo(
    () => getAdjacentChapters(chapters, chapterId),
    [chapters, chapterId]
  );

  const navigateToChapter = useCallback(
    (targetId: string) => {
      setSearchParams(
        {
          comic: comicId,
          chapter: targetId,
        },
        { replace: true }
      );
    },
    [setSearchParams, comicId]
  );

  const goBackToDetail = useCallback(() => {
    if (comicId) {
      navigate(`/comic?id=${encodeURIComponent(comicId)}`);
    } else {
      navigate(-1);
    }
  }, [navigate, comicId]);

  const handleProgress = useCallback(
    (scrollPercent: number, pageIndex: number, persist: boolean) => {
      setProgressLabel(`${scrollPercent}%`);
      const currentDetail = detailRef.current;
      if (!persist || !comicId || !chapterId) return;

      void upsertHistory({
        sourceId: TRUYENQQ_SOURCE_ID,
        comicId,
        title: currentDetail?.title ?? 'Đang đọc',
        url: currentDetail?.url ?? comicId,
        coverUrl: currentDetail?.coverUrl ?? '',
        coverReferer: currentDetail?.coverReferer,
        chapterId,
        chapterTitle: currentChapter?.title ?? 'Chương hiện tại',
        scrollPercent,
        pageIndex,
      });
    },
    [comicId, chapterId, currentChapter?.title]
  );

  return (
    <div className="min-h-dvh bg-black text-zinc-100">
      <ReaderOverlay
        visible={overlayVisible}
        comicTitle={detail?.title ?? 'Đọc truyện'}
        chapters={
          chapters.length > 0
            ? chapters
            : [{ id: chapterId, title: 'Chương hiện tại', url: chapterId }]
        }
        currentChapterId={chapterId}
        progressLabel={progressLabel}
        hasPrevChapter={Boolean(prevChapter)}
        hasNextChapter={Boolean(nextChapter)}
        onBack={goBackToDetail}
        onSelectChapter={navigateToChapter}
        onPrevChapter={() => prevChapter && navigateToChapter(prevChapter.id)}
        onNextChapter={() => nextChapter && navigateToChapter(nextChapter.id)}
      />

      {loading && (
        <div className="h-dvh flex flex-col items-center justify-center gap-3 text-sm text-zinc-400">
          <div className="w-8 h-8 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
          <span>Đang tải trang truyện...</span>
        </div>
      )}

      {!loading && error && (
        <div className="h-dvh flex flex-col items-center justify-center p-6 text-center gap-4">
          <p className="text-sm text-rose-300 max-w-md">{error}</p>
          <button
            type="button"
            onClick={goBackToDetail}
            className="px-4 py-2 rounded-xl bg-zinc-800 text-sm text-zinc-100 hover:bg-zinc-700"
          >
            Quay lại chi tiết truyện
          </button>
        </div>
      )}

      {!loading && !error && pages.length === 0 && (
        <div className="h-dvh flex flex-col items-center justify-center p-6 text-center gap-4">
          <p className="text-sm text-zinc-400">Không tìm thấy trang ảnh nào trong chương này.</p>
          <button
            type="button"
            onClick={goBackToDetail}
            className="px-4 py-2 rounded-xl bg-zinc-800 text-sm text-zinc-100"
          >
            Quay lại
          </button>
        </div>
      )}

      {!loading && !error && pages.length > 0 && (
        <VerticalReader
          key={chapterId}
          pages={pages}
          proxyUrl={settings.proxyUrl}
          initialScrollPercent={initialScrollPercent}
          initialPageIndex={initialPageIndex}
          hasPrevChapter={Boolean(prevChapter)}
          hasNextChapter={Boolean(nextChapter)}
          onToggleOverlay={() => setOverlayVisible((v) => !v)}
          onProgress={(pct, pageIdx, persist) => handleProgress(pct, pageIdx, persist)}
          onPrevChapter={() => prevChapter && navigateToChapter(prevChapter.id)}
          onNextChapter={() => nextChapter && navigateToChapter(nextChapter.id)}
          onBackToDetail={goBackToDetail}
        />
      )}
    </div>
  );
}
