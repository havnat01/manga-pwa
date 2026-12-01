import { Bookmark, BookmarkCheck, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import type { ComicSummary } from '../sources/types';
import { SafeImage } from './SafeImage';

interface ComicCardProps {
  comic: ComicSummary;
  badgeText?: string;
  rank?: number;
  bookmarked?: boolean;
  onToggleBookmark?: (comic: ComicSummary) => void;
}

function getRankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-amber-500 text-zinc-950 border-amber-300/60';
  if (rank === 2) return 'bg-zinc-300 text-zinc-950 border-white/60';
  if (rank === 3) return 'bg-orange-400 text-zinc-950 border-orange-200/60';
  return 'bg-black/75 text-zinc-200 border-white/15';
}

export function ComicCard({
  comic,
  badgeText,
  rank,
  bookmarked = false,
  onToggleBookmark,
}: ComicCardProps) {
  const { settings } = useApp();
  const detailUrl = `/comic?id=${encodeURIComponent(comic.id)}`;
  const chapterLabel = badgeText || comic.latestChapter;

  return (
    <div className="group relative flex flex-col rounded-xl bg-zinc-900/75 border border-zinc-800/80 overflow-hidden shadow-sm hover:border-indigo-500/50 transition-all">
      {onToggleBookmark && (
        <button
          type="button"
          onClick={() => onToggleBookmark(comic)}
          aria-pressed={bookmarked}
          aria-label={
            bookmarked
              ? `Bỏ ${comic.title} khỏi tủ truyện`
              : `Thêm ${comic.title} vào tủ truyện`
          }
          title={bookmarked ? 'Đã có trong tủ truyện (bấm để bỏ)' : 'Thêm nhanh vào tủ truyện'}
          className={`absolute top-2 right-2 z-10 flex h-8 w-8 items-center justify-center rounded-lg border backdrop-blur-sm transition-all active:scale-90 ${
            bookmarked
              ? 'bg-indigo-600/95 text-white border-indigo-400/60 shadow-md'
              : 'bg-black/65 hover:bg-black/85 text-zinc-200 border-white/15'
          }`}
        >
          {bookmarked ? (
            <BookmarkCheck className="w-4 h-4" />
          ) : (
            <Bookmark className="w-4 h-4" />
          )}
        </button>
      )}

      <Link to={detailUrl} className="flex flex-col flex-1 active:scale-[0.98] transition-transform">
        <div className="relative aspect-[3/4] w-full bg-zinc-900 overflow-hidden">
          <SafeImage
            src={comic.coverUrl}
            alt={comic.title}
            referer={comic.coverReferer}
            alreadyProxied={comic.coverUrl.includes('/image?') || comic.coverUrl.startsWith('data:')}
            proxyUrl={settings.proxyUrl}
            loading="eager"
            wrapperClassName="w-full h-full"
            className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />

          {/* Subtle bottom contrast gradient for chapter pill */}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />

          {typeof rank === 'number' && (
            <span
              className={`absolute top-2 left-2 rounded-md border px-1.5 py-0.5 text-[11px] font-bold leading-none shadow-sm backdrop-blur-sm ${getRankBadgeClass(
                rank
              )}`}
            >
              #{rank}
            </span>
          )}

          {chapterLabel && (
            <span className="absolute bottom-2 left-2 max-w-[calc(100%-16px)] truncate rounded-md bg-black/75 backdrop-blur-sm px-2 py-0.5 text-[11px] font-medium text-indigo-200 border border-white/10">
              {chapterLabel}
            </span>
          )}
        </div>

        <div className="px-2.5 py-2 bg-zinc-900/90">
          <h3 className="h-[36px] text-[13px] font-semibold leading-[18px] text-zinc-100 line-clamp-2 overflow-hidden">
            {comic.title}
          </h3>
          {comic.latestChapterTime && (
            <p className="mt-1 flex items-center gap-1 text-[11px] text-zinc-400 truncate">
              <Clock className="w-3 h-3 shrink-0 text-zinc-500" />
              <span className="truncate">{comic.latestChapterTime}</span>
            </p>
          )}
        </div>
      </Link>
    </div>
  );
}
