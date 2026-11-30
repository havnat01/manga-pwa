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
