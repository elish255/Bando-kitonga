const { getAuth } = require('../../lib/auth');
const { sendJson } = require('../../lib/http');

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

const allowedRoutes = new Set([
  'change-password',
  'get-session',
  'request-password-reset',
  'reset-password',
  'sign-in/email',
  'sign-out',
]);

module.exports = async function betterAuthRoute(req, res) {
  const host = req.headers.host || 'localhost';
  const pathname = new URL(req.url || '/', `http://${host}`).pathname;
  const action = pathname.replace(/^\/api\/auth\/?/, '');

  if (!allowedRoutes.has(action)) {
    return sendJson(res, 404, { ok: false, error: 'Njia haipatikani.' });
  }

  const authHandler = await getAuthHandler();
  return authHandler(req, res);
};

module.exports.config = { api: { bodyParser: false } };
