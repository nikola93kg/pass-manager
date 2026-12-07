import { createCipheriv, createDecipheriv, createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const scryptOptions = { N: 65536, r: 8, p: 2, maxmem: 96 * 1024 * 1024 };
const hashPrefix = 'scrypt-65536-8-2';
const dummyHash = [hashPrefix, Buffer.alloc(16).toString('hex'), Buffer.alloc(32).toString('hex')].join(':');
const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const mfaAad = Buffer.from('nmark-pass-vault:admin:1:totp:v1');

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, 32, scryptOptions);
  return [hashPrefix, salt.toString('hex'), hash.toString('hex')].join(':');
}

export async function verifyPassword(password, storedHash) {
  const format = /^scrypt-65536-8-2:[0-9a-f]{32}:[0-9a-f]{64}$/;
  const valid = typeof storedHash === 'string' && format.test(storedHash);
  const [, salt, hash] = (valid ? storedHash : dummyHash).split(':');
  const actual = await derive(password, Buffer.from(salt, 'hex'), 32, scryptOptions);
  return timingSafeEqual(actual, Buffer.from(hash, 'hex')) && valid;
}

export function mfaEncryptionKey() {
  const raw = process.env.VAULT_MFA_KEY ?? '';
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error('VAULT_MFA_KEY must be 32 random bytes in hex.');
  return Buffer.from(raw, 'hex');
}

export function sealTotp(seed) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', mfaEncryptionKey(), iv);
  cipher.setAAD(mfaAad);
  const ciphertext = Buffer.concat([cipher.update(seed), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}

export function openTotp(box) {
  if (box.length !== 48) throw new Error('Invalid TOTP configuration.');
  const decipher = createDecipheriv('aes-256-gcm', mfaEncryptionKey(), box.subarray(0, 12));
  decipher.setAAD(mfaAad);
  decipher.setAuthTag(box.subarray(12, 28));
  return Buffer.concat([decipher.update(box.subarray(28)), decipher.final()]);
}

export function encodeTotpSeed(seed) {
  let bits = 0;
  let value = 0;
  let encoded = '';
  for (const byte of seed) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      encoded += base32Alphabet[(value >> bits) & 31];
    }
  }
  if (bits) encoded += base32Alphabet[(value << (5 - bits)) & 31];
  return encoded;
}

export function totpAtStep(seed, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = createHmac('sha1', seed).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}

export function matchingTotpStep(seed, code, lastUsed = -1, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const step = Math.floor(now / 30_000);
  const supplied = Buffer.from(code);
  for (const candidate of [step, step - 1, step + 1]) {
    if (candidate > lastUsed && candidate >= 0 &&
        timingSafeEqual(supplied, Buffer.from(totpAtStep(seed, candidate)))) return candidate;
  }
  return null;
}
