import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const SESSION_COOKIE = 'erp_session';
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

function getSessionSecret() {
  const secret = process.env.ERP_SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

export function isAuthConfigured() {
  return Boolean(process.env.ERP_ADMIN_PASSWORD && getSessionSecret());
}

function safeEqual(left: Buffer, right: Buffer) {
  return left.length === right.length && timingSafeEqual(left, right);
}

export function verifyAdminPassword(candidate: unknown) {
  const expected = process.env.ERP_ADMIN_PASSWORD;
  if (typeof candidate !== 'string' || !expected) return false;

  const candidateHash = createHash('sha256').update(candidate).digest();
  const expectedHash = createHash('sha256').update(expected).digest();
  return safeEqual(candidateHash, expectedHash);
}

export function createSessionToken(now = Math.floor(Date.now() / 1000)) {
  const secret = getSessionSecret();
  if (!secret) throw new Error('ERP_SESSION_SECRET must contain at least 32 characters');

  const payload = `v1.${now + SESSION_TTL_SECONDS}.${randomBytes(16).toString('hex')}`;
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${signature}`;
}

export function verifySessionToken(token: string | undefined, now = Math.floor(Date.now() / 1000)) {
  const secret = getSessionSecret();
  if (!secret || !token) return false;

  const parts = token.split('.');
  if (parts.length !== 4 || parts[0] !== 'v1' || !/^[a-f0-9]{32}$/.test(parts[2])) return false;

  const expiresAt = Number(parts[1]);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= now) return false;

  const payload = parts.slice(0, 3).join('.');
  const expected = createHmac('sha256', secret).update(payload).digest();
  const supplied = Buffer.from(parts[3], 'hex');
  return /^[a-f0-9]{64}$/.test(parts[3]) && safeEqual(expected, supplied);
}
