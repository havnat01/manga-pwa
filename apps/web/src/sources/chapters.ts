import type { ChapterInfo } from './types';

function extractLeadingNumber(text: string): number | null {
  const match = text.match(/(\d+(?:\.\d+)?)/);
  return match ? Number(match[1]) : null;
}

/**
 * Ensures chapter lists are ordered newest-first regardless of source order.
 * Detects ascending order when first numeric chapter < last numeric chapter.
 */
export function normalizeChaptersNewestFirst(chapters: ChapterInfo[]): ChapterInfo[] {
  if (chapters.length < 2) return chapters;
  const firstNum = extractLeadingNumber(chapters[0].chapterNumber ?? chapters[0].title);
  const lastNum = extractLeadingNumber(
    chapters[chapters.length - 1].chapterNumber ?? chapters[chapters.length - 1].title
  );
  if (firstNum !== null && lastNum !== null && firstNum < lastNum) {
    return [...chapters].reverse();
  }
  return chapters;
}

/**
 * Given chapters ordered newest-first (index 0 = latest, last = Chap 1):
 * - prevChapter: chronologically earlier chapter (index + 1)
 * - nextChapter: chronologically next chapter (index - 1)
 */
export function getAdjacentChapters(
  newestFirstChapters: ChapterInfo[],
  currentChapterId: string
): {
  currentIndex: number;
  currentChapter?: ChapterInfo;
  prevChapter?: ChapterInfo;
  nextChapter?: ChapterInfo;
} {
  const currentIndex = newestFirstChapters.findIndex((c) => c.id === currentChapterId);
  if (currentIndex === -1) {
    return { currentIndex: -1 };
  }
  return {
    currentIndex,
    currentChapter: newestFirstChapters[currentIndex],
    prevChapter: newestFirstChapters[currentIndex + 1],
    nextChapter: newestFirstChapters[currentIndex - 1],
  };
}

/**
 * Determines whether the comic has a newer chapter available compared to the last read chapter.
 */
export function hasNewerChapter(
  latestChapterId?: string,
  latestChapterTitle?: string,
  lastReadChapterId?: string,
  lastReadChapterTitle?: string
): boolean {
  if (!latestChapterId || !lastReadChapterId) return false;
  if (latestChapterId === lastReadChapterId) return false;

  const latestNum = latestChapterTitle ? extractLeadingNumber(latestChapterTitle) : null;
  const readNum = lastReadChapterTitle ? extractLeadingNumber(lastReadChapterTitle) : null;
  if (latestNum !== null && readNum !== null) {
    return latestNum > readNum;
  }

  return true;
}

/**
 * Parses TruyenQQ chapter update time strings (e.g. "29/11/2026", "14:30 29/11/2026",
 * "2 giờ trước", "3 ngày trước", "Vừa xong") into a epoch-ms timestamp for sorting.
 */
export function parseChapterUpdatedAt(
  text?: string,
  referenceNow = Date.now()
): number | undefined {
  if (!text) return undefined;
  const trimmed = text.trim();
  if (!trimmed) return undefined;

  const lower = trimmed.toLowerCase();
  if (lower.includes('vừa xong') || lower.includes('mới đây')) {
    return referenceNow;
  }

  const relMatch = lower.match(
    /(\d+)\s*(giây|phút|giờ|ngày|tuần|tháng|năm)\s*trước/
  );
  if (relMatch) {
    const amount = Number(relMatch[1]);
    const unit = relMatch[2];
    const unitMs: Record<string, number> = {
      giây: 1000,
      phút: 60_000,
      giờ: 3_600_000,
      ngày: 86_400_000,
      tuần: 7 * 86_400_000,
      tháng: 30 * 86_400_000,
      năm: 365 * 86_400_000,
    };
    const factor = unitMs[unit];
    if (factor && Number.isFinite(amount)) {
      return referenceNow - amount * factor;
    }
  }

  const timeMatch = trimmed.match(/(\d{1,2}):(\d{2})/);
  const dateMatch = trimmed.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
  if (dateMatch) {
    const day = Number(dateMatch[1]);
    const month = Number(dateMatch[2]);
    const year = Number(dateMatch[3]);
    const hours = timeMatch ? Number(timeMatch[1]) : 0;
    const minutes = timeMatch ? Number(timeMatch[2]) : 0;
    const ms = new Date(year, month - 1, day, hours, minutes).getTime();
    if (!Number.isNaN(ms)) return ms;
  }

  const isoMs = Date.parse(trimmed);
  return Number.isNaN(isoMs) ? undefined : isoMs;
}

/**
 * Formats an epoch-ms timestamp into a Vietnamese relative time string
 * such as "Vừa xong", "6 phút trước", "2 giờ trước", "1 ngày trước".
 */
export function formatRelativeTime(
  timestampMs?: number,
  referenceNow = Date.now()
): string | undefined {
  if (timestampMs === undefined || !Number.isFinite(timestampMs)) return undefined;
  const diffMs = Math.max(0, referenceNow - timestampMs);
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return 'Vừa xong';

  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} phút trước`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;

  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} ngày trước`;

  const months = Math.floor(days / 30);
  if (months < 12) return `${months} tháng trước`;

  const years = Math.floor(days / 365);
  return `${years} năm trước`;
}

const DATE_ONLY_REGEX = /^\d{1,2}[/-]\d{1,2}[/-]\d{4}$/;

export function isDateOnlyChapterTime(text?: string): boolean {
  if (!text) return false;
  return DATE_ONLY_REGEX.test(text.trim());
}

/**
 * Normalizes a raw chapter time string (e.g. "6 Phút Trước" or "29/11/2026")
 * into a consistent relative time label when parseable.
 * For date-only strings without hours/minutes, compares calendar days
 * ("Hôm nay", "Hôm qua", "N ngày trước") instead of assuming 00:00.
 */
export function formatChapterTimeAgo(
  raw?: string,
  referenceNow = Date.now()
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  if (isDateOnlyChapterTime(trimmed)) {
    const match = trimmed.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (match) {
      const day = Number(match[1]);
      const month = Number(match[2]);
      const year = Number(match[3]);
      const targetMidnight = new Date(year, month - 1, day).getTime();
      const refDate = new Date(referenceNow);
      const refMidnight = new Date(
        refDate.getFullYear(),
        refDate.getMonth(),
        refDate.getDate()
      ).getTime();
      const diffDays = Math.round((refMidnight - targetMidnight) / 86_400_000);
      if (diffDays <= 0) return 'Hôm nay';
      if (diffDays === 1) return 'Hôm qua';
      if (diffDays < 30) return `${diffDays} ngày trước`;
      if (diffDays < 365) return `${Math.floor(diffDays / 30)} tháng trước`;
      return `${Math.floor(diffDays / 365)} năm trước`;
    }
  }

  const parsed = parseChapterUpdatedAt(trimmed, referenceNow);
  if (parsed !== undefined) {
    return formatRelativeTime(parsed, referenceNow);
  }
  return trimmed;
}
