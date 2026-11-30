import {
  parseCsvSet,
  resolveCorsOrigin,
  validateTargetUrl,
} from './security.js';

export interface Env {
  ALLOWED_HOSTS?: string;
  ALLOWED_ORIGINS?: string;
  ALLOW_LOCAL_LAN_ORIGINS?: string;
}

const USER_AGENT = 'MangaPWA/1.0 (+https://github.com/local/manga-pwa)';

function buildCorsHeaders(corsOrigin: string | null): Record<string, string> {
  if (!corsOrigin) return {};
  return {
    'Access-Control-Allow-Origin': corsOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    Vary: 'Origin',
  };
}

function jsonResponse(
  data: unknown,
  status: number,
  corsOrigin: string | null,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(corsOrigin),
      ...extraHeaders,
    },
  });
}

function isUpstreamChallenge(res: Response): boolean {
  if (res.headers.get('cf-mitigated') === 'challenge') return true;
  return res.status === 403 || res.status === 429 || res.status === 503;
}

function resolveOptionalReferer(
  refererParam: string | null,
  allowedHosts: Set<string>
): string | undefined {
  if (!refererParam) return undefined;
  const validated = validateTargetUrl(refererParam, allowedHosts);
  return validated.ok ? `${validated.url.origin}/` : undefined;
}

async function handleFetch(
  request: Request,
  requestUrl: URL,
  corsOrigin: string | null,
  allowedHosts: Set<string>
): Promise<Response> {
  const target = requestUrl.searchParams.get('url');
  const validated = validateTargetUrl(target, allowedHosts);
  if (!validated.ok) {
    return jsonResponse({ error: 'INVALID_TARGET', message: validated.reason }, 403, corsOrigin);
  }

  const headers = new Headers({
    'User-Agent': USER_AGENT,
    Accept: 'application/json, text/html, application/xhtml+xml;q=0.9, */*;q=0.8',
    'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7',
  });

  const safeReferer = resolveOptionalReferer(requestUrl.searchParams.get('referer'), allowedHosts);
  if (safeReferer) {
    headers.set('Referer', safeReferer);
  }

  let bodyText: string | undefined;
  if (request.method === 'POST') {
    const reqContentType = request.headers.get('content-type') || 'application/x-www-form-urlencoded';
    if (
      !reqContentType.includes('application/x-www-form-urlencoded') &&
      !reqContentType.includes('application/json')
    ) {
      return jsonResponse({ error: 'UNSUPPORTED_CONTENT_TYPE' }, 415, corsOrigin);
    }
    bodyText = await request.text();
    if (bodyText.length > 8192) {
      return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413, corsOrigin);
    }
    headers.set('Content-Type', reqContentType);
  }

  let upstream: Response;
  try {
    upstream = await fetch(validated.url.toString(), {
      method: request.method,
      headers,
      body: bodyText,
      redirect: 'follow',
    });
  } catch (err) {
    return jsonResponse(
      { error: 'UPSTREAM_NETWORK_ERROR', message: (err as Error).message },
      502,
      corsOrigin
    );
  }

  if (upstream.url) {
    const redirected = validateTargetUrl(upstream.url, allowedHosts);
    if (!redirected.ok) {
      return jsonResponse(
        { error: 'REDIRECT_BLOCKED', message: redirected.reason },
        403,
        corsOrigin
      );
    }
  }

  if (isUpstreamChallenge(upstream)) {
    return jsonResponse(
      {
        error: 'UPSTREAM_BLOCKED',
        status: upstream.status,
        message:
          'Trang nguồn từ chối hoặc yêu cầu xác minh (anti-bot/rate-limit). Hãy thử lại sau hoặc đổi nguồn khác.',
      },
      upstream.status === 429 ? 429 : 502,
      corsOrigin
    );
  }

  const contentType = upstream.headers.get('content-type') || 'text/plain; charset=utf-8';
  return new Response(upstream.body, {
    status: upstream.status,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(corsOrigin),
    },
  });
}

async function handleImage(
  requestUrl: URL,
  corsOrigin: string | null,
  allowedHosts: Set<string>
): Promise<Response> {
  const target = requestUrl.searchParams.get('url');
  const validated = validateTargetUrl(target, allowedHosts);

  if (!validated.ok) {
    return jsonResponse({ error: 'INVALID_IMAGE_TARGET', message: validated.reason }, 403, corsOrigin);
  }

  const headers = new Headers({
    'User-Agent': USER_AGENT,
    Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
  });

  const safeReferer = resolveOptionalReferer(requestUrl.searchParams.get('referer'), allowedHosts);
  if (safeReferer) {
    headers.set('Referer', safeReferer);
  }

  let upstream: Response;
  try {
    upstream = await fetch(validated.url.toString(), {
      method: 'GET',
      headers,
      redirect: 'follow',
    });
  } catch (err) {
    return jsonResponse(
      { error: 'IMAGE_NETWORK_ERROR', message: (err as Error).message },
      502,
      corsOrigin
    );
  }

  if (!upstream.ok) {
    return jsonResponse(
      { error: 'IMAGE_UPSTREAM_ERROR', status: upstream.status },
      upstream.status === 404 ? 404 : 502,
      corsOrigin
    );
  }

  const contentType = upstream.headers.get('content-type') || '';
  if (!contentType.toLowerCase().startsWith('image/')) {
    return jsonResponse({ error: 'NOT_AN_IMAGE', contentType }, 415, corsOrigin);
  }

  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'public, max-age=86400',
      ...buildCorsHeaders(corsOrigin),
    },
  });
}

export async function handleProxyRequest(request: Request, env: Env): Promise<Response> {
  const requestUrl = new URL(request.url);
  const normalizedPath = requestUrl.pathname.replace(/^\/api(?=\/|$)/, '') || '/';
  const allowedHosts = parseCsvSet(env.ALLOWED_HOSTS);
  const allowedOrigins = parseCsvSet(env.ALLOWED_ORIGINS);
  const allowLocalLan = env.ALLOW_LOCAL_LAN_ORIGINS === 'true';
  const corsOrigin = resolveCorsOrigin(
    request.headers.get('Origin'),
    allowedOrigins,
    allowLocalLan
  );

  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(corsOrigin),
    });
  }

  if (normalizedPath === '/fetch' && (request.method === 'GET' || request.method === 'POST')) {
    return handleFetch(request, requestUrl, corsOrigin, allowedHosts);
  }

  if (request.method !== 'GET') {
    return jsonResponse({ error: 'METHOD_NOT_ALLOWED' }, 405, corsOrigin);
  }

  if (normalizedPath === '/health') {
    return jsonResponse(
      {
        ok: true,
        service: 'manga-pwa-proxy',
        allowedHosts: Array.from(allowedHosts),
      },
      200,
      corsOrigin
    );
  }

  if (normalizedPath === '/image') {
    return handleImage(requestUrl, corsOrigin, allowedHosts);
  }

  return jsonResponse({ error: 'NOT_FOUND' }, 404, corsOrigin);
}

export default {
  fetch: handleProxyRequest,
};
