const { and, eq, inArray } = require('drizzle-orm');
const { db } = require('../lib/db');
const { paymentTransactions } = require('../lib/schema');
const { normalizeProviderStatus, publicPaymentStatus, requestSplashPay } = require('../lib/splashpay');
const { requestNoripesa } = require('../lib/noripesa');
const { isSameOrigin, parseJsonBody, sendJson } = require('../lib/http');

const REFERENCE_PATTERN = /^(?:(?:bk|np)_[0-9a-f]{32}|inv_[0-9a-f]{32}|inv-[0-9a-z]{8}-[0-9a-f]{8})$/i;
const MUTABLE_STATUSES = ['initiating', 'pending', 'processing'];

function matchesStoredPayment(remote, local) {
  return remote?.reference === local.reference &&
    Number(remote?.amount) === local.amount &&
    String(remote?.currency || '').toUpperCase() === 'TZS';
}

module.exports = async function status(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'Njia hii inakubali POST pekee.' });
  }
  if (!isSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: 'Ombi halikuruhusiwa.' });
  }

  const body = parseJsonBody(req);
  const reference = typeof body?.reference === 'string' ? body.reference : '';
  if (!REFERENCE_PATTERN.test(reference)) {
    return sendJson(res, 400, { ok: false, error: 'Kumbukumbu ya malipo si sahihi.' });
  }

  try {
    const [local] = await db.select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.reference, reference))
      .limit(1);
    if (!local) return sendJson(res, 404, { ok: false, error: 'Malipo hayajapatikana.' });

    if (!MUTABLE_STATUSES.includes(local.status)) {
      return sendJson(res, 200, { ok: true, status: publicPaymentStatus(local.status) });
    }

    try {
      const isNoripesa = reference.startsWith('np_');
      const payload = isNoripesa
        ? await requestNoripesa('/status', {
            method: 'POST',
            body: { reference: local.providerReference || local.reference },
          })
        : await requestSplashPay('/payments/check-status', {
            method: 'POST',
            body: { reference },
          });
      const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
      const matchesPayment = isNoripesa
        ? data?.merchant_reference === local.reference &&
          (local.providerReference === null || local.providerReference === data?.reference) &&
          Number(data?.amount) === local.amount && String(data?.currency || '').toUpperCase() === 'TZS'
        : matchesStoredPayment(data, local);

      if (matchesPayment) {
        const gatewayStatus = normalizeProviderStatus(data.payment_status || data.transaction_status || data.status);
        await db.update(paymentTransactions)
          .set({ status: gatewayStatus, updatedAt: new Date() })
          .where(and(
            eq(paymentTransactions.reference, reference),
            inArray(paymentTransactions.status, MUTABLE_STATUSES),
          ));
      }
    } catch (error) {
      if (error.message === 'SPLASHPAY_CONFIGURATION_MISSING' || error.message === 'NORIPESA_CONFIGURATION_MISSING') {
        return sendJson(res, 503, { ok: false, error: 'Malipo hayajasanidiwa bado.' });
      }
    }

    const [current] = await db.select({ status: paymentTransactions.status })
      .from(paymentTransactions)
      .where(eq(paymentTransactions.reference, reference))
      .limit(1);
    return sendJson(res, 200, { ok: true, status: publicPaymentStatus(current?.status || 'pending') });
  } catch {
    return sendJson(res, 500, { ok: false, error: 'Imeshindikana kupata hali ya malipo.' });
  }
};
