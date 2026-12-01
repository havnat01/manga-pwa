import { fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { SafeImage } from '../SafeImage';
import { ReaderOverlay } from './ReaderOverlay';
import {
  calculatePageProgressPercent,
  calculateScrollPercent,
  VerticalReader,
} from './VerticalReader';

// jsdom does not implement IntersectionObserver by default
class MockIntersectionObserver {
  observe() {}
  disconnect() {}
  unobserve() {}
}
globalThis.IntersectionObserver = MockIntersectionObserver as unknown as typeof IntersectionObserver;

describe('Reader & SafeImage components', () => {
  it('falls back to proxy image URL when direct load fails', () => {
    render(
      <SafeImage
        src="https://cdn.example.com/page1.jpg"
        alt="Page 1"
        proxyUrl="http://localhost:8787"
      />
    );
    const img = screen.getByAltText('Page 1') as HTMLImageElement;
    expect(img.src).toBe('https://cdn.example.com/page1.jpg');

    fireEvent.error(img);
    expect(img.src).toContain('http://localhost:8787/image?url=');
  });

  it('keeps loaded image visible under StrictMode and cached remounts', () => {
    const { rerender } = render(
      <StrictMode>
        <SafeImage
          src="https://cdn.example.com/cover.jpg"
          alt="Cover"
          referer="https://truyenqqko.com"
          proxyUrl="http://localhost:8787"
        />
      </StrictMode>
    );

    const img = screen.getByAltText('Cover') as HTMLImageElement;
    fireEvent.load(img);
    expect(img.className).toContain('opacity-100');

    rerender(
      <StrictMode>
        <SafeImage
          src="https://cdn.example.com/cover.jpg"
          alt="Cover"
          referer="https://truyenqqko.com"
          proxyUrl="http://localhost:8787"
        />
      </StrictMode>
    );
    expect(screen.getByAltText('Cover').className).toContain('opacity-100');
  });

  it('calculates scroll percentage accurately across bounds', () => {
    expect(calculateScrollPercent(0, 2000, 800)).toBe(0);
    expect(calculateScrollPercent(600, 2000, 800)).toBe(50);
    expect(calculateScrollPercent(1200, 2000, 800)).toBe(100);
    expect(calculateScrollPercent(1500, 2000, 800)).toBe(100);
    expect(calculateScrollPercent(0, 600, 800)).toBe(0);
  });

  it('renders pages in vertical scroll mode and persists trailing scroll progress', () => {
    vi.useFakeTimers();
    const onToggle = vi.fn();
    const onProgress = vi.fn();
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

    const { unmount } = render(
      <VerticalReader
        pages={[
          { index: 0, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
          { index: 1, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
        ]}
        proxyUrl=""
        hasPrevChapter={false}
        hasNextChapter={true}
        onToggleOverlay={onToggle}
        onProgress={onProgress}
        onPrevChapter={() => {}}
        onNextChapter={() => {}}
        onBackToDetail={() => {}}
      />
    );

    const p1 = screen.getByAltText('Trang 1');
    fireEvent.click(p1);
    expect(onToggle).toHaveBeenCalledTimes(1);

    // Simulate quick scroll to 75% (900 / 1200) and stop
    window.scrollY = 900;
    fireEvent.scroll(window);
    vi.advanceTimersByTime(250);

    expect(onProgress).toHaveBeenCalledWith(75, 0, true);
    unmount();
    vi.useRealTimers();
  });

  it('does not overwrite saved scrollPercent with 0 under StrictMode before restore completes', () => {
    vi.useFakeTimers();
    const onProgress = vi.fn();
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

    const { unmount } = render(
      <StrictMode>
        <VerticalReader
          pages={[{ index: 0, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true }]}
          proxyUrl=""
          initialScrollPercent={65}
          hasPrevChapter={false}
          hasNextChapter={false}
          onToggleOverlay={() => {}}
          onProgress={onProgress}
          onPrevChapter={() => {}}
          onNextChapter={() => {}}
          onBackToDetail={() => {}}
        />
      </StrictMode>
    );

    // Before 350ms restore, StrictMode simulated unmount must NOT persist 0%
    expect(onProgress).not.toHaveBeenCalledWith(0, expect.anything(), true);

    vi.advanceTimersByTime(400);
    expect(window.scrollTo).toHaveBeenCalledWith({
      top: (65 / 100) * 1200,
      behavior: 'instant',
    });

    unmount();
    vi.useRealTimers();
  });

  it('does not overwrite saved scrollPercent with 0 when unmounting after DOM shrinks', () => {
    vi.useFakeTimers();
    const onProgress = vi.fn();
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

    const { unmount } = render(
      <VerticalReader
        pages={[
          { index: 0, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
          { index: 1, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
        ]}
        proxyUrl=""
        hasPrevChapter={false}
        hasNextChapter={false}
        onToggleOverlay={() => {}}
        onProgress={onProgress}
        onPrevChapter={() => {}}
        onNextChapter={() => {}}
        onBackToDetail={() => {}}
      />
    );

    // User scrolls to 75% and stops
    window.scrollY = 900;
    fireEvent.scroll(window);
    vi.advanceTimersByTime(250);
    expect(onProgress).toHaveBeenLastCalledWith(75, 0, true);

    onProgress.mockClear();

    // Simulate React unmounting reader DOM before cleanup runs (scrollHeight=0, scrollY=0)
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 0,
    });
    window.scrollY = 0;
    unmount();

    expect(onProgress).not.toHaveBeenCalledWith(0, expect.anything(), true);
    vi.useRealTimers();
  });

  it('restores to saved pageIndex via scrollIntoView when provided', () => {
    vi.useFakeTimers();
    const onProgress = vi.fn();
    const scrollIntoViewMock = vi.fn();

    const { container, unmount } = render(
      <VerticalReader
        pages={[
          { index: 0, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
          { index: 1, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
          { index: 2, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
        ]}
        proxyUrl=""
        initialScrollPercent={66}
        initialPageIndex={2}
        hasPrevChapter={false}
        hasNextChapter={false}
        onToggleOverlay={() => {}}
        onProgress={onProgress}
        onPrevChapter={() => {}}
        onNextChapter={() => {}}
        onBackToDetail={() => {}}
      />
    );

    const page2 = container.querySelector('[data-page-index="2"]') as HTMLElement;
    page2.scrollIntoView = scrollIntoViewMock;

    vi.advanceTimersByTime(400);
    expect(scrollIntoViewMock).toHaveBeenCalledWith({
      behavior: 'instant',
      block: 'start',
    });
    expect(onProgress).toHaveBeenCalledWith(66, 2, false);

    unmount();
    vi.useRealTimers();
  });

  it('provides a direct link back to library and progressbar without % text in ReaderOverlay', () => {
    render(
      <MemoryRouter>
        <ReaderOverlay
          visible={true}
          comicTitle="Test Comic"
          chapters={[{ id: 'c1', title: 'Chap 1', url: 'c1' }]}
          currentChapterId="c1"
          progressPercent={40}
          hasPrevChapter={false}
          hasNextChapter={false}
          onBack={() => {}}
          onSelectChapter={() => {}}
          onPrevChapter={() => {}}
          onNextChapter={() => {}}
        />
      </MemoryRouter>
    );

    const libraryLink = screen.getByRole('link', { name: 'Về tủ truyện' });
    expect(libraryLink).toHaveAttribute('href', '/library');
    const progressbar = screen.getByRole('progressbar', { name: 'Tiến độ đọc chương' });
    expect(progressbar).toHaveAttribute('aria-valuenow', '40');
    expect(screen.queryByText('40%')).not.toBeInTheDocument();
  });

  it('keeps 100% progress even if browser fires scroll-to-0 clamp before unmount finishes', () => {
    vi.useFakeTimers();
    const onProgress = vi.fn();
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 2000,
    });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
    Object.defineProperty(window, 'scrollY', { configurable: true, writable: true, value: 0 });
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;

    const { unmount } = render(
      <VerticalReader
        pages={[
          { index: 0, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
          { index: 1, url: 'data:image/svg+xml;utf8,<svg/>', alreadyProxied: true },
        ]}
        proxyUrl=""
        hasPrevChapter={false}
        hasNextChapter={false}
        onToggleOverlay={() => {}}
        onProgress={onProgress}
        onPrevChapter={() => {}}
        onNextChapter={() => {}}
        onBackToDetail={() => {}}
      />
    );

    // User scrolls to 100% (1200 / 1200)
    window.scrollY = 1200;
    fireEvent.scroll(window);
    vi.advanceTimersByTime(250);
    expect(onProgress).toHaveBeenLastCalledWith(100, 0, true);

    onProgress.mockClear();

    // Simulate browser clamping scrollY to 0 when container shrinks before unmount
    Object.defineProperty(document.documentElement, 'scrollHeight', {
      configurable: true,
      value: 500,
    });
    window.scrollY = 0;
    fireEvent.scroll(window);
    unmount();

    expect(onProgress).not.toHaveBeenCalledWith(0, expect.anything(), true);
    vi.useRealTimers();
  });

  it('keeps progress stable when lazy-loaded pages below expand scrollHeight', () => {
    const container = document.createElement('div');
    const makePage = (idx: number, top: number, height: number) => {
      const el = document.createElement('div');
      el.dataset.pageIndex = String(idx);
      el.getBoundingClientRect = () =>
        ({ top, height, bottom: top + height, left: 0, right: 800, width: 800 } as DOMRect);
      return el;
    };

    // 4 pages, user is halfway through page 1 (index 1, 0-based)
    container.append(
      makePage(0, -1000, 1000),
      makePage(1, -220, 1000),
      makePage(2, 780, 160), // unloaded lazy placeholder
      makePage(3, 940, 160)  // unloaded lazy placeholder
    );

    const beforeLazyExpand = calculatePageProgressPercent(container, 4, 1220, 2320, 800);

    // Pages 2 & 3 below finish lazy loading and expand scrollHeight from 2320 -> 5000
    // Page 1 in viewport stays at the same position
    const afterLazyExpand = calculatePageProgressPercent(container, 4, 1220, 5000, 800);

    expect(beforeLazyExpand).toBe(afterLazyExpand);
    expect(beforeLazyExpand).toBeGreaterThan(25);
    expect(beforeLazyExpand).toBeLessThan(50);
  });
});
