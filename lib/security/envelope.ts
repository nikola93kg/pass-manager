import { z } from 'zod';
import { MAX_CIPHERTEXT_BYTES, validateBlobStructure } from '@/lib/crypto';
import type { EncryptedVaultBlob } from '@/lib/types';

// Allows the largest valid ciphertext after base64 expansion and bounded JSON metadata.
export const maxEnvelopeRequestBytes = Math.ceil(MAX_CIPHERTEXT_BYTES / 3) * 4 + 4096;
const kdf = z.strictObject({
  algorithm: z.literal('argon2id'),
  salt: z.string().max(88),
  memory: z.number().int(),
  iterations: z.number().int(),
  parallelism: z.number().int(),
});
const encryption = z.strictObject({
  algorithm: z.literal('AES-256-GCM'),
  iv: z.string().length(16),
});
const ciphertext = z.string().max(Math.ceil(MAX_CIPHERTEXT_BYTES / 3) * 4);
const schema = z.discriminatedUnion('version', [
  z.strictObject({ version: z.literal(1), kdf, encryption, ciphertext }),
  z.strictObject({
    version: z.literal(2), kdf, ciphertext,
    encryption: encryption.extend({ aadVersion: z.literal(1) }),
    revision: z.number().int().nonnegative(),
    updatedAt: z.iso.datetime({ offset: true }).max(40),
    updatedByDevice: z.string().max(128).optional(),
  }),
]).refine(validateBlobStructure);

export function parseEnvelope(input: unknown): EncryptedVaultBlob | null {
  const result = schema.safeParse(input);
  return result.success ? result.data : null;
}
