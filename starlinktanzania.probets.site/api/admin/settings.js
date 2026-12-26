const { eq } = require('drizzle-orm');
const { db } = require('../../lib/db');
const { paymentProviderSettings } = require('../../lib/schema');
const { getCredentialStatus: getSplashPayCredentialStatus } = require('../../lib/splashpay');
const { getCredentialStatus: getNoripesaCredentialStatus } = require('../../lib/noripesa');
const { getAdminSession } = require('../../lib/admin-auth');
const { isSameOrigin, parseJsonBody, sendJson } = require('../../lib/http');

async function readSettings() {
  const [settings] = await db.select()
    .from(paymentProviderSettings)
    .where(eq(paymentProviderSettings.id, 1))
    .limit(1);
  return settings || null;
}

function credentialStatus(provider) {
  return provider === 'noripesa'
    ? getNoripesaCredentialStatus()
    : getSplashPayCredentialStatus();
}

function responseSettings(settings) {
  const credentials = credentialStatus(settings.provider);
  return {
    provider: settings.provider,
    enabled: settings.enabled,
    mode: credentials.mode,
    credentialsConfigured: credentials.configured,
    updatedAt: settings.updatedAt,
  };
}

module.exports = async function managePaymentSettings(req, res) {
  if (!['GET', 'PUT'].includes(req.method)) {
    res.setHeader('Allow', 'GET, PUT');
    return sendJson(res, 405, { ok: false, error: 'Njia hii haikubaliki.' });
  }

  let session;
  try {
    session = await getAdminSession(req);
  } catch {
    return sendJson(res, 503, { ok: false, error: 'Uthibitishaji haupatikani kwa sasa.' });
  }
  if (!session) return sendJson(res, 401, { ok: false, error: 'Ingia kama admin ili kuendelea.' });

  try {
    if (req.method === 'GET') {
      const settings = await readSettings();
      if (!settings) return sendJson(res, 503, { ok: false, error: 'Mipangilio ya malipo haipo.' });
      return sendJson(res, 200, { ok: true, settings: responseSettings(settings) });
    }

    if (!isSameOrigin(req)) {
      return sendJson(res, 403, { ok: false, error: 'Ombi halikuruhusiwa.' });
    }
    const body = parseJsonBody(req);
    const current = await readSettings();
    const provider = body?.provider === undefined ? current?.provider || 'splashpay' : body.provider;
    const enabled = body?.enabled === undefined ? current?.enabled ?? true : body.enabled;
    if (!['splashpay', 'noripesa'].includes(provider) || typeof enabled !== 'boolean' ||
        (body?.provider === undefined && body?.enabled === undefined)) {
      return sendJson(res, 400, { ok: false, error: 'Chagua provider na hali sahihi ya malipo.' });
    }
    if (enabled && !credentialStatus(provider).configured) {
      return sendJson(res, 503, {
        ok: false,
        error: provider === 'noripesa'
          ? 'Funguo za Noripesa hazijasanidiwa kwenye seva.'
          : 'Funguo za SplashPay hazijasanidiwa vizuri.',
      });
    }

    const [settings] = await db.insert(paymentProviderSettings)
      .values({ id: 1, provider, enabled, updatedBy: session.user.email })
      .onConflictDoUpdate({
        target: paymentProviderSettings.id,
        set: { provider, enabled, updatedBy: session.user.email, updatedAt: new Date() },
      })
      .returning();

    return sendJson(res, 200, { ok: true, settings: responseSettings(settings) });
  } catch {
    return sendJson(res, 500, { ok: false, error: 'Imeshindikana kuhifadhi mipangilio ya malipo.' });
  }
};
