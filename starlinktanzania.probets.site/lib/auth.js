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
    'http://localhost:4176',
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
    'https://bandokitonga.store',
    'https://www.bandokitonga.store',
  ]) {
    const normalized = origin && originOf(origin);
    if (normalized) trustedOrigins.add(normalized);
  }
}

async function sendPasswordResetEmail(email, url) {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const domain = process.env.RESEND_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!apiKey || !domain || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(domain)) {
    console.error('Bando Kitonga password reset email is not configured.');
    return;
  }

  const { Resend } = await import('resend');
  const { error } = await new Resend(apiKey).emails.send({
    from: `Bando Kitonga <no-reply@${domain}>`,
    to: [email],
    subject: 'Badilisha nenosiri la akaunti yako ya admin',
    text: `Habari,\n\nTumepokea ombi la kubadilisha nenosiri la akaunti ya admin ya Bando Kitonga. Fungua kiungo hiki ili kuweka nenosiri jipya:\n\n${url}\n\nKiungo hiki kina muda wa matumizi. Ikiwa hukuomba mabadiliko haya, puuza barua pepe hii.`,
  });
  if (error) throw new Error('PASSWORD_RESET_EMAIL_FAILED');
}

const authPromise = import('better-auth').then(({ betterAuth }) => betterAuth({
  database: pool,
  baseURL,
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
      if (!adminEmail || user.email?.trim().toLowerCase() !== adminEmail) return;

      const { waitUntil } = await import('@vercel/functions');
      waitUntil(sendPasswordResetEmail(user.email, url).catch(() => {
        console.error('Bando Kitonga password reset email could not be sent.');
      }));
    },
  },
  trustedOrigins: [...trustedOrigins],
  rateLimit: {
    enabled: true,
    customRules: {
      '/request-password-reset': { window: 60, max: 3 },
      '/reset-password': { window: 60, max: 5 },
    },
  },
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
