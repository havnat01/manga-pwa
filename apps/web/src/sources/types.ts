export type ExploreCategory =
  | 'latest'
  | 'top-week'
  | 'top-month'
  | 'manhwa'
  | 'manhua'
  | 'romance';

export interface ComicSummary {
  id: string;
  sourceId: string;
  title: string;
  url: string;
  coverUrl: string;
  coverReferer?: string;
  latestChapter?: string;
  latestChapterUrl?: string;
  latestChapterTime?: string;
  author?: string;
}

export interface ChapterInfo {
  id: string;
  title: string;
  chapterNumber?: string;
  url: string;
  updatedAt?: string;
}

export interface ComicDetail {
  id: string;
  sourceId: string;
  title: string;
  url: string;
  coverUrl: string;
  coverReferer?: string;
  author?: string;
  status?: string;
  description?: string;
  genres: string[];
  chapters: ChapterInfo[];
}

export interface PageImage {
  index: number;
  url: string;
  referer?: string;
  alreadyProxied?: boolean;
}

export interface AdvancedSearchParams {
  includeGenres: string[];
  excludeGenres: string[];
  country: string;
  status: string;
  minChapter: string;
  sort: string;
}
