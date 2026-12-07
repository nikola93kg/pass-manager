import { z } from 'zod';
import { authorizeVaultAccess } from '@/lib/auth/guard';
import { loadCloudVault, writeCloudVault } from '@/lib/db/vault';
import { api, json, readJson, RequestError } from '@/lib/security/api';
import { maxEnvelopeRequestBytes, parseEnvelope } from '@/lib/security/envelope';
import { takeRateLimit } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

const syncPayload = z.strictObject({ expectedRevision: z.number().int().nonnegative(), blob: z.unknown() });

export const GET = api(async request => {
  const session = await authorizeVaultAccess(request);
  if (!await takeRateLimit('read')) throw new RequestError(429, 'Rate limit exceeded.');
  const blob = await loadCloudVault(session.adminId);
  return json({ exists: blob !== null, blob, revision: blob?.revision ?? 0, updatedAt: blob?.updatedAt ?? null });
});

export const PUT = api(async request => {
  const session = await authorizeVaultAccess(request);
  if (!await takeRateLimit('write')) throw new RequestError(429, 'Rate limit exceeded.');
  const parsed = syncPayload.safeParse(await readJson(request, maxEnvelopeRequestBytes));
  const blob = parsed.success ? parseEnvelope(parsed.data.blob) : null;
  if (!parsed.success || blob?.version !== 2 || blob.revision <= parsed.data.expectedRevision) {
    throw new RequestError(400, 'Expected an encrypted v2 envelope with a higher revision.');
  }

  const saved = await writeCloudVault(session, parsed.data.expectedRevision, blob);
  if (saved.conflict) {
    return json({
      error: 'Sync conflict: the remote revision has changed.',
      remoteRevision: saved.revision,
      remoteBlob: saved.blob,
    }, 409);
  }
  return json({ revision: blob.revision, updatedAt: blob.updatedAt });
}, true);
