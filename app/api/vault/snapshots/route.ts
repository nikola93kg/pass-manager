import { z } from 'zod';
import { authorizeVaultAccess } from '@/lib/auth/guard';
import { listCloudSnapshots, snapshotReasons, writeCloudSnapshot } from '@/lib/db/vault';
import { api, json, readJson, RequestError } from '@/lib/security/api';
import { maxEnvelopeRequestBytes, parseEnvelope } from '@/lib/security/envelope';
import { takeRateLimit } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

const snapshotPayload = z.strictObject({ reason: z.enum(snapshotReasons), blob: z.unknown() });

export const GET = api(async request => {
  const session = await authorizeVaultAccess(request);
  if (!await takeRateLimit('read')) throw new RequestError(429, 'Rate limit exceeded.');
  return json({ snapshots: await listCloudSnapshots(session.adminId) });
});

export const POST = api(async request => {
  const session = await authorizeVaultAccess(request);
  if (!await takeRateLimit('write')) throw new RequestError(429, 'Rate limit exceeded.');
  const parsed = snapshotPayload.safeParse(await readJson(request, maxEnvelopeRequestBytes));
  const blob = parsed.success ? parseEnvelope(parsed.data.blob) : null;
  if (!parsed.success || !blob) throw new RequestError(400, 'Invalid encrypted snapshot payload.');
  await writeCloudSnapshot(session, parsed.data.reason, blob);
  return json({ saved: true }, 201);
}, true);
