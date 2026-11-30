/**
 * Lightweight browser DOMParser utilities for HTML source adapters.
 */

export function parseHtml(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

export function cleanText(value?: string | null): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

export function resolveUrl(rawUrl: string | null | undefined, baseUrl: string): string {
  const trimmed = (rawUrl ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:')) return trimmed;
  try {
    if (trimmed.startsWith('//')) {
      const base = new URL(baseUrl);
      return `${base.protocol}${trimmed}`;
    }
    return new URL(trimmed, baseUrl).toString();
  } catch {
    return '';
  }
}

const IMAGE_ATTR_PRIORITY = [
  'data-src',
  'data-original',
  'data-lazy-src',
  'data-cdn',
  'src',
];

export function extractImageUrl(el: Element | null, baseUrl: string): string {
  if (!el) return '';
  for (const attr of IMAGE_ATTR_PRIORITY) {
    const val = el.getAttribute(attr);
    if (val && !val.startsWith('data:image/gif')) {
      const resolved = resolveUrl(val, baseUrl);
      if (resolved) return resolved;
    }
  }
  const srcset = el.getAttribute('srcset');
  if (srcset) {
    const first = srcset.split(',')[0]?.trim().split(/\s+/)[0];
    if (first) return resolveUrl(first, baseUrl);
  }
  return '';
}

export function queryText(root: ParentNode, selector?: string): string {
  if (!selector) return '';
  return cleanText(root.querySelector(selector)?.textContent);
}
