import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
export const validHash = (value) => typeof value === 'string' && /^s1:[a-f0-9]{32}:[a-f0-9]{64}$/.test(value);
export const validPassword = (p) => typeof p === 'string' && p.length >= 10 && p.length <= 256;

export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 });
  return ['s1', salt, key.toString('hex')].join(':');
}

export async function matches(password, hash) {
  const result = await hashPassword(password, hash.split(':')[1]);
  return timingSafeEqual(Buffer.from(hash), Buffer.from(result));
}
