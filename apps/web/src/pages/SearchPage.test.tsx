import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as appContext from '../context/AppContext';
import * as dbService from '../services/db';
import { truyenqqSource } from '../sources/truyenqq';
import { SearchPage, searchSessionCache } from './SearchPage';

describe('SearchPage persistence', () => {
  beforeEach(() => {
    cleanup();
    searchSessionCache.clear();
    window.localStorage.removeItem('mangaflow:search-last-mode');
    window.localStorage.removeItem('mangaflow:search-last-query');
    window.localStorage.removeItem('mangaflow:search-advanced-filters');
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
      googleUser: null,
      syncStatus: 'idle',
      syncError: null,
      lastSyncedAt: null,
      syncVersion: 0,
      signInGoogle: vi.fn(),
      signOutGoogleAccount: vi.fn(),
      syncNow: vi.fn(),
    });
    vi.spyOn(dbService, 'getBookmarkedKeys').mockResolvedValue(new Set());
  });

  it('persists last active tab, keyword query, and advanced filters across remounts', async () => {
    const advSpy = vi.spyOn(truyenqqSource, 'advancedSearch').mockResolvedValue([
      {
        id: 'adv-1',
        sourceId: 'truyenqq',
        title: 'Truyện Lọc Nâng Cao',
        url: 'https://truyenqqko.com/truyen-tranh/adv-1',
        coverUrl: 'data:image/svg+xml;utf8,<svg/>',
      },
    ]);

    const { unmount } = render(
      <MemoryRouter>
        <SearchPage />
      </MemoryRouter>
    );

    // Type keyword first and switch to Advanced
    fireEvent.change(screen.getByPlaceholderText('Nhập tên truyện cần tìm...'), {
      target: { value: 'one piece' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Nâng cao' }));

    // Select Action (include), cycle Adventure twice -> exclude, set country=4, minChapter=100
    fireEvent.click(screen.getByRole('button', { name: /Action:/ }));
    const advBtn = screen.getByRole('button', { name: /Adventure:/ });
    fireEvent.click(advBtn);
    fireEvent.click(screen.getByRole('button', { name: /Adventure:/ }));
    fireEvent.change(screen.getByLabelText('Quốc gia'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Số chương tối thiểu'), {
      target: { value: '100' },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Tìm kiếm' }));

    await waitFor(() => {
      expect(advSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          includeGenres: ['26'],
          excludeGenres: ['27'],
          country: '4',
          minChapter: '100',
        }),
        1,
        'http://localhost:8787',
        expect.anything(),
        'https://truyenqqko.com'
      );
      expect(screen.getByText('Truyện Lọc Nâng Cao')).toBeInTheDocument();
    });

    // Remount with empty session cache to verify localStorage persistence
    unmount();
    searchSessionCache.clear();

    render(
      <MemoryRouter>
        <SearchPage />
      </MemoryRouter>
    );

    // Should open directly on Advanced tab with saved filters restored
    expect(screen.getByRole('button', { name: 'Action: đang chọn' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Adventure: đang loại trừ' })).toBeInTheDocument();
    expect(screen.getByLabelText('Quốc gia')).toHaveValue('4');
    expect(screen.getByLabelText('Số chương tối thiểu')).toHaveValue('100');

    // Switch back to Theo tên -> keyword should also be restored
    fireEvent.click(screen.getByRole('button', { name: 'Theo tên' }));
    expect(screen.getByPlaceholderText('Nhập tên truyện cần tìm...')).toHaveValue('one piece');
  });
});
