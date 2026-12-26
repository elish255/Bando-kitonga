const { eq } = require('drizzle-orm');
const { db } = require('../../lib/db');
const { paymentProviderSettings } = require('../../lib/schema');
const splashpay = require('../../lib/splashpay');
const noripesa = require('../../lib/noripesa');
const { getAdminSession } = require('../../lib/admin-auth');
const { isSameOrigin, sendJson } = require('../../lib/http');

module.exports = async function testSplashPayConnection(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'Njia hii inakubali POST pekee.' });
  }
  if (!isSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: 'Ombi halikuruhusiwa.' });
  }

  try {
    const session = await getAdminSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: 'Ingia kama admin ili kuendelea.' });

    const [settings] = await db.select({ provider: paymentProviderSettings.provider })
      .from(paymentProviderSettings)
      .where(eq(paymentProviderSettings.id, 1))
      .limit(1);
    const provider = settings?.provider === 'noripesa' ? 'noripesa' : 'splashpay';
    const client = provider === 'noripesa' ? noripesa : splashpay;
    const credentials = client.getCredentialStatus();
    if (!credentials.configured) {
      return sendJson(res, 503, {
        ok: false,
        error: provider === 'noripesa'
          ? 'Funguo za Noripesa hazijasanidiwa kwenye seva.'
          : 'Funguo za SplashPay hazijasanidiwa vizuri.',
      });
    }

    if (provider === 'noripesa') {
      await noripesa.requestNoripesa('/ping', { method: 'GET' });
      return sendJson(res, 200, { ok: true, message: 'Muunganisho wa Noripesa uko tayari.', mode: credentials.mode });
    }

    await splashpay.requestSplashPay('/merchant-balance', { method: 'GET' });
    return sendJson(res, 200, { ok: true, message: 'Muunganisho wa SplashPay uko tayari.', mode: credentials.mode });
  } catch (error) {
    if (error.message === 'SPLASHPAY_CONFIGURATION_MISSING' || error.message === 'NORIPESA_CONFIGURATION_MISSING') {
      return sendJson(res, 503, { ok: false, error: 'Funguo za provider aliyechaguliwa hazijasanidiwa vizuri.' });
    }
    const provider = (await db.select({ provider: paymentProviderSettings.provider })
      .from(paymentProviderSettings)
      .where(eq(paymentProviderSettings.id, 1))
      .limit(1).catch(() => []))[0]?.provider === 'noripesa' ? 'Noripesa' : 'SplashPay';
    if (error.status === 401 || error.status === 403) {
      return sendJson(res, 502, { ok: false, error: `${provider} haikuthibitisha funguo zilizowekwa.` });
    }
    return sendJson(res, 502, { ok: false, error: `${provider} haipatikani kwa sasa. Jaribu tena baadaye.` });
  }
};
