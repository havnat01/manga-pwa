import { handleProxyRequest, type Env } from '../apps/proxy/src/index.js';

const DEFAULT_ALLOWED_HOSTS =
  'truyenqq*.com,truyenqq*.net,truyenqq*.vn,truyenqq*.org,.hinhhinh.com,.truyenvua.com,.tintruyen.net,.tintruyen.com,.hinhtruyen.com,.mangaqq.net,.mangaqq.com,.cdnqq.xyz,.trangshop.net,.photruyen.com,.qqtaku.com';

export function buildVercelProxyEnv(request: Request): Env {
  const requestOrigin = new URL(request.url).origin;
  const vercelOrigins = [
    requestOrigin,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : '',
    process.env.ALLOWED_ORIGINS || '',
  ]
    .filter(Boolean)
    .join(',');

  return {
    ALLOWED_HOSTS: process.env.ALLOWED_HOSTS || DEFAULT_ALLOWED_HOSTS,
    ALLOWED_ORIGINS: vercelOrigins,
    ALLOW_LOCAL_LAN_ORIGINS: process.env.ALLOW_LOCAL_LAN_ORIGINS || 'true',
  };
}

export async function runProxy(request: Request): Promise<Response> {
  return handleProxyRequest(request, buildVercelProxyEnv(request));
}
