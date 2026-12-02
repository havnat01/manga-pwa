import { fetchTextViaProxy, postFormViaProxy } from '../services/fetcher';
import { formatChapterTimeAgo } from './chapters';
import { cleanText, extractImageUrl, parseHtml, queryText, resolveUrl } from './html-helper';
import type {
  AdvancedSearchParams,
  ChapterInfo,
  ComicDetail,
  ComicSummary,
  ExploreCategory,
  PageImage,
} from './types';

export const TRUYENQQ_SOURCE_ID = 'truyenqq';
export const TRUYENQQ_BASE_URL = 'https://truyenqqko.com';

export function normalizeSourceBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error('Vui lòng nhập domain TruyenQQ.');
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error('Domain không hợp lệ. Ví dụ đúng: https://truyenqqko.com');
  }
  if (parsed.protocol !== 'https:') {
    throw new Error('Domain phải sử dụng HTTPS (vd: https://truyenqqko.com).');
  }
  return parsed.origin;
}

export function rewriteTruyenQQOrigin(rawUrl: string, activeBaseUrl: string): string {
  const cleanBase = activeBaseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
  const resolved = resolveUrl(rawUrl, cleanBase);
  if (!resolved) return '';
  try {
    const target = new URL(resolved);
    const active = new URL(cleanBase);
    // Keep saved bookmarks/history working even after TruyenQQ rotates mirror domain
    if (target.hostname.toLowerCase().startsWith('truyenqq') && target.origin !== active.origin) {
      return `${active.origin}${target.pathname}${target.search}`;
    }
    return target.toString();
  } catch {
    return resolved;
  }
}

const CATEGORY_PATHS: Record<ExploreCategory, string> = {
  latest: '/truyen-moi-cap-nhat',
  'top-week': '/top-tuan',
  'top-month': '/top-thang',
  manhwa: '/the-loai/manhwa-49',
  manhua: '/the-loai/manhua-35',
  romance: '/the-loai/romance-36',
};

export function buildTruyenQQCategoryUrl(
  category: ExploreCategory,
  page: number,
  baseUrl = TRUYENQQ_BASE_URL
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
  const safePage = Math.max(1, page);
  const path = CATEGORY_PATHS[category] ?? CATEGORY_PATHS.latest;
  if (category === 'latest' || safePage > 1) {
    return `${cleanBase}${path}/trang-${safePage}`;
  }
  return `${cleanBase}${path}`;
}

export const TRUYENQQ_GENRES: Array<{ id: string; label: string }> = [
  { id: '26', label: 'Action' },
  { id: '27', label: 'Adventure' },
  { id: '62', label: 'Anime' },
  { id: '91', label: 'Chuyển Sinh' },
  { id: '90', label: 'Cổ Đại' },
  { id: '28', label: 'Comedy' },
  { id: '60', label: 'Comic' },
  { id: '99', label: 'Demons' },
  { id: '100', label: 'Detective' },
  { id: '96', label: 'Doujinshi' },
  { id: '29', label: 'Drama' },
  { id: '30', label: 'Fantasy' },
  { id: '45', label: 'Gender Bender' },
  { id: '47', label: 'Harem' },
  { id: '51', label: 'Historical' },
  { id: '44', label: 'Horror' },
  { id: '468', label: 'Huyền Huyễn' },
  { id: '85', label: 'Isekai' },
  { id: '54', label: 'Josei' },
  { id: '69', label: 'Mafia' },
  { id: '58', label: 'Magic' },
  { id: '469', label: 'Manga' },
  { id: '35', label: 'Manhua' },
  { id: '49', label: 'Manhwa' },
  { id: '41', label: 'Martial Arts' },
  { id: '101', label: 'Military' },
  { id: '39', label: 'Mystery' },
  { id: '87', label: 'Ngôn Tình' },
  { id: '95', label: 'One shot' },
  { id: '40', label: 'Psychological' },
  { id: '36', label: 'Romance' },
  { id: '37', label: 'School Life' },
  { id: '43', label: 'Sci-fi' },
  { id: '42', label: 'Seinen' },
  { id: '38', label: 'Shoujo' },
  { id: '98', label: 'Shoujo Ai' },
  { id: '31', label: 'Shounen' },
  { id: '86', label: 'Shounen Ai' },
  { id: '46', label: 'Slice of life' },
  { id: '57', label: 'Sports' },
  { id: '32', label: 'Supernatural' },
  { id: '52', label: 'Tragedy' },
  { id: '82', label: 'Trọng Sinh' },
  { id: '92', label: 'Truyện Màu' },
  { id: '55', label: 'Webtoon' },
  { id: '88', label: 'Xuyên Không' },
];

export const TRUYENQQ_COUNTRIES = [
  { value: '0', label: 'Tất cả' },
  { value: '1', label: 'Trung Quốc' },
  { value: '2', label: 'Việt Nam' },
  { value: '3', label: 'Hàn Quốc' },
  { value: '4', label: 'Nhật Bản' },
  { value: '5', label: 'Mỹ' },
];

export const TRUYENQQ_STATUSES = [
  { value: '-1', label: 'Tất cả' },
  { value: '0', label: 'Đang tiến hành' },
  { value: '2', label: 'Hoàn thành' },
];

export const TRUYENQQ_MIN_CHAPTERS = [
  { value: '0', label: '> 0' },
  { value: '50', label: '>= 50' },
  { value: '100', label: '>= 100' },
  { value: '200', label: '>= 200' },
  { value: '300', label: '>= 300' },
  { value: '400', label: '>= 400' },
  { value: '500', label: '>= 500' },
];

export const TRUYENQQ_SORTS = [
  { value: '0', label: 'Ngày đăng giảm dần' },
  { value: '1', label: 'Ngày đăng tăng dần' },
  { value: '2', label: 'Ngày cập nhật giảm dần' },
  { value: '3', label: 'Ngày cập nhật tăng dần' },
  { value: '4', label: 'Lượt xem giảm dần' },
  { value: '5', label: 'Lượt xem tăng dần' },
];

export const DEFAULT_ADVANCED_SEARCH_PARAMS: AdvancedSearchParams = {
  includeGenres: [],
  excludeGenres: [],
  country: '0',
  status: '-1',
  minChapter: '0',
  sort: '2',
};

export function buildTruyenQQAdvancedSearchUrl(
  params: AdvancedSearchParams,
  page = 1,
  baseUrl = TRUYENQQ_BASE_URL
): string {
  const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
  const safePage = Math.max(1, page);
  const path =
    safePage > 1 ? `/tim-kiem-nang-cao/trang-${safePage}` : '/tim-kiem-nang-cao';
  const query = new URLSearchParams();
  if (params.includeGenres.length > 0) {
    query.set('category', params.includeGenres.join(','));
  }
  if (params.excludeGenres.length > 0) {
    query.set('notcategory', params.excludeGenres.join(','));
  }
  query.set('country', params.country);
  query.set('status', params.status);
  query.set('minchapter', params.minChapter);
  query.set('sort', params.sort);
  return `${cleanBase}${path}?${query.toString()}`;
}

export function parseTruyenQQListHtml(html: string, baseUrl = TRUYENQQ_BASE_URL): ComicSummary[] {
  const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
  const doc = parseHtml(html);
  const cards = Array.from(
    doc.querySelectorAll('.list_grid_out ul.list_grid > li, #list_new > li')
  );
  const items: ComicSummary[] = [];
  const seen = new Set<string>();

  for (const card of cards) {
    const linkEl = card.querySelector('.book_name a');
    const url = resolveUrl(linkEl?.getAttribute('href'), cleanBase);
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const title =
      cleanText(linkEl?.getAttribute('title')) || cleanText(linkEl?.textContent) || 'Không rõ tên';
    const coverUrl = extractImageUrl(card.querySelector('.book_avatar img'), cleanBase);
    const latestChapAnchor = card.querySelector('.last_chapter a');
    const latestChapter = cleanText(latestChapAnchor?.textContent) || undefined;
    const latestChapterUrl =
      resolveUrl(latestChapAnchor?.getAttribute('href'), cleanBase) || undefined;
    const rawTimeAgo = cleanText(card.querySelector('.top-notice .time-ago')?.textContent) || undefined;
    const latestChapterTime = formatChapterTimeAgo(rawTimeAgo);

    items.push({
      id: url,
      sourceId: TRUYENQQ_SOURCE_ID,
      title,
      url,
      coverUrl,
      coverReferer: cleanBase,
      latestChapter,
      latestChapterUrl,
      latestChapterTime,
    });
  }

  return items;
}

export function parseTruyenQQSearchHtml(html: string, baseUrl = TRUYENQQ_BASE_URL): ComicSummary[] {
  const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
  const doc = parseHtml(html);
  const listItems = Array.from(doc.querySelectorAll('li'));
  const results: ComicSummary[] = [];

  for (const li of listItems) {
    if (li.querySelector('.no_result')) continue;
    const anchor = li.querySelector('a');
    const url = resolveUrl(anchor?.getAttribute('href'), cleanBase);
    if (!url) continue;

    const title = cleanText(li.querySelector('.search_info p.name')?.textContent) || 'Không rõ tên';
    const coverUrl = extractImageUrl(li.querySelector('.search_avatar img'), cleanBase);
    const infoParagraphs = li.querySelectorAll('.search_info p');
    const latestChapter =
      infoParagraphs.length > 0
        ? cleanText(infoParagraphs[infoParagraphs.length - 1]?.textContent) || undefined
        : undefined;

    results.push({
      id: url,
      sourceId: TRUYENQQ_SOURCE_ID,
      title,
      url,
      coverUrl,
      coverReferer: cleanBase,
      latestChapter,
    });
  }

  return results;
}

export function parseTruyenQQDetailHtml(
  html: string,
  pageUrl: string,
  baseUrl = TRUYENQQ_BASE_URL
): ComicDetail {
  const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
  const doc = parseHtml(html);

  const title = queryText(doc, '.book_other h1') || 'Không rõ tên';
  const coverUrl = extractImageUrl(doc.querySelector('.book_detail .book_avatar img'), cleanBase);
  const author = queryText(doc, '.list-info li.author p:last-child') || undefined;
  const status = queryText(doc, '.list-info li.status p:last-child') || undefined;

  const descEl = doc.querySelector('.story-detail-info.detail-content');
  let description: string | undefined;
  if (descEl) {
    const paragraphs = Array.from(descEl.querySelectorAll('p'))
      .map((p) => cleanText(p.textContent))
      .filter(Boolean);
    description = paragraphs.length > 0 ? paragraphs.join('\n\n') : cleanText(descEl.textContent);
    if (!description) description = undefined;
  }

  const genres = Array.from(doc.querySelectorAll('.book_other ul.list01 li a'))
    .map((el) => cleanText(el.textContent))
    .filter(Boolean);

  const chapterNodes = Array.from(doc.querySelectorAll('.list_chapter .works-chapter-item'));
  const chapters: ChapterInfo[] = [];

  for (const node of chapterNodes) {
    const anchor = node.querySelector('.name-chap a') ?? node.querySelector('a');
    const chapterUrl = resolveUrl(anchor?.getAttribute('href'), cleanBase);
    if (!chapterUrl) continue;

    const chapterTitle = cleanText(anchor?.textContent) || 'Chương';
    const updatedAt = cleanText(node.querySelector('.time-chap')?.textContent) || undefined;

    chapters.push({
      id: chapterUrl,
      title: chapterTitle,
      url: chapterUrl,
      updatedAt,
    });
  }

  return {
    id: pageUrl,
    sourceId: TRUYENQQ_SOURCE_ID,
    title,
    url: pageUrl,
    coverUrl,
    coverReferer: cleanBase,
    author,
    status,
    description,
    genres,
    chapters,
  };
}

export function parseTruyenQQChapterPagesHtml(
  html: string,
  baseUrl = TRUYENQQ_BASE_URL,
  skipFirstAndLastPage = true
): PageImage[] {
  const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
  const doc = parseHtml(html);
  const imgs = Array.from(doc.querySelectorAll('.chapter_content .page-chapter img'));
  const rawUrls: string[] = [];

  for (const img of imgs) {
    const url = extractImageUrl(img, cleanBase);
    if (url) rawUrls.push(url);
  }

  // Optionally drop first and last page (TruyenQQ inserts ad/promo banners at start & end of chapters)
  const trimmedUrls =
    skipFirstAndLastPage && rawUrls.length > 2 ? rawUrls.slice(1, -1) : rawUrls;

  return trimmedUrls.map((url, index) => ({
    index,
    url,
    referer: cleanBase,
  }));
}

export class TruyenQQSource {
  readonly id = TRUYENQQ_SOURCE_ID;
  readonly name = 'TruyenQQ';

  async getByCategory(
    category: ExploreCategory,
    page: number,
    proxyUrl: string,
    signal?: AbortSignal,
    baseUrl = TRUYENQQ_BASE_URL
  ): Promise<ComicSummary[]> {
    const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
    const targetUrl = buildTruyenQQCategoryUrl(category, page, cleanBase);
    const html = await fetchTextViaProxy(targetUrl, proxyUrl, cleanBase, signal);
    return parseTruyenQQListHtml(html, cleanBase);
  }

  async search(
    query: string,
    page: number,
    proxyUrl: string,
    signal?: AbortSignal,
    baseUrl = TRUYENQQ_BASE_URL
  ): Promise<ComicSummary[]> {
    const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
    const trimmed = query.trim();
    if (!trimmed) return this.getByCategory('latest', page, proxyUrl, signal, cleanBase);
    if (page > 1) return [];

    const html = await postFormViaProxy(
      `${cleanBase}/frontend/search/search`,
      { search: trimmed, type: '0' },
      proxyUrl,
      `${cleanBase}/doc-truyen`,
      signal
    );
    return parseTruyenQQSearchHtml(html, cleanBase);
  }

  async advancedSearch(
    params: AdvancedSearchParams,
    page: number,
    proxyUrl: string,
    signal?: AbortSignal,
    baseUrl = TRUYENQQ_BASE_URL
  ): Promise<ComicSummary[]> {
    const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
    const targetUrl = buildTruyenQQAdvancedSearchUrl(params, page, cleanBase);
    const html = await fetchTextViaProxy(targetUrl, proxyUrl, cleanBase, signal);
    return parseTruyenQQListHtml(html, cleanBase);
  }

  async getComicDetail(
    idOrUrl: string,
    proxyUrl: string,
    signal?: AbortSignal,
    baseUrl = TRUYENQQ_BASE_URL
  ): Promise<ComicDetail> {
    const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
    const targetUrl = rewriteTruyenQQOrigin(idOrUrl, cleanBase);
    const html = await fetchTextViaProxy(targetUrl, proxyUrl, cleanBase, signal);
    return parseTruyenQQDetailHtml(html, targetUrl, cleanBase);
  }

  async getChapterPages(
    chapterIdOrUrl: string,
    proxyUrl: string,
    signal?: AbortSignal,
    baseUrl = TRUYENQQ_BASE_URL,
    skipFirstAndLastPage = true
  ): Promise<PageImage[]> {
    const cleanBase = baseUrl.replace(/\/+$/, '') || TRUYENQQ_BASE_URL;
    const targetUrl = rewriteTruyenQQOrigin(chapterIdOrUrl, cleanBase);
    const html = await fetchTextViaProxy(targetUrl, proxyUrl, cleanBase, signal);
    return parseTruyenQQChapterPagesHtml(html, cleanBase, skipFirstAndLastPage);
  }
}

export const truyenqqSource = new TruyenQQSource();
