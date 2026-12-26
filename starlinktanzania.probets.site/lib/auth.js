const { pool } = require('./db');

const secret = process.env.BETTER_AUTH_SECRET;
if (!secret || Buffer.byteLength(secret) < 32) {
  throw new Error('BETTER_AUTH_SECRET_MISSING_OR_TOO_SHORT');
}

const baseURL = process.env.BETTER_AUTH_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : process.env.V0_RUNTIME_URL || `http://localhost:${process.env.PORT || 4174}`);

function originOf(value) {
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

const trustedOrigins = new Set();
const canonicalOrigin = originOf(baseURL);
if (canonicalOrigin) trustedOrigins.add(canonicalOrigin);

if (process.env.NODE_ENV === 'development') {
  for (const origin of [
    'http://localhost:3000',
    'http://localhost:4174',
    process.env.V0_RUNTIME_URL,
    process.env.V0_DEV_APP_URL,
    process.env.V0_BUILD_URL,
    process.env.V0_SANDBOX_URL,
  ]) {
    const normalized = origin && originOf(origin);
    if (normalized) trustedOrigins.add(normalized);
  }
}

if (process.env.NODE_ENV === 'production') {
  for (const origin of [
    process.env.VERCEL_URL && `https://${process.env.VERCEL_URL}`,
    process.env.VERCEL_PROJECT_PRODUCTION_URL && `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`,
  ]) {
    const normalized = origin && originOf(origin);
    if (normalized) trustedOrigins.add(normalized);
  }
}

const authPromise = import('better-auth').then(({ betterAuth }) => betterAuth({
  database: pool,
  baseURL,
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
  },
  trustedOrigins: [...trustedOrigins],
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  ...(process.env.NODE_ENV === 'development'
    ? {
        advanced: {
          defaultCookieAttributes: {
            sameSite: 'none',
            secure: true,
          },
        },
      }
    : {}),
}));

module.exports = { getAuth: () => authPromise };
