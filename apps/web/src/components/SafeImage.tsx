import { useEffect, useRef, useState } from 'react';
import { buildProxyImageUrl } from '../services/fetcher';

interface SafeImageProps {
  src: string;
  alt: string;
  referer?: string;
  alreadyProxied?: boolean;
  proxyUrl?: string;
  className?: string;
  wrapperClassName?: string;
  loading?: 'lazy' | 'eager';
  onImageLoad?: () => void;
}

export function SafeImage({
  src,
  alt,
  referer,
  alreadyProxied = false,
  proxyUrl = '',
  className = '',
  wrapperClassName = '',
  loading = 'lazy',
  onImageLoad,
}: SafeImageProps) {
  const isDataUri = src.startsWith('data:');
  const shouldStartProxied = !isDataUri && !alreadyProxied && Boolean(referer) && Boolean(proxyUrl);
  const initialSrc = shouldStartProxied ? buildProxyImageUrl(src, proxyUrl, referer) : src;

  const [currentSrc, setCurrentSrc] = useState(initialSrc);
  const [triedProxyFallback, setTriedProxyFallback] = useState(shouldStartProxied);
  const [loaded, setLoaded] = useState(isDataUri);
  const [failed, setFailed] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const prevInitialSrcRef = useRef(initialSrc);

  useEffect(() => {
    // Only reset when the resolved target URL actually changes (avoids StrictMode/remount wiping cached onLoad).
    if (prevInitialSrcRef.current !== initialSrc) {
      prevInitialSrcRef.current = initialSrc;
      setCurrentSrc(initialSrc);
      setTriedProxyFallback(shouldStartProxied);
      setLoaded(isDataUri);
      setFailed(false);
    }

    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setLoaded(true);
    }
  }, [initialSrc, shouldStartProxied, isDataUri]);

  const handleError = () => {
    if (!triedProxyFallback && !alreadyProxied && proxyUrl && !src.startsWith('data:')) {
      setTriedProxyFallback(true);
      setCurrentSrc(buildProxyImageUrl(src, proxyUrl, referer));
      return;
    }
    setFailed(true);
  };

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-zinc-900 text-zinc-500 text-xs p-4 text-center ${wrapperClassName} ${className}`}
      >
        <span>Không tải được ảnh</span>
        {src && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setFailed(false);
              setLoaded(false);
              setCurrentSrc(
                !alreadyProxied && proxyUrl && !src.startsWith('data:')
                  ? buildProxyImageUrl(src, proxyUrl, referer)
                  : src
              );
            }}
            className="mt-2 px-3 py-1 rounded-md bg-zinc-800 text-zinc-200 hover:bg-zinc-700"
          >
            Thử lại
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`relative overflow-hidden ${wrapperClassName} ${
        !loaded ? 'bg-zinc-900 min-h-[160px]' : ''
      }`}
    >
      {!loaded && (
        <div className="absolute inset-0 animate-pulse bg-gradient-to-b from-zinc-900 via-zinc-800/60 to-zinc-900 pointer-events-none" />
      )}
      <img
        ref={imgRef}
        src={currentSrc}
        alt={alt}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={() => {
          setLoaded(true);
          onImageLoad?.();
        }}
        onError={handleError}
        className={`${className} ${loaded ? 'opacity-100' : 'opacity-0'} transition-opacity duration-200`}
      />
    </div>
  );
}
