(() => {
  'use strict';

  const $ = (selector) => document.querySelector(selector);
  const authView = $('#auth-view');
  const dashboard = $('#dashboard');
  const pageMessage = $('#page-message');
  const loginForm = $('#login-form');
  const setupForm = $('#setup-form');
  const loginMessage = $('#login-message');
  const setupMessage = $('#setup-message');
  const providerMessage = $('#provider-message');
  let providerEnabled = false;
  let credentialsConfigured = false;
  let activeProvider = 'splashpay';

  function showMessage(element, text, kind = 'info') {
    element.textContent = text;
    element.dataset.kind = kind;
    element.hidden = false;
  }

  function clearMessage(element) {
    element.textContent = '';
    element.hidden = true;
    delete element.dataset.kind;
  }

  function showLogin(message = '') {
    authView.hidden = false;
    dashboard.hidden = true;
    $('#logout-button').hidden = true;
    $('#refresh-button').hidden = true;
    if (message) showMessage(pageMessage, message, 'error');
    else clearMessage(pageMessage);
  }

  function showDashboard() {
    authView.hidden = true;
    dashboard.hidden = false;
    $('#logout-button').hidden = false;
    $('#refresh-button').hidden = false;
    clearMessage(pageMessage);
  }

  async function requestJson(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...options,
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    });
    const body = await response.json().catch(() => ({}));
    return { response, body };
  }

  async function loadSettings() {
    const { response, body } = await requestJson('/api/admin/settings');
    if (response.status === 401) {
      showLogin();
      return false;
    }
    if (!response.ok || !body.ok) {
      showMessage(pageMessage, body.error || 'Imeshindikana kusoma mipangilio.', 'error');
      return false;
    }

    providerEnabled = body.settings.enabled;
    credentialsConfigured = body.settings.credentialsConfigured;
    activeProvider = body.settings.provider === 'noripesa' ? 'noripesa' : 'splashpay';
    const providerName = activeProvider === 'noripesa' ? 'Noripesa' : 'SplashPay';
    $('#provider-select').value = activeProvider;
    $('#provider-title').textContent = providerName;
    $('#provider-name').textContent = activeProvider === 'noripesa' ? 'Noripesa Collections' : 'SplashPay Collections';
    $('#provider-description').textContent = activeProvider === 'noripesa'
      ? 'USSD push ya malipo kwenye M-Pesa, Airtel Money, Mixx by Yas na HaloPesa.'
      : 'Malipo ya M-Pesa, Airtel Money, Mixx by Yas na HaloPesa.';
    $('#provider-enabled').textContent = providerEnabled ? 'Imewashwa' : 'Imesitishwa';
    $('#provider-mode').textContent = body.settings.mode === 'test'
      ? 'Sandbox / Test'
      : body.settings.mode === 'live'
        ? 'Production / Live'
        : 'Haijathibitishwa';
    $('#credentials-state').textContent = credentialsConfigured ? 'Imewekwa' : 'Haijapatikana';
    $('#enabled-pill').textContent = providerEnabled ? 'INAENDELEA' : 'IMESITISHWA';
    $('#enabled-pill').dataset.state = providerEnabled ? 'active' : 'inactive';
    $('#provider-status').dataset.state = providerEnabled && credentialsConfigured ? 'active' : 'inactive';
    $('#provider-status-text').textContent = !credentialsConfigured
      ? `Funguo za ${providerName} hazijathibitishwa; malipo hayawezi kuanzishwa.`
      : providerEnabled
        ? `${providerName} imewashwa kwa malipo mapya.`
        : 'Malipo mapya yamesitishwa na admin.';
    $('#toggle-button').textContent = providerEnabled ? 'Sitisha malipo' : `Washa ${providerName}`;
    $('#toggle-button').disabled = !providerEnabled && !credentialsConfigured;
    $('#test-button').disabled = !credentialsConfigured;
    $('#save-provider-button').disabled = activeProvider === $('#provider-select').value;
    if (!credentialsConfigured) {
      showMessage(providerMessage, activeProvider === 'noripesa'
        ? 'Weka NORIPESA_API_KEY kwenye mazingira ya seva ili kuwezesha malipo.'
        : 'Weka SPLASHPAY_KEY na SPLASHPAY_SECRET kwenye mazingira ya seva ili kuwezesha malipo.', 'error');
    } else {
      clearMessage(providerMessage);
    }
    return true;
  }

  function formatAmount(amount) {
    return new Intl.NumberFormat('sw-TZ', {
      style: 'currency',
      currency: 'TZS',
      maximumFractionDigits: 0,
    }).format(amount);
  }

  function formatDate(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '—';
    return new Intl.DateTimeFormat('sw-TZ', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  function statusLabel(status) {
    const labels = {
      initiating: 'Inatuma',
      pending: 'Inasubiri',
      processing: 'Inachakatwa',
      success: 'Imekamilika',
      failed: 'Imeshindikana',
      cancelled: 'Imeghairiwa',
      expired: 'Muda umeisha',
    };
    return labels[status] || 'Haijulikani';
  }

  async function loadTransactions() {
    const bodyElement = $('#transactions-body');
    const { response, body } = await requestJson('/api/admin/transactions');
    if (response.status === 401) {
      showLogin();
      return;
    }
    if (!response.ok || !body.ok) {
      bodyElement.replaceChildren();
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 5;
      cell.className = 'table-empty';
      cell.textContent = body.error || 'Historia ya malipo haipatikani.';
      row.appendChild(cell);
      bodyElement.appendChild(row);
      return;
    }

    bodyElement.replaceChildren();
    if (!body.items.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 5;
      cell.className = 'table-empty';
      cell.textContent = 'Bado hakuna malipo yaliyoanzishwa.';
      row.appendChild(cell);
      bodyElement.appendChild(row);
      return;
    }

    body.items.forEach((item) => {
      const row = document.createElement('tr');
      const values = [
        item.reference,
        item.bundleId,
        formatAmount(item.amount),
        statusLabel(item.status),
        formatDate(item.createdAt),
      ];
      values.forEach((value, index) => {
        const cell = document.createElement('td');
        if (index === 3) {
          const status = document.createElement('span');
          const dot = document.createElement('i');
          status.className = 'status-tag';
          status.dataset.status = item.status;
          status.append(dot, document.createTextNode(value));
          cell.appendChild(status);
        } else {
          cell.textContent = value;
        }
        row.appendChild(cell);
      });
      bodyElement.appendChild(row);
    });
  }

  async function loadDashboard() {
    const ok = await loadSettings();
    if (!ok) {
      if (authView.hidden) {
        authView.hidden = false;
        dashboard.hidden = true;
      }
      return;
    }
    showDashboard();
    await loadTransactions();
  }

  loginForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!loginForm.reportValidity()) return;
    clearMessage(loginMessage);
    const email = $('#login-email').value.trim();
    const password = $('#login-password').value;

    try {
      const { response } = await requestJson('/api/auth/sign-in/email', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      if (!response.ok) {
        showMessage(loginMessage, 'Barua pepe au nenosiri si sahihi.', 'error');
        return;
      }
      await loadDashboard();
    } catch {
      showMessage(loginMessage, 'Imeshindikana kuingia. Angalia muunganisho kisha ujaribu tena.', 'error');
    }
  });

  setupForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!setupForm.reportValidity()) return;
    clearMessage(setupMessage);
    const email = $('#setup-email').value.trim();
    const password = $('#setup-password').value;
    const token = $('#setup-token').value;

    try {
      const { response, body } = await requestJson('/api/admin/bootstrap', {
        method: 'POST',
        body: JSON.stringify({ email, password, token }),
      });
      if (!response.ok || !body.ok) {
        showMessage(setupMessage, body.error || 'Imeshindikana kusanidi akaunti.', 'error');
        return;
      }
      setupForm.reset();
      showMessage(setupMessage, 'Akaunti imeundwa. Sasa ingia kwa kutumia barua pepe na nenosiri lako.', 'info');
      $('#login-email').value = email;
      $('#login-password').focus();
    } catch {
      showMessage(setupMessage, 'Imeshindikana kuwasiliana na seva. Jaribu tena baadaye.', 'error');
    }
  });

  $('#provider-select').addEventListener('change', () => {
    $('#save-provider-button').disabled = activeProvider === $('#provider-select').value;
  });

  $('#save-provider-button').addEventListener('click', async () => {
    const nextProvider = $('#provider-select').value;
    if (!['splashpay', 'noripesa'].includes(nextProvider) || nextProvider === activeProvider) return;
    const nextName = nextProvider === 'noripesa' ? 'Noripesa' : 'SplashPay';
    if (!window.confirm(`Malipo mapya yatatumwa kupitia ${nextName}. Una uhakika wa kubadilisha provider?`)) {
      $('#provider-select').value = activeProvider;
      $('#save-provider-button').disabled = true;
      return;
    }

    clearMessage(providerMessage);
    $('#save-provider-button').disabled = true;
    try {
      const { response, body } = await requestJson('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ provider: nextProvider }),
      });
      if (!response.ok || !body.ok) {
        showMessage(providerMessage, body.error || 'Imeshindikana kubadilisha provider.', 'error');
        $('#provider-select').value = activeProvider;
        return;
      }
      showMessage(providerMessage, `Provider ya malipo mapya sasa ni ${nextName}.`, 'info');
      await loadDashboard();
    } catch {
      $('#provider-select').value = activeProvider;
      showMessage(providerMessage, 'Imeshindikana kuhifadhi provider. Jaribu tena.', 'error');
    } finally {
      $('#save-provider-button').disabled = activeProvider === $('#provider-select').value;
    }
  });

  $('#toggle-button').addEventListener('click', async () => {
    const nextEnabled = !providerEnabled;
    if (!nextEnabled && !window.confirm(`Kusitisha ${activeProvider === 'noripesa' ? 'Noripesa' : 'SplashPay'} kutazuia maombi mapya ya malipo. Una uhakika?`)) return;
    clearMessage(providerMessage);
    $('#toggle-button').disabled = true;
    try {
      const { response, body } = await requestJson('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      if (!response.ok || !body.ok) {
        showMessage(providerMessage, body.error || 'Imeshindikana kuhifadhi hali ya provider.', 'error');
        return;
      }
      await loadDashboard();
    } catch {
      showMessage(providerMessage, 'Imeshindikana kuhifadhi mipangilio. Jaribu tena.', 'error');
    } finally {
      $('#toggle-button').disabled = false;
    }
  });

  $('#test-button').addEventListener('click', async () => {
    clearMessage(providerMessage);
    $('#test-button').disabled = true;
    try {
      const { response, body } = await requestJson('/api/admin/test-connection', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      showMessage(providerMessage, body.message || body.error || 'Muunganisho haujathibitishwa.', response.ok ? 'info' : 'error');
    } catch {
      showMessage(providerMessage, 'SplashPay haipatikani kwa sasa. Jaribu tena baadaye.', 'error');
    } finally {
      $('#test-button').disabled = !credentialsConfigured;
    }
  });

  $('#refresh-button').addEventListener('click', () => {
    loadDashboard().catch(() => showMessage(pageMessage, 'Imeshindikana kusasisha hali. Jaribu tena.', 'error'));
  });
  $('#logout-button').addEventListener('click', async () => {
    try {
      await requestJson('/api/auth/sign-out', { method: 'POST', body: JSON.stringify({}) });
    } finally {
      loginForm.reset();
      showLogin('Umetoka kwenye akaunti ya admin.');
    }
  });

  loadDashboard().catch(() => showLogin('Imeshindikana kuwasiliana na seva. Jaribu tena baadaye.'));
})();
