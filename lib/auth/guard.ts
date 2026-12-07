import { RequestError } from '@/lib/security/api';
import { readSession } from './sessions';

export async function authorizeVaultAccess(request: Request) {
  const session = await readSession(request);
  if (!session) throw new RequestError(401, 'Authentication required.', 'UNAUTHENTICATED');
  if (session.assurance !== 2) {
    throw new RequestError(403, 'TOTP verification is required.', 'MFA_REQUIRED');
  }
  return session;
}
