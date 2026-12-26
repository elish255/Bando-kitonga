const { desc } = require('drizzle-orm');
const { db } = require('../../lib/db');
const { paymentTransactions } = require('../../lib/schema');
const { getAdminSession } = require('../../lib/admin-auth');
const { sendJson } = require('../../lib/http');

module.exports = async function listRecentPayments(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { ok: false, error: 'Njia hii inakubali GET pekee.' });
  }

  try {
    const session = await getAdminSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: 'Ingia kama admin ili kuendelea.' });

    const rows = await db.select({
      reference: paymentTransactions.reference,
      bundleId: paymentTransactions.bundleId,
      amount: paymentTransactions.amount,
      status: paymentTransactions.status,
      createdAt: paymentTransactions.createdAt,
    })
      .from(paymentTransactions)
      .orderBy(desc(paymentTransactions.createdAt))
      .limit(12);

    return sendJson(res, 200, { ok: true, items: rows });
  } catch {
    return sendJson(res, 500, { ok: false, error: 'Imeshindikana kupata historia ya malipo.' });
  }
};
