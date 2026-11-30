import { ArrowLeft, BookMarked, ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { ChapterInfo } from '../../sources/types';

interface ReaderOverlayProps {
  visible: boolean;
  comicTitle: string;
  chapters: ChapterInfo[];
  currentChapterId: string;
  progressPercent: number;
  hasPrevChapter: boolean;
  hasNextChapter: boolean;
  onBack: () => void;
  onSelectChapter: (chapterId: string) => void;
  onPrevChapter: () => void;
  onNextChapter: () => void;
}

export function ReaderOverlay({
  visible,
  comicTitle,
  chapters,
  currentChapterId,
  progressPercent,
  hasPrevChapter,
  hasNextChapter,
  onBack,
  onSelectChapter,
  onPrevChapter,
  onNextChapter,
}: ReaderOverlayProps) {
  const clampedProgress = Math.min(100, Math.max(0, progressPercent));

  return (
    <>
      {/* Top Immersion Header */}
      <header
        className={`fixed top-0 inset-x-0 z-40 pt-safe bg-[#0b0b0f]/92 backdrop-blur-md border-b border-zinc-800/80 transition-all duration-200 ${
          visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-full pointer-events-none'
        }`}
      >
        <div className="max-w-4xl mx-auto px-3 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={onBack}
              aria-label="Quay lại chi tiết truyện"
              className="p-2 -ml-1 rounded-lg text-zinc-200 hover:bg-zinc-800 active:bg-zinc-700"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0 flex-1">
              <p className="text-xs text-zinc-400 truncate">{comicTitle}</p>
              <select
                aria-label="Chọn chương"
                value={currentChapterId}
                onChange={(e) => onSelectChapter(e.target.value)}
                className="bg-transparent text-sm font-semibold text-zinc-100 focus:outline-none max-w-full truncate"
              >
                {chapters.map((ch) => (
                  <option key={ch.id} value={ch.id} className="bg-zinc-900 text-zinc-100">
                    {ch.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Link
            to="/library"
            aria-label="Về tủ truyện"
            title="Về tủ truyện"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs font-medium text-zinc-200 hover:bg-zinc-800 active:bg-zinc-700 shrink-0"
          >
            <BookMarked className="w-4 h-4 text-indigo-400" />
            <span className="hidden sm:inline">Tủ truyện</span>
          </Link>
        </div>
      </header>

      {/* Full-width Chapter Progress Bar (under header when visible, pinned at top when hidden) */}
      <div
        role="progressbar"
        aria-label="Tiến độ đọc chương"
        aria-valuenow={clampedProgress}
        aria-valuemin={0}
        aria-valuemax={100}
        className={`fixed inset-x-0 z-50 h-[3px] bg-zinc-800/70 pointer-events-none transition-all duration-200 ${
          visible
            ? 'top-[calc(3.5rem+env(safe-area-inset-top,0px))]'
            : 'top-[env(safe-area-inset-top,0px)]'
        }`}
      >
        <div
          className="h-full bg-indigo-500 transition-[width] duration-150"
          style={{ width: `${clampedProgress}%` }}
        />
      </div>

      {/* Bottom Thumb-Friendly Control Bar */}
      <footer
        className={`fixed bottom-0 inset-x-0 z-40 pb-safe bg-[#0b0b0f]/92 backdrop-blur-md border-t border-zinc-800/80 transition-all duration-200 ${
          visible ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-full pointer-events-none'
        }`}
      >
        <div className="max-w-4xl mx-auto px-3 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={!hasPrevChapter}
            onClick={onPrevChapter}
            className="flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-sm font-medium text-zinc-100 disabled:opacity-35 active:scale-95 transition-all"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Chap trước</span>
          </button>

          <button
            type="button"
            disabled={!hasNextChapter}
            onClick={onNextChapter}
            className="flex items-center gap-1 px-3.5 py-2.5 rounded-xl bg-indigo-600 text-sm font-medium text-white disabled:opacity-35 active:scale-95 transition-all"
          >
            <span>Chap sau</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </>
  );
}
