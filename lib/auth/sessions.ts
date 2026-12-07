import { createHash, randomBytes } from 'node:crypto';
import { NextRequest, type NextResponse } from 'next/server';
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise';
import { database, withTransaction } from '@/lib/db';
import { getAppOrigin } from '@/lib/env';
import {
  matchingTotpStep, mfaEncryptionKey, openTotp, verifyPassword,
} from './credentials.mjs';

const pendingSeconds = 5 * 60;
const verifiedSeconds = 8 * 60 * 60;

export interface Session extends RowDataPacket {
  tokenHash: Buffer;
  adminId: number;
  email: string;
  assurance: 1 | 2;
}

interface AdminCredentials extends RowDataPacket {
  email: string;
  password_hash: string;
  credential_version: Buffer;
}

function secureCookies() {
  return getAppOrigin().startsWith('https://');
}

function cookieName() {
  return secureCookies() ? '__Host-nmark-pass-vault' : 'nmark-pass-vault-local';
}

function tokenHash(token: string) {
  return createHash('sha256').update(token).digest();
}

export function requestTokenHash(request: Request): Buffer | null {
  const token = new NextRequest(request.url, { headers: request.headers }).cookies.get(cookieName())?.value;
  return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? tokenHash(token) : null;
}

export function setSessionCookie(response: NextResponse, token: string, maxAge: number) {
  response.cookies.set(cookieName(), token, {
    httpOnly: true, secure: secureCookies(), sameSite: 'strict', path: '/', maxAge,
  });
  return response;
}

export async function readSession(request: Request): Promise<Session | null> {
  const hash = requestTokenHash(request);
  if (!hash) return null;
  const [[session]] = await database().execute<Session[]>(
    `SELECT s.token_hash AS tokenHash, s.admin_id AS adminId, a.email, s.assurance
     FROM pass_sessions s JOIN pass_admin a ON a.id = s.admin_id
     WHERE s.admin_id = 1 AND s.token_hash = ? AND s.expires_at > UTC_TIMESTAMP(6)`, [hash]
  );
  return session ?? null;
}

export async function beginSession(email: string, password: string, request: Request) {
  mfaEncryptionKey().fill(0);
  const [[admin]] = await database().execute<AdminCredentials[]>(
    'SELECT email, password_hash, credential_version FROM pass_admin WHERE id = 1'
  );
  const match = admin?.email === email;
  if (!await verifyPassword(password, match ? admin.password_hash : undefined) || !match) return null;

  const token = randomBytes(32).toString('base64url');
  const old = requestTokenHash(request);
  return withTransaction(async tx => {
    // Serialize against administrator recovery so old credentials cannot create a surviving session.
    const [[current]] = await tx.execute<AdminCredentials[]>(
      'SELECT credential_version FROM pass_admin WHERE id = 1 FOR UPDATE'
    );
    if (!current?.credential_version.equals(admin.credential_version)) return null;
    await tx.query('DELETE FROM pass_sessions WHERE expires_at <= UTC_TIMESTAMP(6)');
    if (old) await tx.execute('DELETE FROM pass_sessions WHERE token_hash = ?', [old]);
    await tx.execute(
      'INSERT INTO pass_sessions (token_hash, admin_id, assurance, expires_at) VALUES (?, 1, 1, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(6)))',
      [tokenHash(token), pendingSeconds]
    );
    return { token, maxAge: pendingSeconds };
  });
}

export async function finishMfa(session: Session, code: string) {
  return withTransaction(async tx => {
    const [[admin]] = await tx.query<RowDataPacket[]>(
      'SELECT totp_box, last_totp_step FROM pass_admin WHERE id = 1 FOR UPDATE'
    );
    const seed = openTotp(admin.totp_box);
    const matched = (() => {
      try {
        return matchingTotpStep(seed, code, Number(admin.last_totp_step));
      } finally {
        seed.fill(0);
      }
    })();
    if (matched === null) return null;

    const [removed] = await tx.execute<ResultSetHeader>(
      'DELETE FROM pass_sessions WHERE token_hash = ? AND admin_id = 1 AND assurance = 1 AND expires_at > UTC_TIMESTAMP(6)',
      [session.tokenHash]
    );
    if (removed.affectedRows !== 1) return null;

    const token = randomBytes(32).toString('base64url');
    await tx.execute('UPDATE pass_admin SET last_totp_step = ? WHERE id = 1', [matched]);
    await tx.execute(
      'INSERT INTO pass_sessions (token_hash, admin_id, assurance, expires_at) VALUES (?, 1, 2, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(6)))',
      [tokenHash(token), verifiedSeconds]
    );
    await tx.query("INSERT INTO pass_security_events (event) VALUES ('mfa_verified')");
    return { token, maxAge: verifiedSeconds };
  });
}

export async function revokeSession(request: Request) {
  const hash = requestTokenHash(request);
  if (!hash) return;
  await withTransaction(async tx => {
    const [removed] = await tx.execute<ResultSetHeader>('DELETE FROM pass_sessions WHERE token_hash = ?', [hash]);
    if (removed.affectedRows) await tx.query("INSERT INTO pass_security_events (event) VALUES ('signed_out')");
  });
}
