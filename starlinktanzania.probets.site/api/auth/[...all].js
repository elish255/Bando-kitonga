const { toNodeHandler } = require('better-auth/node');
const { auth } = require('../../lib/auth');
const { sendJson } = require('../../lib/http');

const authHandler = toNodeHandler(auth.handler);
const allowedRoutes = new Set([
  'change-password',
  'get-session',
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

  return authHandler(req, res);
};

module.exports.config = { api: { bodyParser: false } };
