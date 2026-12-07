import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { mysqlTable, mediumtext, tinyint } from 'drizzle-orm/mysql-core';
import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import { queries, database, withTransaction } from '@/lib/db';
import { RequestError } from '@/lib/security/api';
import type { Session } from '@/lib/auth/sessions';
import type { EncryptedVaultBlob, EncryptedVaultBlobV2 } from '@/lib/types';
import { getBlobRevision } from '@/lib/crypto';

const vaults = mysqlTable('pass_vaults', {
  adminId: tinyint('admin_id', { unsigned: true }).primaryKey(),
  envelope: mediumtext('envelope').notNull(),
});

function decodeEnvelope(value: unknown) {
  // MariaDB JSON aliases can arrive as a string or an already decoded value,
  // depending on the connector protocol and server metadata.
  return typeof value === 'string' ? JSON.parse(value) : value;
}

export async function loadCloudVault(adminId: number): Promise<EncryptedVaultBlobV2 | null> {
  const [row] = await queries().select({ envelope: vaults.envelope })
    .from(vaults).where(eq(vaults.adminId, adminId));
  return row ? decodeEnvelope(row.envelope) : null;
}

async function lockWriter(tx: PoolConnection, session: Session) {
  // Lock the stable owner row even before the first vault exists. Recheck the session
  // inside the transaction so a completed logout/recovery cannot authorize a write.
  await tx.execute('SELECT id FROM pass_admin WHERE id = ? FOR UPDATE', [session.adminId]);
  const [[valid]] = await tx.execute<RowDataPacket[]>(
    `SELECT admin_id FROM pass_sessions WHERE token_hash = ? AND admin_id = ?
     AND assurance = 2 AND expires_at > UTC_TIMESTAMP(6) FOR UPDATE`,
    [session.tokenHash, session.adminId]
  );
  if (!valid) throw new RequestError(401, 'Authentication required.', 'UNAUTHENTICATED');
}

export async function writeCloudVault(
  session: Session, expectedRevision: number, blob: EncryptedVaultBlobV2
) {
  return withTransaction(async tx => {
    await lockWriter(tx, session);
    const [[row]] = await tx.execute<RowDataPacket[]>(
      'SELECT revision, envelope FROM pass_vaults WHERE admin_id = ? FOR UPDATE', [session.adminId]
    );
    const current = row ? Number(row.revision) : 0;
    if (current !== expectedRevision) {
      return { conflict: true as const, revision: current, blob: row ? decodeEnvelope(row.envelope) : null };
    }
    const envelope = JSON.stringify(blob);
    if (row) {
      await tx.execute('UPDATE pass_vaults SET revision = ?, envelope = ? WHERE admin_id = ?',
        [blob.revision, envelope, session.adminId]);
    } else {
      await tx.execute('INSERT INTO pass_vaults (admin_id, revision, envelope) VALUES (?, ?, ?)',
        [session.adminId, blob.revision, envelope]);
    }
    return { conflict: false as const };
  });
}

export const snapshotReasons = [
  'import', 'password_change', 'cloud_migration', 'reset', 'v1_migration', 'manual', 'conflict',
] as const;
type SnapshotReason = typeof snapshotReasons[number];

export async function listCloudSnapshots(adminId: number) {
  const [rows] = await database().execute<RowDataPacket[]>(
    `SELECT id, reason, format_version, revision, envelope,
      DATE_FORMAT(created_at, '%Y-%m-%dT%H:%i:%s.%fZ') AS created_at
     FROM pass_snapshots WHERE admin_id = ?
     ORDER BY created_at DESC, id DESC LIMIT 10`, [adminId]
  );
  return rows.map(row => ({ ...row, revision: Number(row.revision), envelope: decodeEnvelope(row.envelope) }));
}

export async function writeCloudSnapshot(session: Session, reason: SnapshotReason, blob: EncryptedVaultBlob) {
  return withTransaction(async tx => {
    await lockWriter(tx, session);
    const [[oldest]] = await tx.execute<RowDataPacket[]>(
      `SELECT id FROM pass_snapshots WHERE admin_id = ?
       ORDER BY created_at DESC, id DESC LIMIT 1 OFFSET 9`, [session.adminId]
    );
    if (oldest) {
      await tx.execute('DELETE FROM pass_snapshots WHERE admin_id = ? AND id = ?', [session.adminId, oldest.id]);
    }
    await tx.execute(
      `INSERT INTO pass_snapshots (id, admin_id, reason, format_version, revision, envelope, created_at)
       VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(6))`,
      [randomUUID(), session.adminId, reason, blob.version, getBlobRevision(blob), JSON.stringify(blob)]
    );
  });
}
