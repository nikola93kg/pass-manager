import { NextResponse, type NextRequest } from 'next/server';
import { getSecurityHeaders } from '@/lib/security/csp';

function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

export function proxy(request: NextRequest) {
  const isDev = process.env.NODE_ENV !== 'production';
  const nonce = generateNonce();
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);

  const securityHeaders = getSecurityHeaders({
    nonce,
    isDev,
  });

  // Pass CSP on request headers so Next.js App Router attaches the nonce to its inline scripts
  requestHeaders.set('Content-Security-Policy', securityHeaders['Content-Security-Policy']);

  const response = NextResponse.next({
    request: { headers: requestHeaders },
  });

  response.headers.set('Cache-Control', 'private, no-store');
  for (const [key, value] of Object.entries(securityHeaders)) {
    response.headers.set(key, value);
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Apply to all routes except Next.js internal static/image assets and favicon.
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
