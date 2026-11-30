/**
 * Security utilities for the Cloudflare Worker micro-proxy.
 * Enforces strict SSRF protection, host allowlisting, and CORS origin validation.
 */

export function parseCsvSet(raw?: string): Set<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Checks whether a hostname is an IP literal, localhost, or internal domain.
 * Blocks SSRF attempts targeting local or metadata endpoints.
 */
export function isPrivateOrReservedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (!lower) return true;

  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal') ||
    lower.endsWith('.arpa')
  ) {
    return true;
  }

  // Block IPv6 literals (e.g. [::1]) and IPv4 dotted / numeric / hex literals
  if (lower.startsWith('[') || lower.includes(':')) {
    return true;
  }
  if (/^\d+(\.\d+){0,3}$/.test(lower) || /^0x[0-9a-f]+$/i.test(lower)) {
    return true;
  }

  return false;
}

/**
 * Matches a hostname against an allowlist entry.
 * Supports:
 * - Exact matches ("truyenqqko.com")
 * - Subdomain wildcards (".hinhhinh.com" or "*.hinhhinh.com")
 * - Bounded label wildcards ("truyenqq*.com") where * matches [a-z0-9-]* within one DNS label
 */
export function isHostAllowed(hostname: string, allowedHosts: Set<string>): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (!lower || isPrivateOrReservedHostname(lower)) {
    return false;
  }

  for (const pattern of allowedHosts) {
    if (pattern.startsWith('*.') || pattern.startsWith('.')) {
      const suffix = pattern.startsWith('*.') ? pattern.slice(2) : pattern.slice(1);
      if (lower === suffix || lower.endsWith(`.${suffix}`)) {
        return true;
      }
    } else if (pattern.includes('*')) {
      const starIdx = pattern.indexOf('*');
      if (pattern.indexOf('*', starIdx + 1) !== -1) continue;
      const prefix = pattern.slice(0, starIdx);
      const suffix = pattern.slice(starIdx + 1);
      if (
        prefix.length >= 4 &&
        suffix.startsWith('.') &&
        lower.startsWith(prefix) &&
        lower.endsWith(suffix)
      ) {
        const mid = lower.slice(prefix.length, lower.length - suffix.length);
        if (/^[a-z0-9-]*$/.test(mid)) {
          return true;
        }
      }
    } else if (lower === pattern) {
      return true;
    }
  }
  return false;
}

export interface UrlValidationResult {
  ok: true;
  url: URL;
}

export interface UrlValidationError {
  ok: false;
  reason: string;
}

export function validateTargetUrl(
  rawUrl: string | null,
  allowedHosts: Set<string>,
  options: { allowHttp?: boolean } = {}
): UrlValidationResult | UrlValidationError {
  if (!rawUrl) {
    return { ok: false, reason: 'Missing target url parameter.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Invalid URL format.' };
  }

  const allowedProtocols = options.allowHttp ? ['https:', 'http:'] : ['https:'];
  if (!allowedProtocols.includes(parsed.protocol)) {
    return { ok: false, reason: 'Only HTTPS target URLs are permitted.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Credentials in URL are not permitted.' };
  }

  if (parsed.port && parsed.port !== '443' && !(options.allowHttp && parsed.port === '80')) {
    return { ok: false, reason: 'Non-standard ports are not permitted.' };
  }

  if (isPrivateOrReservedHostname(parsed.hostname)) {
    return { ok: false, reason: 'Private or local hostnames are blocked.' };
  }

  if (!isHostAllowed(parsed.hostname, allowedHosts)) {
    return {
      ok: false,
      reason: `Host "${parsed.hostname}" is not in ALLOWED_HOSTS.`,
    };
  }

  return { ok: true, url: parsed };
}

function isLocalLanOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    const host = parsed.hostname;
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      /^192\.168\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(host)
    );
  } catch {
    return false;
  }
}

export function resolveCorsOrigin(
  requestOrigin: string | null,
  allowedOrigins: Set<string>,
  allowLocalLanOrigins: boolean
): string | null {
  if (!requestOrigin) return null;
  if (allowedOrigins.has('*')) return '*';
  if (allowedOrigins.has(requestOrigin.toLowerCase())) return requestOrigin;

  if (allowLocalLanOrigins && isLocalLanOrigin(requestOrigin)) {
    return requestOrigin;
  }

  return null;
}
