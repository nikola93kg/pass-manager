import { NextResponse } from 'next/server';
import { verifySameOriginRequest } from './csrf';

export function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export class RequestError extends Error {
  constructor(readonly status: number, message: string, readonly code?: string) {
    super(message);
  }
}

export function api(handler: (request: Request) => Promise<NextResponse>, mutation = false) {
  return async (request: Request) => {
    try {
      if (mutation && !verifySameOriginRequest(request)) {
        throw new RequestError(403, 'Request origin rejected.');
      }
      return await handler(request);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message, code: error.code }, error.status);
      return json({ error: 'Pass Vault service is temporarily unavailable.' }, 503);
    }
  };
}

export async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415, 'Expected an application/json request.');
  }
  if (Number(request.headers.get('content-length')) > maxBytes) {
    throw new RequestError(413, 'Request is too large.');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, 'Request body is required.');
  let length = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) {
        void reader.cancel().catch(() => {});
        throw new RequestError(413, 'Request is too large.');
      }
      chunks.push(value);
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, length)));
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, 'Invalid JSON body.');
  } finally {
    reader.releaseLock();
  }
}
