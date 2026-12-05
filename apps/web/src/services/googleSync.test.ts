import { describe, expect, it } from 'vitest';
import { mergeSyncPayloads, type CloudSyncPayload } from './googleSync';

describe('mergeSyncPayloads', () => {
  it('merges bookmarks and history from local and remote, keeping newer entries', () => {
    const local: CloudSyncPayload = {
      version: 2,
      updatedAt: 2000,
      bookmarks: [
        {
          key: 'truyenqq:comic-a',
          sourceId: 'truyenqq',
          comicId: 'comic-a',
          title: 'Comic A',
          url: 'https://truyenqqko.com/truyen-tranh/comic-a',
          coverUrl: 'https://example.com/a.jpg',
          addedAt: 1000,
          latestChapterTitle: 'Chương 10',
          lastCheckedAt: 1500,
        },
      ],
      history: [
        {
          key: 'truyenqq:comic-a',
          sourceId: 'truyenqq',
          comicId: 'comic-a',
          title: 'Comic A',
          url: 'https://truyenqqko.com/truyen-tranh/comic-a',
          coverUrl: 'https://example.com/a.jpg',
          chapterId: 'chap-10',
          chapterTitle: 'Chương 10',
          scrollPercent: 40,
          updatedAt: 1800,
        },
      ],
      tombstones: [],
    };

    const remote: CloudSyncPayload = {
      version: 2,
      updatedAt: 2500,
      bookmarks: [
        {
          key: 'truyenqq:comic-a',
          sourceId: 'truyenqq',
          comicId: 'comic-a',
          title: 'Comic A',
          url: 'https://truyenqqko.com/truyen-tranh/comic-a',
          coverUrl: 'https://example.com/a.jpg',
          addedAt: 900,
          latestChapterTitle: 'Chương 12',
          lastCheckedAt: 2400,
        },
        {
          key: 'truyenqq:comic-b',
          sourceId: 'truyenqq',
          comicId: 'comic-b',
          title: 'Comic B',
          url: 'https://truyenqqko.com/truyen-tranh/comic-b',
          coverUrl: 'https://example.com/b.jpg',
          addedAt: 1200,
        },
      ],
      history: [
        {
          key: 'truyenqq:comic-a',
          sourceId: 'truyenqq',
          comicId: 'comic-a',
          title: 'Comic A',
          url: 'https://truyenqqko.com/truyen-tranh/comic-a',
          coverUrl: 'https://example.com/a.jpg',
          chapterId: 'chap-12',
          chapterTitle: 'Chương 12',
          scrollPercent: 85,
          updatedAt: 2400,
        },
      ],
      tombstones: [],
    };

    const merged = mergeSyncPayloads(local, remote, 3000);
    expect(merged.bookmarks).toHaveLength(2);
    const comicA = merged.bookmarks.find((b) => b.key === 'truyenqq:comic-a');
    expect(comicA?.latestChapterTitle).toBe('Chương 12');
    expect(comicA?.addedAt).toBe(900);

    expect(merged.history).toHaveLength(1);
    expect(merged.history[0].chapterId).toBe('chap-12');
    expect(merged.history[0].scrollPercent).toBe(85);
  });

  it('respects tombstones for deleted bookmarks unless re-added later', () => {
    const now = 5000;
    const local: CloudSyncPayload = {
      version: 2,
      updatedAt: now,
      bookmarks: [
        {
          key: 'truyenqq:readded',
          sourceId: 'truyenqq',
          comicId: 'readded',
          title: 'Readded',
          url: 'https://truyenqqko.com/truyen-tranh/readded',
          coverUrl: 'https://example.com/r.jpg',
          addedAt: 4000,
        },
      ],
      history: [],
      tombstones: [
        {
          key: 'bookmark:truyenqq:deleted',
          type: 'bookmark',
          deletedAt: 3500,
        },
      ],
    };

    const remote: CloudSyncPayload = {
      version: 2,
      updatedAt: 3000,
      bookmarks: [
        {
          key: 'truyenqq:deleted',
          sourceId: 'truyenqq',
          comicId: 'deleted',
          title: 'Deleted',
          url: 'https://truyenqqko.com/truyen-tranh/deleted',
          coverUrl: 'https://example.com/d.jpg',
          addedAt: 1000,
        },
      ],
      history: [],
      tombstones: [
        {
          key: 'bookmark:truyenqq:readded',
          type: 'bookmark',
          deletedAt: 2000,
        },
      ],
    };

    const merged = mergeSyncPayloads(local, remote, now);
    expect(merged.bookmarks.map((b) => b.key)).toEqual(['truyenqq:readded']);
  });
});
