const { requestSplashPay, getCredentialStatus } = require('../../lib/splashpay');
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

    const credentials = getCredentialStatus();
    if (!credentials.configured) {
      return sendJson(res, 503, { ok: false, error: 'Funguo za SplashPay hazijasanidiwa vizuri.' });
    }

    await requestSplashPay('/merchant-balance', { method: 'GET' });
    return sendJson(res, 200, { ok: true, message: 'Muunganisho wa SplashPay uko tayari.', mode: credentials.mode });
  } catch (error) {
    if (error.message === 'SPLASHPAY_CONFIGURATION_MISSING') {
      return sendJson(res, 503, { ok: false, error: 'Funguo za SplashPay hazijasanidiwa vizuri.' });
    }
    if (error.status === 401 || error.status === 403) {
      return sendJson(res, 502, { ok: false, error: 'SplashPay haikuthibitisha funguo zilizowekwa.' });
    }
    return sendJson(res, 502, { ok: false, error: 'SplashPay haipatikani kwa sasa. Jaribu tena baadaye.' });
  }
};
