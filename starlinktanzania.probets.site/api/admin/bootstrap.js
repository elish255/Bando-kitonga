const { timingSafeEqual } = require('node:crypto');
const { eq } = require('drizzle-orm');
const { getAuth } = require('../../lib/auth');
const { db } = require('../../lib/db');
const { user } = require('../../lib/schema');
const { headersFromRequest, isSameOrigin, parseJsonBody, sendJson } = require('../../lib/http');

function matchesSetupToken(candidate, expected) {
  if (!candidate || !expected) return false;
  const actualBuffer = Buffer.from(candidate);
  const expectedBuffer = Buffer.from(expected);
  return expectedBuffer.length >= 32 && actualBuffer.length === expectedBuffer.length &&
    timingSafeEqual(actualBuffer, expectedBuffer);
}

module.exports = async function bootstrapAdmin(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'Njia hii inakubali POST pekee.' });
  }
  if (!isSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: 'Ombi halikuruhusiwa.' });
  }

  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const setupToken = process.env.ADMIN_SETUP_TOKEN;
  if (!adminEmail || !setupToken || Buffer.byteLength(setupToken) < 32) {
    return sendJson(res, 503, { ok: false, error: 'Usanidi wa akaunti ya admin haujakamilika.' });
  }

  const body = parseJsonBody(req);
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body?.password === 'string' ? body.password : '';
  const token = typeof body?.token === 'string' ? body.token : '';
  if (email !== adminEmail || password.length < 12 || password.length > 128 ||
      !matchesSetupToken(token, setupToken)) {
    return sendJson(res, 401, { ok: false, error: 'Taarifa za usanidi si sahihi.' });
  }

  try {
    const existing = await db.select({ id: user.id })
      .from(user)
      .where(eq(user.email, adminEmail))
      .limit(1);
    if (existing.length) {
      return sendJson(res, 409, { ok: false, error: 'Akaunti ya admin tayari imesanidiwa.' });
    }

    const auth = await getAuth();
    await auth.api.signUpEmail({
      headers: headersFromRequest(req),
      body: {
        name: 'Bando Kitonga Admin',
        email: adminEmail,
        password,
      },
    });

    return sendJson(res, 201, { ok: true, message: 'Akaunti ya admin imesanidiwa. Ingia ili kuendelea.' });
  } catch {
    const racedUser = await db.select({ id: user.id })
      .from(user)
      .where(eq(user.email, adminEmail))
      .limit(1)
      .catch(() => []);
    if (racedUser.length) {
      return sendJson(res, 409, { ok: false, error: 'Akaunti ya admin tayari imesanidiwa.' });
    }
    return sendJson(res, 400, { ok: false, error: 'Imeshindikana kusanidi akaunti. Hakiki taarifa kisha ujaribu tena.' });
  }
};
