const crypto = require('crypto');

const ADMIN_PIN = process.env.ADMIN_PIN || 'bakery2026';
const TOKEN_SECRET = process.env.TOKEN_SECRET || 'tdc-artisan-bakery-secret-2026';
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

/**
 * Verifies the staff/admin PIN using constant-time comparison.
 */
function verifyAdminPin(pin) {
  if (typeof pin !== 'string') return false;
  const a = Buffer.from(pin);
  const b = Buffer.from(ADMIN_PIN);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Generates a signed stateless bearer token for the admin dashboard.
 */
function createAdminToken() {
  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + TOKEN_TTL_MS
    })
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

/**
 * Validates a signed bearer token from the Authorization header.
 */
function verifyAdminToken(authHeader) {
  if (!authHeader || typeof authHeader !== 'string') return false;
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : authHeader.trim();
  const parts = token.split('.');
  if (parts.length !== 2) return false;

  const [payload, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(payload)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return false;
  }

  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return decoded.role === 'admin' && typeof decoded.exp === 'number' && decoded.exp > Date.now();
  } catch {
    return false;
  }
}

module.exports = {
  verifyAdminPin,
  createAdminToken,
  verifyAdminToken
};
