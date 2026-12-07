import { revokeSession, setSessionCookie } from '@/lib/auth/sessions';
import { api, json } from '@/lib/security/api';

export const dynamic = 'force-dynamic';

export const POST = api(async request => {
  await revokeSession(request);
  return setSessionCookie(json({ signedOut: true }), '', 0);
}, true);
