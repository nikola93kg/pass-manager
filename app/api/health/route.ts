import type { RowDataPacket } from 'mysql2/promise';
import { database } from '@/lib/db';
import { openTotp } from '@/lib/auth/credentials.mjs';
import { getAppOrigin } from '@/lib/env';
import { api, json } from '@/lib/security/api';

export const dynamic = 'force-dynamic';

export const GET = api(async () => {
  getAppOrigin();
  const [[admin]] = await database().execute<RowDataPacket[]>(`
    SELECT totp_box FROM pass_admin WHERE id = 1 AND EXISTS (
      SELECT version FROM pass_schema_migrations WHERE version = '002_vault.sql'
    )`);
  const ready = Boolean(admin);
  if (admin) openTotp(admin.totp_box).fill(0);
  return json({ ok: ready, service: 'nmark-pass-vault' }, ready ? 200 : 503);
});
