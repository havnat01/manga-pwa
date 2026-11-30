import { describe, expect, it } from 'vitest';
import worker from './index.js';
import {
  isHostAllowed,
  isPrivateOrReservedHostname,
  parseCsvSet,
  resolveCorsOrigin,
  validateTargetUrl,
} from './security.js';

describe('proxy security', () => {
  const allowedHosts = parseCsvSet('truyenqq*.com,.hinhhinh.com,.truyenvua.com');

  it('blocks private IPv4/IPv6/localhost SSRF hostnames', () => {
    expect(isPrivateOrReservedHostname('localhost')).toBe(true);
    expect(isPrivateOrReservedHostname('127.0.0.1')).toBe(true);
    expect(isPrivateOrReservedHostname('169.254.169.254')).toBe(true);
    expect(isPrivateOrReservedHostname('[::1]')).toBe(true);
    expect(isPrivateOrReservedHostname('truyenqqko.com')).toBe(false);
  });

  it('matches exact, subdomain, and bounded mirror wildcard allowlist entries', () => {
    expect(isHostAllowed('truyenqqko.com', allowedHosts)).toBe(true);
    expect(isHostAllowed('truyenqqmoi.com', allowedHosts)).toBe(true);
    expect(isHostAllowed('truyenqq.evil.com', allowedHosts)).toBe(false);
    expect(isHostAllowed('i178.hinhhinh.com', allowedHosts)).toBe(true);
    expect(isHostAllowed('i178.truyenvua.com', allowedHosts)).toBe(true);
    expect(isHostAllowed('evil.com', allowedHosts)).toBe(false);
  });

  it('validates target URLs strictly', () => {
    expect(validateTargetUrl('http://truyenqqko.com/doc-truyen', allowedHosts).ok).toBe(false);
    expect(validateTargetUrl('https://truyenqqko.com:8443/doc-truyen', allowedHosts).ok).toBe(false);
    expect(validateTargetUrl('https://user:pass@truyenqqko.com/doc-truyen', allowedHosts).ok).toBe(
      false
    );
    expect(validateTargetUrl('https://evil.example/manga', allowedHosts).ok).toBe(false);
    expect(validateTargetUrl('https://truyenqqko.com/doc-truyen', allowedHosts).ok).toBe(true);
  });

  it('resolves CORS origins safely including local LAN when enabled', () => {
    const origins = parseCsvSet('http://localhost:5173');
    expect(resolveCorsOrigin('http://localhost:5173', origins, false)).toBe(
      'http://localhost:5173'
    );
    expect(resolveCorsOrigin('http://192.168.1.42:5173', origins, false)).toBeNull();
    expect(resolveCorsOrigin('http://192.168.1.42:5173', origins, true)).toBe(
      'http://192.168.1.42:5173'
    );
    expect(resolveCorsOrigin('https://attacker.com', origins, true)).toBeNull();
  });

  it('returns health check and blocks disallowed hosts via Worker handler', async () => {
    const env = {
      ALLOWED_HOSTS: 'truyenqqko.com',
      ALLOWED_ORIGINS: 'http://localhost:5173',
      ALLOW_LOCAL_LAN_ORIGINS: 'true',
    };

    const healthRes = await worker.fetch(
      new Request('http://localhost:8787/health', {
        headers: { Origin: 'http://localhost:5173' },
      }),
      env
    );
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');

    const blockedRes = await worker.fetch(
      new Request('http://localhost:8787/fetch?url=https://169.254.169.254/latest'),
      env
    );
    expect(blockedRes.status).toBe(403);

    const blockedPostRes = await worker.fetch(
      new Request('http://localhost:8787/fetch?url=https://evil.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'search=spy',
      }),
      env
    );
    expect(blockedPostRes.status).toBe(403);

    // Supports /api/* prefix when deployed as Vercel Serverless Functions
    const vercelHealthRes = await worker.fetch(
      new Request('https://mangaflow.vercel.app/api/health', {
        headers: { Origin: 'https://mangaflow.vercel.app' },
      }),
      { ...env, ALLOWED_ORIGINS: 'https://mangaflow.vercel.app' }
    );
    expect(vercelHealthRes.status).toBe(200);
  });
});
