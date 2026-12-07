import { z } from 'zod';
import { adminEmail } from '@/lib/auth/identity.mjs';
import { beginSession, readSession, setSessionCookie } from '@/lib/auth/sessions';
import { api, json, readJson, RequestError } from '@/lib/security/api';
import { takeRateLimit } from '@/lib/security/rateLimit';
import type { AuthSessionState } from '@/lib/types';

export const dynamic = 'force-dynamic';

const credentials = z.strictObject({
  email: adminEmail,
  password: z.string().min(1).max(256),
});

function state(email?: string, assurance?: 1 | 2): AuthSessionState {
  return {
    mode: 'cloud',
    step: assurance === 2 ? 'authenticated' : assurance === 1 ? 'mfa_challenge' : 'sign_in',
    userEmail: email ?? null,
    userId: assurance ? '1' : null,
    aal: assurance ? (assurance === 2 ? 'aal2' : 'aal1') : null,
    hasTotpFactor: Boolean(assurance),
  };
}

export const GET = api(async request => {
  const session = await readSession(request);
  return json(state(session?.email, session?.assurance));
});

export const POST = api(async request => {
  const parsed = credentials.safeParse(await readJson(request, 4096));
  if (!parsed.success) throw new RequestError(400, 'Please provide a valid email and password.');
  if (!await takeRateLimit('signin')) throw new RequestError(429, 'Too many sign-in attempts. Try again later.');

  const { email, password } = parsed.data;
  const session = await beginSession(email, password, request);
  if (!session) throw new RequestError(401, 'Invalid credentials or access denied.');
  return setSessionCookie(json(state(email, 1)), session.token, session.maxAge);
}, true);
