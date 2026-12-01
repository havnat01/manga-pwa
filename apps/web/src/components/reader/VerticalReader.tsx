import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { usePreloadImages } from '../../hooks/usePreloadImages';
import type { PageImage } from '../../sources/types';
import { SafeImage } from '../SafeImage';

export function calculateScrollPercent(
  scrollY: number,
  scrollHeight: number,
  innerHeight: number
): number {
  const scrollable = scrollHeight - innerHeight;
  if (scrollable <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((scrollY / scrollable) * 100)));
}

export function calculatePageProgressPercent(
  container: HTMLElement | null,
  pageCount: number,
  scrollY: number,
  scrollHeight: number,
  innerHeight: number
): number {
  if (pageCount <= 0 || scrollY <= 0) return 0;
  const scrollable = scrollHeight - innerHeight;
  if (scrollable <= 0) return 0;
  if (scrollY >= scrollable - 4) return 100;

  if (!container) {
    return calculateScrollPercent(scrollY, scrollHeight, innerHeight);
  }

  const nodes = container.querySelectorAll<HTMLElement>('[data-page-index]');
  if (nodes.length === 0) {
    return calculateScrollPercent(scrollY, scrollHeight, innerHeight);
  }

  const anchorY = innerHeight * 0.35;
  let activeNode: HTMLElement | null = null;
  let hasLayout = false;

  for (const node of nodes) {
    const rect = node.getBoundingClientRect();
    if (rect.height > 0) hasLayout = true;
    if (rect.top <= anchorY) {
      activeNode = node;
    } else if (hasLayout) {
      break;
    }
  }

  if (!hasLayout) {
    return calculateScrollPercent(scrollY, scrollHeight, innerHeight);
  }

  const target = activeNode ?? nodes[0];
  const rect = target.getBoundingClientRect();
  const idx = Number(target.dataset.pageIndex ?? '0');
  const inPage =
    rect.height > 0
      ? Math.min(1, Math.max(0, (anchorY - rect.top) / rect.height))
      : 0;

  return Math.min(100, Math.max(0, Math.round(((idx + inPage) / pageCount) * 100)));
}

interface VerticalReaderProps {
  pages: PageImage[];
  proxyUrl: string;
  initialScrollPercent?: number;
  initialPageIndex?: number;
  hasPrevChapter: boolean;
  hasNextChapter: boolean;
  onToggleOverlay: () => void;
  onProgress: (scrollPercent: number, pageIndex: number, persist: boolean) => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onBackToDetail: () => void;
}

export function VerticalReader({
  pages,
  proxyUrl,
  initialScrollPercent = 0,
  initialPageIndex,
  hasPrevChapter,
  hasNextChapter,
  onToggleOverlay,
  onProgress,
  onPrevChapter,
  onNextChapter,
  onBackToDetail,
}: VerticalReaderProps) {
  const [visibleIndex, setVisibleIndex] = useState(initialPageIndex ?? 0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const restoredRef = useRef(false);
  const visibleIndexRef = useRef(initialPageIndex ?? 0);
  const latestPercentRef = useRef(initialScrollPercent);
  const hasPendingPersistRef = useRef(false);
  const isProgrammaticScrollRef = useRef(false);
  const userInteractedRef = useRef(false);
  const isUnmountingRef = useRef(false);
  const onProgressRef = useRef(onProgress);
  onProgressRef.current = onProgress;

  // Mark unmounting synchronously before React detaches DOM nodes, so any
  // browser scroll-clamp event during route change cannot overwrite saved progress.
  useLayoutEffect(() => {
    isUnmountingRef.current = false;
    return () => {
      isUnmountingRef.current = true;
    };
  }, []);

  usePreloadImages(pages, visibleIndex, proxyUrl, 3);

  // Restore scroll position or scroll to top when chapter mounts
  useEffect(() => {
    if (restoredRef.current || pages.length === 0) return;

    const hasSavedPage =
      initialPageIndex !== undefined && initialPageIndex > 0 && initialPageIndex < pages.length;
    const shouldRestore = initialScrollPercent > 2 || hasSavedPage;

    if (!shouldRestore) {
      window.scrollTo({ top: 0 });
      restoredRef.current = true;
      onProgressRef.current(0, 0, true);
      return;
    }

    let programmaticClearTimer: number | null = null;
    const scrollToSavedPosition = () => {
      if (hasSavedPage) {
        const targetEl = containerRef.current?.querySelector(
          `[data-page-index="${initialPageIndex}"]`
        ) as HTMLElement | null;
        if (targetEl) {
          isProgrammaticScrollRef.current = true;
          if (typeof targetEl.scrollIntoView === 'function') {
            targetEl.scrollIntoView({
              behavior: 'instant' as ScrollBehavior,
              block: 'start',
            });
          } else {
            const top = targetEl.getBoundingClientRect().top + window.scrollY;
            window.scrollTo({ top, behavior: 'instant' as ScrollBehavior });
          }
          if (programmaticClearTimer !== null) window.clearTimeout(programmaticClearTimer);
          programmaticClearTimer = window.setTimeout(() => {
            isProgrammaticScrollRef.current = false;
          }, 60);
          return;
        }
      }

      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable > 0) {
        isProgrammaticScrollRef.current = true;
        window.scrollTo({
          top: (initialScrollPercent / 100) * scrollable,
          behavior: 'instant' as ScrollBehavior,
        });
        if (programmaticClearTimer !== null) window.clearTimeout(programmaticClearTimer);
        programmaticClearTimer = window.setTimeout(() => {
          isProgrammaticScrollRef.current = false;
        }, 60);
      }
    };

    const markUserInteracted = () => {
      userInteractedRef.current = true;
    };

    const interactionEvents = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
    for (const evt of interactionEvents) {
      window.addEventListener(evt, markUserInteracted, { passive: true, once: true });
    }

    let resizeObserver: ResizeObserver | null = null;
    let settleTimer: number | null = null;

    const timer = window.setTimeout(() => {
      scrollToSavedPosition();
      restoredRef.current = true;
      latestPercentRef.current = initialScrollPercent;
      const targetPage = hasSavedPage ? (initialPageIndex as number) : visibleIndexRef.current;
      visibleIndexRef.current = targetPage;
      onProgressRef.current(initialScrollPercent, targetPage, false);

      // Keep aligned while images above the target page finish loading and expanding
      if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
        resizeObserver = new ResizeObserver(() => {
          if (!userInteractedRef.current) {
            scrollToSavedPosition();
          }
        });
        resizeObserver.observe(containerRef.current);
        settleTimer = window.setTimeout(() => {
          resizeObserver?.disconnect();
          resizeObserver = null;
        }, 2000);
      }
    }, 350);

    return () => {
      window.clearTimeout(timer);
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      if (programmaticClearTimer !== null) window.clearTimeout(programmaticClearTimer);
      resizeObserver?.disconnect();
      for (const evt of interactionEvents) {
        window.removeEventListener(evt, markUserInteracted);
      }
    };
  }, [pages, initialScrollPercent, initialPageIndex]);

  // Observe visible image page index for smart preloading
  useEffect(() => {
    const root = containerRef.current;
    if (!root || pages.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const idx = Number((entry.target as HTMLElement).dataset.pageIndex ?? '0');
            if (Number.isFinite(idx)) {
              visibleIndexRef.current = idx;
              setVisibleIndex(idx);
            }
          }
        }
      },
      { rootMargin: '-20% 0px -20% 0px', threshold: 0.01 }
    );

    const nodes = root.querySelectorAll('[data-page-index]');
    nodes.forEach((node) => observer.observe(node));

    return () => observer.disconnect();
  }, [pages]);

  // Live UI percent updates + trailing debounce persistence so stopping scroll always saves accurately
  useEffect(() => {
    let rafId: number | null = null;
    let persistTimer: number | null = null;
    let lastPersistAt = 0;

    const readCurrentPercent = () =>
      calculatePageProgressPercent(
        containerRef.current,
        pages.length,
        window.scrollY,
        document.documentElement.scrollHeight,
        window.innerHeight
      );

    const flushPersist = () => {
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
        persistTimer = null;
      }
      // Avoid overwriting a saved scroll position during initial StrictMode/pre-restore unmount
      if (!restoredRef.current) return;
      hasPendingPersistRef.current = false;
      const pct = readCurrentPercent();
      latestPercentRef.current = pct;
      lastPersistAt = Date.now();
      onProgressRef.current(pct, visibleIndexRef.current, true);
    };

    const handleScroll = () => {
      if (
        isUnmountingRef.current ||
        isProgrammaticScrollRef.current ||
        !containerRef.current?.isConnected
      ) {
        return;
      }
      if (window.scrollY > 0) {
        restoredRef.current = true;
      }
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0) return;
      const syncPct = readCurrentPercent();
      latestPercentRef.current = syncPct;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          const pct = readCurrentPercent();
          latestPercentRef.current = pct;
          const now = Date.now();
          const shouldPersistNow = now - lastPersistAt >= 500;
          if (shouldPersistNow) {
            lastPersistAt = now;
            hasPendingPersistRef.current = false;
          }
          onProgressRef.current(pct, visibleIndexRef.current, shouldPersistNow);
        });
      }

      // Trailing save guarantees final resting position is persisted after scroll stops
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
      }
      hasPendingPersistRef.current = true;
      persistTimer = window.setTimeout(flushPersist, 200);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPersist();
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('pagehide', flushPersist);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (persistTimer !== null) {
        window.clearTimeout(persistTimer);
        persistTimer = null;
      }
      // On unmount, the reader DOM may already be detached (scrollHeight=0), so never
      // recompute percent from DOM here—flush the last valid scroll percent if pending.
      if (restoredRef.current && hasPendingPersistRef.current) {
        hasPendingPersistRef.current = false;
        onProgressRef.current(latestPercentRef.current, visibleIndexRef.current, true);
      }
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('pagehide', flushPersist);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [pages.length]);

  return (
    <div
      ref={containerRef}
      onClick={onToggleOverlay}
      className="w-full max-w-[820px] mx-auto flex flex-col items-center touch-pan-y select-none bg-black min-h-dvh"
    >
      {pages.map((page, index) => (
        <div
          key={`${page.index}-${page.url}`}
          data-page-index={index}
          className="w-full"
        >
          <SafeImage
            src={page.url}
            alt={`Trang ${index + 1}`}
            referer={page.referer}
            alreadyProxied={page.alreadyProxied}
            proxyUrl={proxyUrl}
            loading={
              index < 3 ||
              (initialPageIndex !== undefined && Math.abs(index - initialPageIndex) <= 3)
                ? 'eager'
                : 'lazy'
            }
            className="w-full h-auto block"
          />
        </div>
      ))}

      {/* Chapter End Controls */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full px-4 py-8 bg-zinc-950 border-t border-zinc-800/80 flex flex-col items-center gap-3 pb-24"
      >
        <p className="text-xs text-zinc-400">Đã hết chương</p>
        <div className="flex items-center gap-3 w-full max-w-md">
          <button
            type="button"
            disabled={!hasPrevChapter}
            onClick={onPrevChapter}
            className="flex-1 flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-zinc-900 border border-zinc-800 text-sm font-medium text-zinc-200 disabled:opacity-35 active:scale-95 transition-all"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Chap trước</span>
          </button>

          <button
            type="button"
            disabled={!hasNextChapter}
            onClick={onNextChapter}
            className="flex-1 flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-indigo-600 text-sm font-semibold text-white disabled:opacity-35 active:scale-95 transition-all"
          >
            <span>Chap sau</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <button
          type="button"
          onClick={onBackToDetail}
          className="text-xs text-zinc-400 hover:text-zinc-200 underline underline-offset-4 mt-1"
        >
          Quay về danh sách chương
        </button>
      </div>
    </div>
  );
}
