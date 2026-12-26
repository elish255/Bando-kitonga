const { getAuth } = require('./auth');
const { headersFromRequest } = require('./http');

async function getAdminSession(req) {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!adminEmail) return null;

  const auth = await getAuth();
  const session = await auth.api.getSession({ headers: headersFromRequest(req) });
  if (session?.user?.email?.trim().toLowerCase() !== adminEmail) return null;
  return session;
}

module.exports = { getAdminSession };
