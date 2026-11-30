export class SourceProxyError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, message: string, status = 500) {
    super(message);
    this.name = 'SourceProxyError';
    this.code = code;
    this.status = status;
  }
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

export function normalizeProxyUrl(proxyUrl: string): string {
  return proxyUrl.trim().replace(/\/+$/, '');
}

function assertProxyConfigured(proxyUrl: string): string {
  const clean = normalizeProxyUrl(proxyUrl);
  if (!clean) {
    throw new SourceProxyError(
      'PROXY_NOT_CONFIGURED',
      'Chưa cấu hình Proxy URL. Hãy vào Cài đặt để nhập URL Cloudflare Worker.'
    );
  }
  return clean;
}

async function parseProxyErrorResponse(res: Response): Promise<SourceProxyError> {
  try {
    const data = (await res.json()) as { error?: string; message?: string };
    return new SourceProxyError(
      data.error || 'PROXY_ERROR',
      data.message || `Lỗi kết nối nguồn (HTTP ${res.status}).`,
      res.status
    );
  } catch {
    return new SourceProxyError('PROXY_ERROR', `Lỗi kết nối nguồn (HTTP ${res.status}).`, res.status);
  }
}

async function requestProxyFetch(
  targetUrl: string,
  proxyUrl: string,
  referer?: string,
  init?: RequestInit
): Promise<Response> {
  const base = assertProxyConfigured(proxyUrl);
  const endpoint = new URL(`${base}/fetch`, window.location.origin);
  endpoint.searchParams.set('url', targetUrl);
  if (referer) {
    endpoint.searchParams.set('referer', referer);
  }

  let res: Response;
  try {
    res = await fetch(endpoint.toString(), init);
  } catch (err) {
    if (init?.signal?.aborted || isAbortError(err)) {
      throw err;
    }
    throw new SourceProxyError(
      'PROXY_UNREACHABLE',
      'Không kết nối được tới Micro-Proxy. Kiểm tra lại Worker đang chạy hoặc URL trong Cài đặt.'
    );
  }

  if (!res.ok) {
    throw await parseProxyErrorResponse(res);
  }

  return res;
}

export async function fetchTextViaProxy(
  targetUrl: string,
  proxyUrl: string,
  referer?: string,
  signal?: AbortSignal
): Promise<string> {
  const res = await requestProxyFetch(targetUrl, proxyUrl, referer, { signal });
  return res.text();
}

export async function postFormViaProxy(
  targetUrl: string,
  formParams: Record<string, string>,
  proxyUrl: string,
  referer?: string,
  signal?: AbortSignal
): Promise<string> {
  const res = await requestProxyFetch(targetUrl, proxyUrl, referer, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    },
    body: new URLSearchParams(formParams).toString(),
    signal,
  });
  return res.text();
}

export function buildProxyImageUrl(
  imageUrl: string,
  proxyUrl: string,
  referer?: string
): string {
  const clean = normalizeProxyUrl(proxyUrl);
  if (!clean || !imageUrl) return imageUrl;
  const endpoint = new URL(`${clean}/image`, window.location.origin);
  endpoint.searchParams.set('url', imageUrl);
  if (referer) {
    endpoint.searchParams.set('referer', referer);
  }
  return endpoint.toString();
}
