const BUNDLE_CATALOG = require('./catalog');

const ENDPOINTS = new Set([
  '/payments/mobile-money',
  '/payments/check-status',
  '/merchant-balance',
]);

function getCredentialStatus() {
  const apiKey = process.env.SPLASHPAY_KEY?.trim();
  const apiSecret = process.env.SPLASHPAY_SECRET?.trim();
  if (!apiKey || !apiSecret) return { configured: false, mode: 'unknown' };

  const testMode = apiKey.startsWith('pk_test_') && apiSecret.startsWith('sk_test_');
  const liveMode = apiKey.startsWith('pk_live_') && apiSecret.startsWith('sk_live_');
  if (!testMode && !liveMode) return { configured: false, mode: 'unknown' };

  return { configured: true, mode: testMode ? 'test' : 'live' };
}

function getCredentials() {
  const credentialStatus = getCredentialStatus();
  if (!credentialStatus.configured) {
    throw new Error('SPLASHPAY_CONFIGURATION_MISSING');
  }

  return {
    apiKey: process.env.SPLASHPAY_KEY.trim(),
    apiSecret: process.env.SPLASHPAY_SECRET.trim(),
    mode: credentialStatus.mode,
    baseUrl: credentialStatus.mode === 'test'
      ? 'https://sandbox-api.splashpay.co.tz/api/v1'
      : 'https://api.splashpay.co.tz/api/v1',
  };
}

async function requestSplashPay(path, options = {}) {
  if (!ENDPOINTS.has(path)) throw new Error('SPLASHPAY_ENDPOINT_NOT_ALLOWED');
  const { apiKey, apiSecret, baseUrl } = getCredentials();
  const method = options.method || 'GET';
  const headers = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-API-KEY': apiKey,
    'X-API-SECRET': apiSecret,
  };

  if (options.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;

  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
    signal: AbortSignal.timeout(8000),
  });
  const payload = await response.json().catch(() => null);

  if (!response.ok || payload?.status === 'error') {
    const error = new Error('SPLASHPAY_REQUEST_FAILED');
    error.status = response.status;
    error.code = typeof payload?.code === 'string' ? payload.code : null;
    throw error;
  }

  return payload;
}

function packageAmount(packageId) {
  if (typeof packageId !== 'string') return null;

  for (const network of Object.values(BUNDLE_CATALOG)) {
    for (const group of network.groups) {
      const bundle = group.packages.find((item) => item.id === packageId);
      if (bundle) return bundle.price;
    }
  }

  return null;
}

function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  let digits = value.replace(/\D/g, '');

  if (digits.startsWith('255')) digits = digits.slice(3);
  else if (digits.startsWith('0')) digits = digits.slice(1);

  return /^[67]\d{8}$/.test(digits) ? `255${digits}` : null;
}

function normalizeCustomerName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

function normalizeCustomerEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

function normalizeProviderStatus(value) {
  const status = typeof value === 'string' ? value.toLowerCase() : '';
  return ['pending', 'processing', 'success', 'failed', 'cancelled', 'expired'].includes(status)
    ? status
    : 'pending';
}

function publicPaymentStatus(status) {
  if (status === 'success') return 'completed';
  if (['failed', 'cancelled', 'expired'].includes(status)) return 'failed';
  return 'processing';
}

module.exports = {
  getCredentialStatus,
  getCredentials,
  normalizeCustomerEmail,
  normalizeCustomerName,
  normalizePhone,
  normalizeProviderStatus,
  packageAmount,
  publicPaymentStatus,
  requestSplashPay,
};
