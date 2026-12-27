const { getAuth } = require('../../../lib/auth');
const { sendJson } = require('../../../lib/http');

let authHandlerPromise;

function getAuthHandler() {
  if (!authHandlerPromise) {
    authHandlerPromise = Promise.all([
      import('better-auth/node'),
      getAuth(),
    ]).then(([{ toNodeHandler }, auth]) => toNodeHandler(auth.handler));
  }
  return authHandlerPromise;
}

module.exports = async function passwordResetLinkRoute(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { ok: false, error: 'Njia haipatikani.' });
  }

  const authHandler = await getAuthHandler();
  return authHandler(req, res);
};

module.exports.config = { api: { bodyParser: false } };
