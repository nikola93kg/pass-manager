import { z } from 'zod';
import { finishMfa, readSession, setSessionCookie } from '@/lib/auth/sessions';
import { api, json, readJson, RequestError } from '@/lib/security/api';
import { takeRateLimit } from '@/lib/security/rateLimit';

export const dynamic = 'force-dynamic';

const challenge = z.strictObject({ code: z.string().regex(/^\d{6}$/) });

export const POST = api(async request => {
  const session = await readSession(request);
  if (!session || session.assurance !== 1) throw new RequestError(401, 'A pending sign-in is required.');
  const parsed = challenge.safeParse(await readJson(request, 1024));
  if (!parsed.success) throw new RequestError(400, 'Enter a six-digit authenticator code.');
  if (!await takeRateLimit('totp')) throw new RequestError(429, 'Too many verification attempts. Try again later.');

  const verified = await finishMfa(session, parsed.data.code);
  if (!verified) throw new RequestError(403, 'Authentication code rejected. Wait for a new code and try again.');
  return setSessionCookie(json({ verified: true }), verified.token, verified.maxAge);
}, true);
