const { createHmac, randomBytes } = require('node:crypto');
const { eq } = require('drizzle-orm');
const { db } = require('../lib/db');
const { paymentProviderSettings, paymentTransactions } = require('../lib/schema');
const {
  generateCustomerEmail,
  normalizeCustomerName,
  normalizePhone,
  normalizeProviderStatus,
  packageAmount,
  publicPaymentStatus,
  requestSplashPay,
} = require('../lib/splashpay');
const { requestNoripesa } = require('../lib/noripesa');
const { isSameOrigin, parseJsonBody, sendJson } = require('../lib/http');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function updateTransaction(reference, values) {
  await db.update(paymentTransactions)
    .set({ ...values, updatedAt: new Date() })
    .where(eq(paymentTransactions.reference, reference));
}

module.exports = async function collect(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { ok: false, error: 'Njia hii inakubali POST pekee.' });
  }
  if (!isSameOrigin(req)) {
    return sendJson(res, 403, { ok: false, error: 'Ombi halikuruhusiwa.' });
  }

  const body = parseJsonBody(req);
  const amount = packageAmount(body?.package);
  const phone = normalizePhone(body?.phone);
  const customerName = normalizeCustomerName(body?.name);
  const customerEmail = customerName ? generateCustomerEmail(customerName) : null;
  const operationId = typeof body?.operationId === 'string' ? body.operationId : '';

  if (!amount || !phone || !customerName || !customerEmail || !UUID_PATTERN.test(operationId)) {
    return sendJson(res, 400, { ok: false, error: 'Hakiki kifurushi, jina na namba ya simu.' });
  }
  if (!process.env.BETTER_AUTH_SECRET || Buffer.byteLength(process.env.BETTER_AUTH_SECRET) < 32) {
    return sendJson(res, 503, { ok: false, error: 'Malipo hayajasanidiwa bado. Jaribu tena baadaye.' });
  }

  try {
    const [providerSettings] = await db.select({
      enabled: paymentProviderSettings.enabled,
      provider: paymentProviderSettings.provider,
    })
      .from(paymentProviderSettings)
      .where(eq(paymentProviderSettings.id, 1))
      .limit(1);
    if (!providerSettings?.enabled) {
      return sendJson(res, 503, { ok: false, error: 'Malipo yamesitishwa kwa sasa.' });
    }
    const provider = providerSettings.provider === 'noripesa' ? 'noripesa' : 'splashpay';

    const operationHash = createHmac('sha256', process.env.BETTER_AUTH_SECRET)
      .update(JSON.stringify({ package: body.package, amount, phone, customerName, customerEmail }))
      .digest('hex');
    const [existing] = await db.select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.operationId, operationId))
      .limit(1);

    if (existing) {
      if (existing.operationHash !== operationHash) {
        return sendJson(res, 409, { ok: false, error: 'Ombi hili tayari limetumika kwa taarifa tofauti.' });
      }
      if (['failed', 'cancelled', 'expired'].includes(existing.status)) {
        return sendJson(res, 409, { ok: false, allowRetry: true, error: 'Ombi la awali halikukamilika. Jaribu tena.' });
      }
      return sendJson(res, 200, {
        ok: true,
        reference: existing.reference,
        phone: `+${phone}`,
        status: publicPaymentStatus(existing.status),
      });
    }

    const reference = provider === 'noripesa'
      ? `np_${operationId.replace(/-/g, '')}`
      : `INV-${Date.now().toString(36).toUpperCase()}-${randomBytes(4).toString('hex').toUpperCase()}`;
    await db.insert(paymentTransactions).values({
      reference,
      operationId,
      bundleId: body.package,
      amount,
      operationHash,
      status: 'initiating',
    }).onConflictDoNothing();

    const [saved] = await db.select()
      .from(paymentTransactions)
      .where(eq(paymentTransactions.operationId, operationId))
      .limit(1);
    if (!saved || saved.operationHash !== operationHash) {
      return sendJson(res, 409, { ok: false, error: 'Ombi hili tayari limetumika.' });
    }
    if (saved.reference !== reference) {
      return sendJson(res, 200, {
        ok: true,
        reference: saved.reference,
        phone: `+${phone}`,
        status: publicPaymentStatus(saved.status),
      });
    }

    try {
      const payload = provider === 'noripesa'
        ? await requestNoripesa('/collect', {
            method: 'POST',
            idempotencyKey: operationId,
            body: {
              amount,
              phone,
              customer_name: customerName,
              customer_email: customerEmail,
              merchant_reference: reference,
              description: `Bando ${body.package}`,
            },
          })
        : await requestSplashPay('/payments/mobile-money', {
            method: 'POST',
            idempotencyKey: operationId,
            body: {
              amount,
              currency: 'TZS',
              reference,
              phone,
              customer_name: customerName,
              customer_email: customerEmail,
            },
          });
      const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
      const matchesOperation = provider === 'noripesa'
        ? data?.merchant_reference === reference && Number(data?.amount) === amount &&
          String(data?.currency || '').toUpperCase() === 'TZS'
        : data?.reference === reference && Number(data?.amount) === amount &&
          String(data?.currency || '').toUpperCase() === 'TZS';
      const paymentStatus = matchesOperation
        ? normalizeProviderStatus(data?.payment_status || data?.transaction_status || data?.status)
        : 'pending';
      const providerReference = provider === 'noripesa'
        ? (typeof data?.reference === 'string' ? data.reference.slice(0, 160) : null)
        : (typeof data?.transaction_id === 'string' ? data.transaction_id.slice(0, 160) : null);

      await updateTransaction(reference, {
        status: paymentStatus,
        providerReference,
      });

      return sendJson(res, 200, {
        ok: true,
        reference,
        phone: `+${phone}`,
        status: publicPaymentStatus(paymentStatus),
      });
    } catch (error) {
      const errorCode = String(error.code || '').toUpperCase();
      if (errorCode === 'DUPLICATE_REQUEST' || errorCode === 'PROVIDER_OUTCOME_UNKNOWN') {
        await updateTransaction(reference, { status: 'pending' });
        return sendJson(res, 200, { ok: true, reference, phone: `+${phone}`, status: 'processing' });
      }
      if (errorCode === 'PUSH_IN_PROGRESS') {
        await updateTransaction(reference, { status: 'failed' });
        return sendJson(res, 429, {
          ok: false,
          allowRetry: true,
          error: 'Ombi la awali bado liko wazi kwenye simu hii. Kamilisha au ghairi ombi hilo, kisha ujaribu tena.',
        });
      }
      if (error.status && error.status < 500 && error.status !== 429) {
        await updateTransaction(reference, { status: 'failed' });
        return sendJson(res, 502, {
          ok: false,
          allowRetry: true,
          error: `${provider === 'noripesa' ? 'Noripesa' : 'SplashPay'} haikukubali ombi la malipo. Hakiki taarifa kisha ujaribu tena.`,
        });
      }
      if (error.status === 429) {
        await updateTransaction(reference, { status: 'failed' });
        return sendJson(res, 503, {
          ok: false,
          allowRetry: true,
          error: 'Maombi ya malipo ni mengi kwa sasa. Subiri kidogo kisha ujaribu tena.',
        });
      }
      if (error.message === 'SPLASHPAY_CONFIGURATION_MISSING' || error.message === 'NORIPESA_CONFIGURATION_MISSING') {
        await updateTransaction(reference, { status: 'failed' });
        return sendJson(res, 503, { ok: false, allowRetry: true, error: 'Malipo hayajasanidiwa bado. Jaribu tena baadaye.' });
      }

      await updateTransaction(reference, { status: 'pending' });
      return sendJson(res, 200, { ok: true, reference, phone: `+${phone}`, status: 'processing' });
    }
  } catch {
    return sendJson(res, 500, { ok: false, error: 'Imeshindikana kuanzisha malipo. Jaribu tena baadaye.' });
  }
};
