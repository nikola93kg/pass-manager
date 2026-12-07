import { getAppOrigin } from '@/lib/env';

export function verifySameOriginRequest(request: Request): boolean {
  // The canonical origin is configured independently of all reverse-proxy headers.
  const fetchSite = request.headers.get('sec-fetch-site');
  return (fetchSite === null || fetchSite === 'same-origin') &&
    request.headers.get('origin') === getAppOrigin();
}
