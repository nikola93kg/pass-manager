// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readJson } from '@/lib/security/api';
import { parseEnvelope } from '@/lib/security/envelope';
import { PUT } from '@/app/api/vault/route';
import { GET as health } from '@/app/api/health/route';

afterEach(() => vi.unstubAllEnvs());

const example = {
  version: 2,
  revision: 1,
  updatedAt: '2026-01-01T00:00:00.000Z',
  kdf: { algorithm: 'argon2id', memory: 65536, iterations: 3, parallelism: 1, salt: Buffer.alloc(16).toString('base64') },
  encryption: { algorithm: 'AES-256-GCM', iv: Buffer.alloc(12).toString('base64'), aadVersion: 1 },
  ciphertext: Buffer.alloc(32).toString('base64'),
};

describe('Vault API perimeter', () => {
  it('rejects unexpected plaintext fields in the envelope and nested objects', () => {
    expect(parseEnvelope(example)).toEqual(example);
    expect(parseEnvelope({ ...example, masterPassword: 'not accepted' })).toBeNull();
    expect(parseEnvelope({ ...example, kdf: { ...example.kdf, key: 'not accepted' } })).toBeNull();
    expect(parseEnvelope({ ...example, revision: Number.MAX_SAFE_INTEGER + 1 })).toBeNull();
  });

  it('bounds streams without relying on Content-Length', async () => {
    const body = new ReadableStream({ start(controller) {
      controller.enqueue(new TextEncoder().encode('{"value":"1234567890"}'));
      controller.close();
    } });
    const init = { method: 'PUT', body, duplex: 'half', headers: { 'content-type': 'application/json' } };
    await expect(readJson(new Request('http://example.test', init), 10)).rejects.toMatchObject({ status: 413 });
  });

  it('rejects cross-origin requests before touching the database', async () => {
    vi.stubEnv('VAULT_APP_ORIGIN', 'https://vault.example.test');
    const response = await PUT(new Request('http://localhost/api/vault', {
      method: 'PUT', headers: { origin: 'https://clients.example.test' },
    }));
    expect(response.status).toBe(403);
  });

  it('reports unavailable service when the production origin is missing', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('VAULT_APP_ORIGIN', '');
    expect((await health(new Request('http://localhost/api/health'))).status).toBe(503);
  });
});
