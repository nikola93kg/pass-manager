import { randomBytes } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConnection, type Connection, type RowDataPacket } from 'mysql2/promise';
import { databaseOptions } from '@/lib/db/options.mjs';
import { database, withTransaction } from '@/lib/db';
import { migrate, migrationBundle } from '@/scripts/migrate.mjs';
import { hashPassword, sealTotp, totpAtStep } from '@/lib/auth/credentials.mjs';
import { GET as status, POST as signIn } from '@/app/api/auth/session/route';
import { POST as mfa } from '@/app/api/auth/mfa/route';
import { POST as signOut } from '@/app/api/auth/signout/route';
import { GET as health } from '@/app/api/health/route';
import { GET as load, PUT as save } from '@/app/api/vault/route';
import { GET as listSnapshots, POST as snapshot } from '@/app/api/vault/snapshots/route';
import { decryptVault, encryptVault } from '@/lib/crypto';
import type { EncryptedVaultBlobV2 } from '@/lib/types';

const email = 'admin@example.test';
const password = 'Synthetic pass vault admin password';
const seed = randomBytes(20);
const origin = 'https://vault.example.test';
let connection: Connection | undefined;
let adminPasswordHash: string;

function request(path: string, method = 'GET', cookie?: string, body?: unknown) {
  return new Request('http://127.0.0.1:3000' + path, {
    method,
    headers: {
      origin, 'sec-fetch-site': 'same-origin', 'x-forwarded-host': 'proxy.example.test',
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function sessionCookie(result: Response) {
  const header = result.headers.get('set-cookie');
  expect(header).toMatch(/^__Host-nmark-pass-vault=/);
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=strict', 'Path=/']) expect(header).toContain(flag);
  return header!.split(';')[0];
}

const currentCode = () => totpAtStep(seed, Math.floor(Date.now() / 30_000));

async function login() {
  const pending = await signIn(request('/api/auth/session', 'POST', undefined, { email, password }));
  expect(pending.status).toBe(200);
  expect(await pending.json()).toMatchObject({ step: 'mfa_challenge', aal: 'aal1' });
  return sessionCookie(pending);
}

function verify(pending: string, code = currentCode()) {
  return mfa(request('/api/auth/mfa', 'POST', pending, { code }));
}

async function authenticated() {
  const result = await verify(await login());
  expect(result.status).toBe(200);
  return sessionCookie(result);
}

async function encrypt(revision: number, title = 'Synthetic credential') {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const blob = await encryptVault({
    items: [{
      id: '22222222-2222-4222-8222-222222222222', category: 'projekti', title,
      username: 'synthetic-user', password: 'synthetic-entry-password', url: '', notes: '', tags: [],
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    }],
    settings: { autoLockMinutes: 5, clipboardClearSeconds: 20 },
  }, key, new Uint8Array(randomBytes(16)), { revision });
  return { key, blob };
}

function put(session: string, expectedRevision: number, blob: EncryptedVaultBlobV2) {
  return save(request('/api/vault', 'PUT', session, { expectedRevision, blob }));
}

describe('Dedicated MariaDB vault', () => {
  beforeAll(async () => {
    if (!/^pass_vault_test(?:_[a-z0-9]+)?$/.test(process.env.DB_NAME ?? '') ||
        process.env.DB_HOST !== '127.0.0.1') {
      throw new Error('Set DB_HOST=127.0.0.1 and use a disposable pass_vault_test schema.');
    }
    vi.stubEnv('VAULT_APP_ORIGIN', origin);
    vi.stubEnv('VAULT_MFA_KEY', randomBytes(32).toString('hex'));
    connection = await createConnection(databaseOptions());
    const bundle = await migrationBundle(databaseOptions().database);
    await connection.query(bundle.split('DELIMITER //\n')[1].split('//\nDELIMITER ;')[0]);
    await migrate(connection);
    await migrate(connection);
    adminPasswordHash = await hashPassword(password);
  });

  beforeEach(async () => {
    for (const table of ['pass_snapshots', 'pass_vaults', 'pass_sessions', 'pass_security_events',
      'pass_rate_limits', 'pass_admin']) {
      await connection!.query(`DELETE FROM ${table}`);
    }
    await connection!.execute(
      'INSERT INTO pass_admin (id,email,password_hash,credential_version,totp_box) VALUES (1,?,?,?,?)',
      [email, adminPasswordHash, randomBytes(16), sealTotp(seed)],
    );
  });

  afterAll(async () => {
    if (connection) {
      await database().end();
      await connection.end();
    }
    vi.unstubAllEnvs();
  });

  it('applies each migration once and detects checksum drift', async () => {
    expect((await health(request('/api/health'))).status).toBe(200);
    const [rows] = await connection!.query<RowDataPacket[]>('SELECT version,checksum FROM pass_schema_migrations ORDER BY version');
    expect(rows.map(row => row.version)).toEqual(['001_identity.sql', '002_vault.sql']);
    await connection!.execute('UPDATE pass_schema_migrations SET checksum = ? WHERE version = ?', ['0'.repeat(64), rows[0].version]);
    try {
      await expect(migrate(connection!)).rejects.toThrow(/differs/);
    } finally {
      await connection!.execute('UPDATE pass_schema_migrations SET checksum = ? WHERE version = ?', [rows[0].checksum, rows[0].version]);
    }
  });

  it('requires MFA, rotates pending sessions once, rejects code replay, and revokes logout', async () => {
    expect((await load(request('/api/vault'))).status).toBe(401);
    expect((await listSnapshots(request('/api/vault/snapshots'))).status).toBe(401);
    const pending = [await login(), await login()];
    const denied = await load(request('/api/vault', 'GET', pending[0]));
    expect(denied.status).toBe(403);
    expect(await denied.json()).toHaveProperty('code', 'MFA_REQUIRED');
    expect((await snapshot(request('/api/vault/snapshots', 'POST', pending[0], {}))).status).toBe(403);
    const code = currentCode();
    const attempts = await Promise.all(pending.map(value => verify(value, code)));
    expect(attempts.map(result => result.status).sort()).toEqual([200, 403]);
    const winner = attempts.findIndex(result => result.status === 200);
    const session = sessionCookie(attempts[winner]);
    expect(session).not.toBe(pending[winner]);
    expect((await load(request('/api/vault', 'GET', pending[winner]))).status).toBe(401);
    expect(await (await status(request('/api/auth/session', 'GET', session))).json())
      .toMatchObject({ step: 'authenticated', aal: 'aal2' });
    const signedOut = await signOut(request('/api/auth/signout', 'POST', session));
    expect(signedOut.status).toBe(200);
    expect(signedOut.headers.get('set-cookie')).toContain('Max-Age=0');
    expect((await load(request('/api/vault', 'GET', session))).status).toBe(401);
  });

  it('checks expiration and a persistent login budget', async () => {
    const pending = await login();
    await connection!.query('UPDATE pass_sessions SET expires_at = UTC_TIMESTAMP(6)');
    expect((await verify(pending)).status).toBe(401);
    await connection!.query("UPDATE pass_rate_limits SET hits = 10 WHERE bucket = 'signin'");
    expect((await signIn(request('/api/auth/session', 'POST', undefined, { email, password }))).status).toBe(429);
    await connection!.query("UPDATE pass_rate_limits SET expires_at = UTC_TIMESTAMP(6) WHERE bucket = 'signin'");
    const session = await authenticated();
    await connection!.query('UPDATE pass_sessions SET expires_at = UTC_TIMESTAMP(6) WHERE assurance = 2');
    expect((await load(request('/api/vault', 'GET', session))).status).toBe(401);
  });

  it('rejects simultaneous initial and stale writes and preserves the exact committed envelope', async () => {
    const session = await authenticated();
    const blobs = await Promise.all([encrypt(1, 'first'), encrypt(1, 'second')]);
    const writes = await Promise.all(blobs.map(({ blob }) => put(session, 0, blob)));
    expect(writes.map(result => result.status).sort()).toEqual([200, 409]);
    const winner = writes.findIndex(result => result.status === 200);
    const { blob, key } = blobs[winner];
    expect(await writes[1 - winner].json()).toMatchObject({ remoteRevision: 1, remoteBlob: blob });
    const current = await (await load(request('/api/vault', 'GET', session))).json();
    expect(current.blob).toEqual(blob);
    expect((await decryptVault(current.blob, key)).items[0].id).toBe('22222222-2222-4222-8222-222222222222');
    const changed = await encrypt(2);
    expect((await put(session, 1, changed.blob)).status).toBe(200);
    const retry = await put(session, 1, changed.blob);
    expect(retry.status).toBe(409);
    expect(await retry.json()).toMatchObject({ remoteRevision: 2, remoteBlob: changed.blob });
    expect((await put(session, 1, (await encrypt(3)).blob)).status).toBe(409);
    const [[row]] = await connection!.query<RowDataPacket[]>('SELECT envelope FROM pass_vaults');
    expect(row.envelope).not.toContain('synthetic-entry-password');
    expect(row.envelope).not.toContain(password);
  });

  it('rolls back interruption and retains ten encrypted, decryptable snapshots', async () => {
    const session = await authenticated();
    const { blob, key } = await encrypt(7);
    await expect(withTransaction(async tx => {
      await tx.execute('INSERT INTO pass_vaults (admin_id,revision,envelope) VALUES (1,7,?)', [JSON.stringify(blob)]);
      throw new Error('synthetic interruption');
    })).rejects.toThrow('synthetic interruption');
    expect(await (await load(request('/api/vault', 'GET', session))).json()).toMatchObject({ exists: false });
    expect((await put(session, 0, blob)).status).toBe(200);
    for (let index = 0; index < 11; index++) {
      expect((await snapshot(request('/api/vault/snapshots', 'POST', session, { reason: 'manual', blob }))).status).toBe(201);
    }
    const response = await listSnapshots(request('/api/vault/snapshots', 'GET', session));
    expect(response.headers.get('cache-control')).toContain('no-store');
    const { snapshots } = await response.json();
    expect(snapshots).toHaveLength(10);
    expect(snapshots[0].envelope).toEqual(blob);
    expect((await decryptVault(snapshots[0].envelope, key)).items[0].password).toBe('synthetic-entry-password');
  });
});
