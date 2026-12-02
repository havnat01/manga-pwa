import { describe, expect, it } from 'vitest';
import {
  formatChapterTimeAgo,
  formatRelativeTime,
  getAdjacentChapters,
  hasNewerChapter,
  normalizeChaptersNewestFirst,
  parseChapterUpdatedAt,
} from './chapters';
import { extractImageUrl, resolveUrl } from './html-helper';
import {
  buildTruyenQQAdvancedSearchUrl,
  buildTruyenQQCategoryUrl,
  DEFAULT_ADVANCED_SEARCH_PARAMS,
  normalizeSourceBaseUrl,
  parseTruyenQQChapterPagesHtml,
  parseTruyenQQDetailHtml,
  parseTruyenQQListHtml,
  parseTruyenQQSearchHtml,
  rewriteTruyenQQOrigin,
} from './truyenqq';

describe('html-helper', () => {
  it('resolves relative, protocol-relative, and absolute URLs', () => {
    expect(resolveUrl('/truyen/abc.html', 'https://example.com')).toBe(
      'https://example.com/truyen/abc.html'
    );
    expect(resolveUrl('//cdn.example.com/1.jpg', 'https://example.com')).toBe(
      'https://cdn.example.com/1.jpg'
    );
    expect(resolveUrl('https://other.com/img.png', 'https://example.com')).toBe(
      'https://other.com/img.png'
    );
  });

  it('prefers data-src over lazy placeholder gifs', () => {
    const doc = new DOMParser().parseFromString(
      '<img src="data:image/gif;base64,R0lGOD" data-src="/uploads/cover.jpg" />',
      'text/html'
    );
    const img = doc.querySelector('img');
    expect(extractImageUrl(img, 'https://example.com')).toBe(
      'https://example.com/uploads/cover.jpg'
    );
  });
});

describe('chapters normalization & navigation', () => {
  it('reverses ascending chapter lists to newest-first and computes neighbors accurately', () => {
    const ascending = [
      { id: 'c1', title: 'Chap 1', url: 'c1' },
      { id: 'c2', title: 'Chap 2', url: 'c2' },
      { id: 'c3', title: 'Chap 3', url: 'c3' },
    ];
    const normalized = normalizeChaptersNewestFirst(ascending);
    expect(normalized.map((c) => c.id)).toEqual(['c3', 'c2', 'c1']);

    const nav = getAdjacentChapters(normalized, 'c2');
    expect(nav.prevChapter?.id).toBe('c1');
    expect(nav.nextChapter?.id).toBe('c3');
  });

  it('detects newer chapters accurately compared to last read chapter', () => {
    expect(hasNewerChapter('c145', 'Chương 145', 'c144', 'Chương 144')).toBe(true);
    expect(hasNewerChapter('c144', 'Chương 144', 'c144', 'Chương 144')).toBe(false);
    expect(hasNewerChapter('c143', 'Chương 143', 'c144', 'Chương 144')).toBe(false);
    expect(hasNewerChapter('c144', 'Chương 144', undefined, undefined)).toBe(false);
  });
});

describe('TruyenQQ category URLs & parsers', () => {
  it('normalizes source baseUrl and rewrites old bookmark/chapter domains cleanly', () => {
    expect(normalizeSourceBaseUrl('truyenqqmoi.com/doc-truyen')).toBe('https://truyenqqmoi.com');
    expect(normalizeSourceBaseUrl('https://truyenqqko.com/')).toBe('https://truyenqqko.com');
    expect(() => normalizeSourceBaseUrl('http://truyenqqko.com')).toThrow();

    expect(
      rewriteTruyenQQOrigin(
        'https://truyenqqko.com/truyen-tranh/spy-7004',
        'https://truyenqqmoi.com'
      )
    ).toBe('https://truyenqqmoi.com/truyen-tranh/spy-7004');
  });

  it('builds category URLs for latest, top, and genre tabs', () => {
    expect(buildTruyenQQCategoryUrl('latest', 1)).toBe(
      'https://truyenqqko.com/truyen-moi-cap-nhat/trang-1'
    );
    expect(buildTruyenQQCategoryUrl('top-week', 1)).toBe('https://truyenqqko.com/top-tuan');
    expect(buildTruyenQQCategoryUrl('top-week', 2)).toBe('https://truyenqqko.com/top-tuan/trang-2');
    expect(buildTruyenQQCategoryUrl('top-month', 1)).toBe('https://truyenqqko.com/top-thang');
    expect(buildTruyenQQCategoryUrl('top-month', 3)).toBe(
      'https://truyenqqko.com/top-thang/trang-3'
    );
    expect(buildTruyenQQCategoryUrl('manhwa', 1)).toBe(
      'https://truyenqqko.com/the-loai/manhwa-49'
    );
    expect(buildTruyenQQCategoryUrl('manhwa', 2)).toBe(
      'https://truyenqqko.com/the-loai/manhwa-49/trang-2'
    );
    expect(buildTruyenQQCategoryUrl('manhua', 1)).toBe(
      'https://truyenqqko.com/the-loai/manhua-35'
    );
    expect(buildTruyenQQCategoryUrl('romance', 1)).toBe(
      'https://truyenqqko.com/the-loai/romance-36'
    );
  });

  it('parses latest/top grid, search results, comic detail, and chapter pages', () => {
    const listHtml = `
      <div class="list_grid_out">
        <ul class="list_grid grid">
          <li>
            <div class="book_avatar">
              <a href="/truyen-tranh/gia-dinh-diep-vien-7004">
                <img src="https://i.hinhhinh.com/ebook/190x247/spy-x-family.jpg" alt="Spy x Family" />
              </a>
              <div class="top-notice"><span class="time-ago">6 Phút Trước</span></div>
            </div>
            <div class="book_info">
              <div class="book_name"><h3><a title="Gia Đình Điệp Viên" href="/truyen-tranh/gia-dinh-diep-vien-7004">Gia Đình Điệp Viên</a></h3></div>
              <div class="last_chapter"><a href="/truyen-tranh/gia-dinh-diep-vien-7004-chap-144">Chương 144</a></div>
            </div>
          </li>
        </ul>
      </div>
    `;
    const latest = parseTruyenQQListHtml(listHtml);
    expect(latest).toHaveLength(1);
    expect(latest[0]).toMatchObject({
      sourceId: 'truyenqq',
      title: 'Gia Đình Điệp Viên',
      url: 'https://truyenqqko.com/truyen-tranh/gia-dinh-diep-vien-7004',
      coverUrl: 'https://i.hinhhinh.com/ebook/190x247/spy-x-family.jpg',
      coverReferer: 'https://truyenqqko.com',
      latestChapter: 'Chương 144',
      latestChapterUrl: 'https://truyenqqko.com/truyen-tranh/gia-dinh-diep-vien-7004-chap-144',
      latestChapterTime: '6 phút trước',
    });

    const searchHtml = `
      <li>
        <a href="https://truyenqqko.com/truyen-tranh/gia-dinh-diep-vien-7004">
          <div class="search_avatar"><img src="https://i.hinhhinh.com/ebook/80x105/spy.jpg"></div>
          <div class="search_info">
            <p class="name">Gia Đình Điệp Viên</p>
            <p class="name_other"></p>
            <p>Chương 144</p>
          </div>
        </a>
      </li>
      <li><div class="no_result">Không Tìm Thấy Kết Quả Nào!</div></li>
    `;
    const searched = parseTruyenQQSearchHtml(searchHtml);
    expect(searched).toHaveLength(1);
    expect(searched[0].latestChapter).toBe('Chương 144');

    const detailHtml = `
      <div class="book_detail">
        <div class="book_avatar"><img src="https://i.hinhhinh.com/ebook/190x247/spy.jpg" /></div>
        <div class="book_other">
          <h1>Gia Đình Điệp Viên</h1>
          <ul class="list-info">
            <li class="author row"><p class="name">Tác giả</p><p><a href="/tac-gia/endou">Endou Tatsuya</a></p></li>
            <li class="status row"><p class="name">Tình trạng</p><p>Đang ra</p></li>
          </ul>
          <ul class="list01"><li class="li03"><a href="/the-loai/action">Action</a></li></ul>
        </div>
      </div>
      <div class="story-detail-info detail-content"><p>Giới thiệu truyện</p></div>
      <div class="list_chapter">
        <div class="works-chapter-item">
          <div class="name-chap"><a href="/truyen-tranh/gia-dinh-diep-vien-7004-chap-144">Chương 144</a></div>
          <div class="time-chap">29/11/2026</div>
        </div>
      </div>
    `;
    const detail = parseTruyenQQDetailHtml(
      detailHtml,
      'https://truyenqqko.com/truyen-tranh/gia-dinh-diep-vien-7004'
    );
    expect(detail.author).toBe('Endou Tatsuya');
    expect(detail.status).toBe('Đang ra');
    expect(detail.genres).toEqual(['Action']);
    expect(detail.description).toBe('Giới thiệu truyện');
    expect(detail.chapters[0]).toMatchObject({
      title: 'Chương 144',
      url: 'https://truyenqqko.com/truyen-tranh/gia-dinh-diep-vien-7004-chap-144',
      updatedAt: '29/11/2026',
    });

    const chapterHtml = `
      <div class="chapter_content">
        <div id="page_0" class="page-chapter"><img src="https://i178.truyenvua.com/7004/144/ad-first.jpg" /></div>
        <div id="page_1" class="page-chapter">
          <img class="lazy" src="https://i178.truyenvua.com/7004/144/1.jpg" data-original="https://i178.truyenvua.com/7004/144/1.jpg?r=r8645456" />
        </div>
        <div id="page_2" class="page-chapter">
          <img class="lazy" src="https://i178.truyenvua.com/7004/144/2.jpg" data-original="https://i178.truyenvua.com/7004/144/2.jpg?r=r8645456" />
        </div>
        <div id="page_3" class="page-chapter"><img src="https://i178.truyenvua.com/7004/144/ad-last.jpg" /></div>
      </div>
    `;
    const pages = parseTruyenQQChapterPagesHtml(chapterHtml);
    expect(pages).toEqual([
      {
        index: 0,
        url: 'https://i178.truyenvua.com/7004/144/1.jpg?r=r8645456',
        referer: 'https://truyenqqko.com',
      },
      {
        index: 1,
        url: 'https://i178.truyenvua.com/7004/144/2.jpg?r=r8645456',
        referer: 'https://truyenqqko.com',
      },
    ]);

    const shortChapterHtml = `
      <div class="chapter_content">
        <div id="page_0" class="page-chapter"><img src="https://i178.truyenvua.com/7004/1/0.jpg" /></div>
        <div id="page_1" class="page-chapter"><img src="https://i178.truyenvua.com/7004/1/1.jpg" /></div>
      </div>
    `;
    expect(parseTruyenQQChapterPagesHtml(shortChapterHtml)).toHaveLength(2);
    expect(parseTruyenQQChapterPagesHtml(chapterHtml, undefined, false)).toHaveLength(4);
  });

  it('parses chapter updatedAt timestamps for library sorting', () => {
    const now = new Date(2026, 10, 30, 12, 0, 0).getTime();
    expect(parseChapterUpdatedAt('Vừa xong', now)).toBe(now);
    expect(parseChapterUpdatedAt('2 giờ trước', now)).toBe(now - 2 * 3_600_000);
    expect(parseChapterUpdatedAt('3 ngày trước', now)).toBe(now - 3 * 86_400_000);
    expect(parseChapterUpdatedAt('29/11/2026', now)).toBe(new Date(2026, 10, 29, 0, 0).getTime());
    expect(parseChapterUpdatedAt('14:30 29/11/2026', now)).toBe(
      new Date(2026, 10, 29, 14, 30).getTime()
    );
    expect(parseChapterUpdatedAt('')).toBeUndefined();
  });

  it('formats relative time labels accurately', () => {
    const now = new Date(2026, 11, 1, 12, 0, 0).getTime();
    expect(formatRelativeTime(now - 20_000, now)).toBe('Vừa xong');
    expect(formatRelativeTime(now - 15 * 60_000, now)).toBe('15 phút trước');
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe('3 giờ trước');
    expect(formatRelativeTime(now - 2 * 86_400_000, now)).toBe('2 ngày trước');
    expect(formatChapterTimeAgo('01/12/2026', now)).toBe('Hôm nay');
    expect(formatChapterTimeAgo('30/11/2026', now)).toBe('Hôm qua');
    expect(formatChapterTimeAgo('29/11/2026', now)).toBe('2 ngày trước');
  });

  it('builds TruyenQQ advanced search URLs with genres, exclusions, filters, and pagination', () => {
    expect(buildTruyenQQAdvancedSearchUrl(DEFAULT_ADVANCED_SEARCH_PARAMS, 1)).toBe(
      'https://truyenqqko.com/tim-kiem-nang-cao?country=0&status=-1&minchapter=0&sort=2'
    );
    expect(
      buildTruyenQQAdvancedSearchUrl(
        {
          includeGenres: ['26', '27'],
          excludeGenres: ['44'],
          country: '4',
          status: '0',
          minChapter: '50',
          sort: '4',
        },
        3,
        'https://truyenqqmoi.com/'
      )
    ).toBe(
      'https://truyenqqmoi.com/tim-kiem-nang-cao/trang-3?category=26%2C27&notcategory=44&country=4&status=0&minchapter=50&sort=4'
    );
  });
});
