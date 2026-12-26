const BASE_URL = 'https://noripesa.com/api/v1';
const ALLOWED_ENDPOINTS = new Set(['/ping', '/collect', '/status']);

function getCredentialStatus() {
  const apiKey = process.env.NORIPESA_API_KEY?.trim();
  const configured = Boolean(apiKey && /^nori_live_[A-Za-z0-9_-]+$/.test(apiKey));
  return { configured, mode: configured ? 'live' : 'unknown' };
}

function getApiKey() {
  const status = getCredentialStatus();
  if (!status.configured) throw new Error('NORIPESA_CONFIGURATION_MISSING');
  return process.env.NORIPESA_API_KEY.trim();
}

async function requestNoripesa(path, options = {}) {
  if (!ALLOWED_ENDPOINTS.has(path)) throw new Error('NORIPESA_ENDPOINT_NOT_ALLOWED');
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    Authorization: `Bearer ${getApiKey()}`,
  };
  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method || 'GET',
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    signal: AbortSignal.timeout(8000),
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok || payload?.status === 'error') {
    const error = new Error('NORIPESA_REQUEST_FAILED');
    error.status = response.status;
    error.code = typeof payload?.code === 'string' ? payload.code : null;
    throw error;
  }

  return payload;
}

module.exports = { getCredentialStatus, requestNoripesa };
