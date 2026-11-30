import { useEffect, useRef } from 'react';
import { buildProxyImageUrl } from '../services/fetcher';
import type { PageImage } from '../sources/types';

/**
 * Preloads the next 2-3 images ahead of the current reading index.
 * Keeps preload window small to stay gentle on iOS Safari memory and mobile data.
 */
export function usePreloadImages(
  pages: PageImage[],
  currentIndex: number,
  proxyUrl: string,
  aheadCount = 3
): void {
  const preloadedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (pages.length === 0) return;

    const start = Math.max(0, currentIndex + 1);
    const end = Math.min(pages.length, currentIndex + 1 + aheadCount);

    for (let i = start; i < end; i++) {
      const page = pages[i];
      if (!page?.url || page.url.startsWith('data:')) continue;

      const resolvedSrc =
        !page.alreadyProxied && page.referer && proxyUrl
          ? buildProxyImageUrl(page.url, proxyUrl, page.referer)
          : page.url;

      if (preloadedRef.current.has(resolvedSrc)) continue;
      preloadedRef.current.add(resolvedSrc);

      const img = new Image();
      img.referrerPolicy = 'no-referrer';
      img.src = resolvedSrc;
    }
  }, [pages, currentIndex, proxyUrl, aheadCount]);
}
