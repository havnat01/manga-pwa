import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as appContext from '../context/AppContext';
import { truyenqqSource } from '../sources/truyenqq';
import type { ComicSummary, ExploreCategory } from '../sources/types';
import { ExplorePage, exploreSessionCache } from './ExplorePage';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('ExplorePage race condition cancellation', () => {
  beforeEach(() => {
    cleanup();
    exploreSessionCache.clear();
    window.localStorage.removeItem('mangaflow:explore-last-tab');
    vi.restoreAllMocks();
    vi.spyOn(appContext, 'useApp').mockReturnValue({
      settings: {
        key: 'user-settings',
        proxyUrl: 'http://localhost:8787',
        sourceBaseUrl: 'https://truyenqqko.com',
        skipFirstAndLastPage: true,
      },
      settingsLoaded: true,
      updateSettings: vi.fn(),
    });
  });

  it('aborts earlier tab request and ignores out-of-order response when switching tabs rapidly', async () => {
    const latestReq = deferred<ComicSummary[]>();
    const topMonthReq = deferred<ComicSummary[]>();
    const receivedSignals: Partial<Record<ExploreCategory, AbortSignal | undefined>> = {};

    vi.spyOn(truyenqqSource, 'getByCategory').mockImplementation((category, _page, _proxy, signal) => {
      receivedSignals[category] = signal;
      if (category === 'latest') return latestReq.promise;
      if (category === 'top-month') return topMonthReq.promise;
      return Promise.resolve([]);
    });

    render(
      <MemoryRouter initialEntries={['/']}>
        <ExplorePage />
      </MemoryRouter>
    );

    // 1. User immediately opens floating menu and switches to "Top Tháng" while "Mới cập nhật" is still pending
    fireEvent.click(screen.getByRole('button', { name: /Chọn danh mục:/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Top Tháng' }));

    expect(receivedSignals.latest?.aborted).toBe(true);
    expect(receivedSignals['top-month']?.aborted).toBe(false);

    // 2. "Top Tháng" resolves first
    topMonthReq.resolve([
      {
        id: 'top-1',
        sourceId: 'truyenqq',
        title: 'Truyện Top Tháng',
        url: 'https://truyenqqko.com/truyen-tranh/top-1',
        coverUrl: 'data:image/svg+xml;utf8,<svg/>',
      },
    ]);

    await waitFor(() => {
      expect(screen.getByText('Truyện Top Tháng')).toBeInTheDocument();
    });

    // 3. Stale "Mới cập nhật" resolves late — must NOT overwrite "Top Tháng"
    latestReq.resolve([
      {
        id: 'latest-1',
        sourceId: 'truyenqq',
        title: 'Truyện Mới Nhất Trễ',
        url: 'https://truyenqqko.com/truyen-tranh/latest-1',
        coverUrl: 'data:image/svg+xml;utf8,<svg/>',
      },
    ]);

    await new Promise((r) => setTimeout(r, 20));
    expect(screen.getByText('Truyện Top Tháng')).toBeInTheDocument();
    expect(screen.queryByText('Truyện Mới Nhất Trễ')).not.toBeInTheDocument();
  });

  it('remembers the last opened tab when returning to Explore without query params', async () => {
    const spy = vi.spyOn(truyenqqSource, 'getByCategory').mockResolvedValue([]);

    const { unmount } = render(
      <MemoryRouter initialEntries={['/']}>
        <ExplorePage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Chọn danh mục:/ }));
    fireEvent.click(screen.getByRole('menuitemradio', { name: 'Manhwa' }));
    await waitFor(() => {
      expect(spy).toHaveBeenCalledWith('manhwa', 1, 'http://localhost:8787', expect.anything(), 'https://truyenqqko.com');
    });

    unmount();
    spy.mockClear();

    render(
      <MemoryRouter initialEntries={['/']}>
        <ExplorePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Manhwa' })).toBeInTheDocument();
      expect(spy).toHaveBeenCalledWith('manhwa', 1, 'http://localhost:8787', expect.anything(), 'https://truyenqqko.com');
    });
  });
});
