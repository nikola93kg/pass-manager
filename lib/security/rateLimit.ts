import type { RowDataPacket } from 'mysql2/promise';
import { withTransaction } from '@/lib/db';

const limits = {
  signin: { count: 10, seconds: 15 * 60 },
  totp: { count: 10, seconds: 15 * 60 },
  read: { count: 120, seconds: 5 * 60 },
  write: { count: 60, seconds: 5 * 60 },
} as const;

export async function takeRateLimit(bucket: keyof typeof limits): Promise<boolean> {
  const { count, seconds } = limits[bucket];
  // One account-wide bucket per operation. Forwarded client IPs are never trusted.
  return withTransaction(async tx => {
    await tx.execute(
      `INSERT INTO pass_rate_limits (bucket, hits, expires_at)
       VALUES (?, 1, TIMESTAMPADD(SECOND, ?, UTC_TIMESTAMP(6)))
       ON DUPLICATE KEY UPDATE
         hits = IF(expires_at <= UTC_TIMESTAMP(6), 1, LEAST(hits + 1, ?)),
         expires_at = IF(expires_at <= UTC_TIMESTAMP(6), VALUES(expires_at), expires_at)`,
      [bucket, seconds, count + 1]
    );
    const [[row]] = await tx.execute<RowDataPacket[]>(
      'SELECT hits FROM pass_rate_limits WHERE bucket = ?', [bucket]
    );
    return row.hits <= count;
  });
}
