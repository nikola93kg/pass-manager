// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildContentSecurityPolicy, getSecurityHeaders } from '@/lib/security/csp';
import { verifySameOriginRequest } from '@/lib/security/csrf';
import {
  encodeTotpSeed, hashPassword, matchingTotpStep, openTotp, sealTotp, totpAtStep, verifyPassword,
} from '@/lib/auth/credentials.mjs';

afterEach(() => vi.unstubAllEnvs());

describe('Hostinger HTTPS origin checks', () => {
  beforeEach(() => vi.stubEnv('VAULT_APP_ORIGIN', 'https://vault.example.test'));

  function request(origin?: string, site = 'same-origin') {
    return new Request('http://127.0.0.1:3000/api/vault', {
      method: 'PUT',
      headers: {
        host: 'localhost',
        'x-forwarded-host': 'untrusted.example.test',
        'x-forwarded-proto': 'https',
        'sec-fetch-site': site,
        ...(origin ? { origin } : {}),
      },
    });
  }

  it('matches the public HTTPS origin through the reverse proxy', () => {
    expect(verifySameOriginRequest(request('https://vault.example.test'))).toBe(true);
  });

  it('rejects missing, sibling, non-HTTPS and forwarded origins', () => {
    for (const origin of [undefined, 'null', 'https://clients.example.test',
      'http://vault.example.test', 'https://untrusted.example.test', 'https://vault.example.test/path']) {
      expect(verifySameOriginRequest(request(origin))).toBe(false);
    }
    expect(verifySameOriginRequest(request('https://vault.example.test', 'same-site'))).toBe(false);
  });
});

describe('Application credentials', () => {
  it('uses unique salts and verifies scrypt credentials', async () => {
    const password = 'Synthetic application password';
    const hash = await hashPassword(password);
    expect(hash).not.toContain(password);
    expect(await hashPassword(password)).not.toBe(hash);
    expect(await verifyPassword(password, hash)).toBe(true);
    expect(await verifyPassword('wrong', hash)).toBe(false);
    expect(await verifyPassword(password, undefined)).toBe(false);
  });

  it('matches RFC 6238 SHA-1 values and rejects previously used steps', () => {
    const seed = Buffer.from('12345678901234567890');
    expect(encodeTotpSeed(seed)).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(totpAtStep(seed, 1)).toBe('287082');
    expect(matchingTotpStep(seed, '287082', -1, 59_000)).toBe(1);
    expect(matchingTotpStep(seed, '287082', 1, 59_000)).toBeNull();
    expect(matchingTotpStep(seed, '287082', -1, 180_000)).toBeNull();
  });

  it('authenticates the encrypted TOTP seed', () => {
    vi.stubEnv('VAULT_MFA_KEY', 'a'.repeat(64));
    const seed = Buffer.alloc(20, 7);
    const box = sealTotp(seed);
    expect(box.includes(seed)).toBe(false);
    expect(openTotp(box)).toEqual(seed);
    box[20] ^= 1;
    expect(() => openTotp(box)).toThrow();
  });
});

it('allows nonce scripts and Argon2 WASM in production while restricting connections and framing', () => {
  const production = { nonce: 'abcd', isDev: false };
  const csp = buildContentSecurityPolicy(production);
  expect(csp).toContain("'nonce-abcd'");
  expect(csp).toContain("'wasm-unsafe-eval'");
  expect(csp).not.toContain("'unsafe-eval'");
  expect(csp).toContain("connect-src 'self';");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(getSecurityHeaders(production)['X-Frame-Options']).toBe('DENY');
});
