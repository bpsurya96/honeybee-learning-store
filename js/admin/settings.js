/* HoneyBee Learning Admin — Settings & Telegram Monitoring (/admin/settings) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var DEFAULT_CHANNELS = {
    orders: { label: 'Orders & Sales', enabled: true },
    activity: { label: 'Website Activity & Visitors', enabled: true },
    crm: { label: 'Customer & CRM Events', enabled: true },
    system: { label: 'System Health & Errors', enabled: true },
    daily_summary: { label: 'Daily Business Summary', enabled: true }
  };

  var EVENT_LABELS = [
    ['order_created', 'New order placed'],
    ['order_status_changed', 'Order status update'],
    ['payment_status_changed', 'Payment status change'],
    ['order_cancelled', 'Order cancelled'],
    ['high_value_order', 'High-value order'],
    ['order_failed', 'Failed order creation'],
    ['email_failed', 'Failed email delivery'],
    ['login', 'Customer login'],
    ['logout', 'Customer logout'],
    ['checkout_started', 'Checkout initiated'],
    ['activity_digest', 'Daily activity digest (9 PM IST)'],
    ['registration', 'New registration'],
    ['first_time_customer', 'First-time customer'],
    ['repeat_customer', 'Repeat customer'],
    ['profile_updated', 'Profile update'],
    ['image_upload_failed', 'Image upload failure'],
    ['low_stock_alert', 'Low-stock inventory alert'],
    ['auth_error', 'Authentication error'],
    ['client_error', 'Frontend JS error'],
    ['daily_summary', 'Daily business summary']
  ];

  var DEFAULT_ROUTING = {
    order_created: 'orders',
    order_status_changed: 'orders',
    payment_status_changed: 'orders',
    order_cancelled: 'orders',
    high_value_order: 'orders',
    order_failed: 'orders',
    email_failed: 'system',
    login: 'disabled',
    logout: 'disabled',
    checkout_started: 'disabled',
    activity_digest: 'activity',
    registration: 'crm',
    first_time_customer: 'crm',
    repeat_customer: 'crm',
    profile_updated: 'crm',
    image_upload_failed: 'system',
    low_stock_alert: 'orders',
    auth_error: 'system',
    client_error: 'system',
    daily_summary: 'daily_summary'
  };

  var state = { settings: {}, settingsLoaded: false, admins: [], tgStatus: null, tgLogs: [], errors: { settings: '', admins: '' } };
  var _inFlight = { load: false, store: false, notif: false, telegram: false, prod: false, adminSave: false, adminRemove: false };

  function userEmail() {
    var st = A.getState ? A.getState() : {};
    return (st.user && st.user.email) || 'admin';
  }

  async function callEdge(fnName, payload) {
    var cfg = global.HBL_CONFIG || {};
    var session = await global.HBLAuth.getSession();
    if (!session || !session.access_token) throw new Error('Session expired. Please sign in again.');
    var res = await fetch(cfg.SUPABASE_URL + '/functions/v1/' + fnName, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: cfg.SUPABASE_ANON_KEY,
        Authorization: 'Bearer ' + session.access_token
      },
      body: JSON.stringify(payload || {})
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    return data;
  }

  function renderTelegramConfig() {
    var nt = state.settings.notification_config || {};
    document.getElementById('tgEnabled').checked = nt.telegram_enabled !== false;
    document.getElementById('tgActivityEnabled').checked = nt.telegram_activity_enabled !== false;
    document.getElementById('tgDailyEnabled').checked = nt.telegram_daily_summary_enabled !== false;
    document.getElementById('tgDailyTime').value = nt.telegram_daily_summary_time || '21:00';
    document.getElementById('tgHighValue').value = nt.telegram_high_value_threshold_inr != null ? nt.telegram_high_value_threshold_inr : 1500;

    var channels = Object.assign({}, DEFAULT_CHANNELS, nt.telegram_channels || {});
    var secMap = (state.tgStatus && state.tgStatus.channel_secrets) || {};
    document.getElementById('tgChannelsWrap').innerHTML =
      '<table class="hba-table"><thead><tr><th>Channel</th><th>Enabled</th><th>Chat ID Secret</th><th>Test</th></tr></thead><tbody>' +
      Object.keys(channels).map(function (key) {
        var ch = channels[key] || { label: key, enabled: true };
        var hasSecret = Boolean(secMap[key]);
        var secretBadge = state.tgStatus
          ? (hasSecret ? '<span class="hba-badge green">Configured</span>' : '<span class="hba-badge amber">Not set</span>')
          : '<span class="hba-badge">Unknown</span>';
        return '<tr>' +
          '<td><div class="hba-cell-main">' + A.esc(ch.label || key) + '</div><div class="hba-cell-sub"><code>' + A.esc(key) + '</code></div></td>' +
          '<td><label class="hba-check"><input type="checkbox" data-tg-ch-on="' + A.esc(key) + '" ' + (ch.enabled !== false ? 'checked' : '') + ' /> Active</label></td>' +
          '<td>' + secretBadge + '</td>' +
          '<td><button type="button" class="hba-btn hba-btn-sm" data-tg-test="' + A.esc(key) + '">Send Test</button></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';

    document.getElementById('tgChannelsWrap').querySelectorAll('[data-tg-test]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var ch = btn.getAttribute('data-tg-test');
        btn.disabled = true;
        try {
          await callEdge('telegram-notify', { action: 'test', channel: ch });
          A.toast('Test message sent to ' + ch + '!', 'ok');
          loadTelegramLogs();
        } catch (err) {
          A.toast('Test failed: ' + err.message, 'err');
        } finally {
          btn.disabled = false;
        }
      });
    });

    var routing = Object.assign({}, DEFAULT_ROUTING, nt.telegram_event_routing || {});
    var chKeys = Object.keys(channels);
    document.getElementById('tgRoutingWrap').innerHTML = EVENT_LABELS.map(function (pair) {
      var ev = pair[0];
      var lbl = pair[1];
      var sel = routing[ev] || DEFAULT_ROUTING[ev] || 'disabled';
      var opts = chKeys.map(function (k) {
        return '<option value="' + A.esc(k) + '"' + (sel === k ? ' selected' : '') + '>' + A.esc(channels[k].label || k) + '</option>';
      }).join('') + '<option value="disabled"' + (sel === 'disabled' ? ' selected' : '') + '>Disabled</option>';
      return '<div class="hba-field"><label>' + A.esc(lbl) + '</label><select class="hba-select" data-tg-route="' + A.esc(ev) + '">' + opts + '</select></div>';
    }).join('');
  }

  async function loadTelegramStatus() {
    var box = document.getElementById('tgSecretStatus');
    try {
      var st = await callEdge('telegram-notify', { action: 'status' });
      state.tgStatus = st;
      var chStatus = st.channel_secrets || {};
      var configuredCount = Object.keys(chStatus).filter(function (k) { return chStatus[k]; }).length;
      box.innerHTML =
        '<div class="hba-kpi ' + (st.has_bot_token ? 'is-good' : 'is-warn') + '">' +
          '<div class="hba-kpi-label">Bot Token Secret</div>' +
          '<div class="hba-kpi-val" style="font-size:1.1rem;">' + (st.has_bot_token ? 'Configured' : 'Missing') + '</div>' +
          '<div class="hba-kpi-sub"><code>TELEGRAM_BOT_TOKEN</code></div>' +
        '</div>' +
        '<div class="hba-kpi ' + (configuredCount >= 5 ? 'is-good' : 'is-warn') + '">' +
          '<div class="hba-kpi-label">Channel Chat IDs</div>' +
          '<div class="hba-kpi-val" style="font-size:1.1rem;">' + configuredCount + ' / ' + Object.keys(chStatus).length + '</div>' +
          '<div class="hba-kpi-sub">Configured in Edge Secrets</div>' +
        '</div>' +
        '<div class="hba-kpi ' + (st.cron_secret_configured ? 'is-good' : '') + '">' +
          '<div class="hba-kpi-label">Scheduler Auth</div>' +
          '<div class="hba-kpi-val" style="font-size:1.1rem;">' + (st.cron_secret_configured ? 'Ready' : 'Not set') + '</div>' +
          '<div class="hba-kpi-sub"><code>CRON_SECRET</code></div>' +
        '</div>' +
        '<div class="hba-kpi">' +
          '<div class="hba-kpi-label">Daily Summary</div>' +
          '<div class="hba-kpi-val" style="font-size:1.1rem;">' + A.esc(st.daily_summary_time || '21:00') + ' IST</div>' +
          '<div class="hba-kpi-sub">' + A.esc(st.timezone || 'Asia/Kolkata') + '</div>' +
        '</div>';
    } catch (err) {
      state.tgStatus = null;
      box.innerHTML = '<div class="hba-alert warn" style="grid-column:1/-1;">Deploy the <code>telegram-notify</code> Edge Function and apply the latest migration to inspect live secret status. (' + A.esc(err.message) + ')</div>';
    }
    renderTelegramConfig();
  }

  async function loadTelegramLogs() {
    var wrap = document.getElementById('tgLogsTable');
    var res = await A.client()
      .from('telegram_notifications')
      .select('id, channel, event_type, status, attempts, error_message, sent_at, created_at')
      .order('created_at', { ascending: false })
      .limit(25);

    if (res.error) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:14px;">Delivery log table not available yet. Run migration <code>20261224000001_telegram_monitoring_and_activity.sql</code>.</div>';
      return;
    }

    state.tgLogs = res.data || [];
    if (!state.tgLogs.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No Telegram notifications logged yet</strong>Use "Send Test" above or place a test order to verify delivery.</div>';
      return;
    }

    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Time</th><th>Channel</th><th>Event</th><th>Status</th><th>Attempts</th><th>Details</th><th>Action</th></tr></thead><tbody>' +
      state.tgLogs.map(function (l) {
        var canRetry = l.status === 'failed' || l.status === 'pending';
        return '<tr>' +
          '<td class="hba-cell-sub">' + A.fmtDateTime(l.sent_at || l.created_at) + '</td>' +
          '<td><code>' + A.esc(l.channel) + '</code></td>' +
          '<td>' + A.esc(l.event_type) + '</td>' +
          '<td>' + A.statusBadge(l.status) + '</td>' +
          '<td>' + A.fmtNum(l.attempts || 0) + '</td>' +
          '<td class="hba-cell-sub" style="' + (l.error_message ? 'color:var(--danger);' : '') + '">' + A.esc(l.error_message || '—') + '</td>' +
          '<td>' + (canRetry ? '<button type="button" class="hba-btn hba-btn-sm" data-tg-retry="' + A.esc(l.id) + '">Retry</button>' : '—') + '</td>' +
        '</tr>';
      }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-tg-retry]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        btn.disabled = true;
        try {
          await callEdge('telegram-notify', { action: 'retry', id: btn.getAttribute('data-tg-retry') });
          A.toast('Retry completed', 'ok');
          loadTelegramLogs();
          A.refreshNotifications();
        } catch (err) {
          A.toast('Retry failed: ' + err.message, 'err');
        } finally {
          btn.disabled = false;
        }
      });
    });
  }

  async function loadAll() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    try {
      var c = A.client();
      var [sRes, aRes] = await Promise.all([
        c.from('store_settings').select('*'),
        c.from('admin_allowlist').select('email, role, display_name, is_active, created_at').order('role', { ascending: false }).order('email', { ascending: true })
      ]);
      // QA-Audit V2 BUG-015: Never allow saving over unloaded settings (would wipe notification_config / Telegram routing)
      state.errors.settings = sRes.error ? (sRes.error.message || 'Unknown error') : '';
      state.errors.admins = aRes.error ? (aRes.error.message || 'Unknown error') : '';
      state.settingsLoaded = !sRes.error && Array.isArray(sRes.data);
      document.querySelectorAll('#setStoreForm button[type="submit"], #setNotifForm button[type="submit"], #setTelegramForm button[type="submit"], #setProdForm button[type="submit"], #setAnalyticsForm button[type="submit"]').forEach(function (btn) {
        btn.disabled = !state.settingsLoaded;
      });
      state.admins = (!aRes.error && Array.isArray(aRes.data)) ? aRes.data : [];
      renderAdmins();
      if (sRes.error) {
        A.toast('Failed to load store settings: ' + (sRes.error.message || 'unknown error') + ' — saving disabled to protect existing config.', 'err');
        return;
      }
      if (aRes.error) {
        A.toast('Failed to load admin allowlist: ' + (aRes.error.message || 'unknown error'), 'err');
      }
      state.settings = {};
      (sRes.data || []).forEach(function (row) { state.settings[row.key] = row.value_json || {}; });

      var sp = state.settings.store_profile || {};
      document.getElementById('stName').value = sp.name || '';
      document.getElementById('stTagline').value = sp.tagline || '';
      document.getElementById('stCity').value = sp.city || '';
      document.getElementById('stState').value = sp.state || '';
      document.getElementById('stPin').value = sp.pincode || '';
      document.getElementById('stPhone').value = sp.support_phone || '';
      document.getElementById('stEmail').value = sp.support_email || '';
      document.getElementById('stInsta').value = sp.instagram_url || '';

      var nt = state.settings.notification_config || {};
      document.getElementById('ntAdminEmail').value = nt.admin_order_email || '';
      document.getElementById('ntEmailOn').checked = nt.email_enabled !== false;

      var bp = state.settings.loyalty_rules || {};
      document.getElementById('bpRate').value = bp.points_per_100_inr != null ? bp.points_per_100_inr : 10;
      document.getElementById('bpChan').value = bp.redemption_channel || 'Cart Checkout';

      var pc = state.settings.product_config || {};
      document.getElementById('pcMinGift').value = pc.min_return_gift_qty != null ? pc.min_return_gift_qty : 10;
      document.getElementById('pcLowStock').value = pc.low_stock_default_threshold != null ? pc.low_stock_default_threshold : 5;

      var an = state.settings.analytics_config || {};
      document.getElementById('anGa4').value = an.ga4_measurement_id || '';
      document.getElementById('anPixel').value = an.meta_pixel_id || '';
      document.getElementById('anEnabled').checked = an.first_party_tracking_enabled !== false;

      renderTelegramConfig();
      loadTelegramStatus();
      loadTelegramLogs();
    } finally {
      _inFlight.load = false;
    }
  }

  async function saveSetting(key, category, value, isPublic) {
    var res = await A.client().from('store_settings').upsert({
      key: key, category: category, value_json: value, is_public: isPublic, updated_by: userEmail()
    });
    if (res.error) throw res.error;
    state.settings[key] = value;
  }

  function renderAdmins() {
    var isOwner = Boolean(A.getState && A.getState().isOwner);
    var addBtn = document.getElementById('admAddBtn');
    if (addBtn) addBtn.style.display = isOwner ? 'inline-flex' : 'none';
    var wrap = document.getElementById('setAdminsTable');
    if (state.errors.admins) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:14px;">Failed to load admin allowlist. (' + A.esc(state.errors.admins) + ') <button type="button" id="admRetryBtn" class="hba-btn hba-btn-sm" style="margin-left:8px;">Retry</button></div>';
      var rBtn = document.getElementById('admRetryBtn');
      if (rBtn) rBtn.onclick = loadAll;
      return;
    }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Email</th><th>Role</th><th>Status</th>' + (isOwner ? '<th>Action</th>' : '') + '</tr></thead><tbody>' +
      state.admins.map(function (ad) {
        return '<tr><td><div class="hba-cell-main">' + A.esc(ad.display_name || ad.email) + '</div><div class="hba-cell-sub">' + A.esc(ad.email) + '</div></td>' +
          '<td><span class="hba-badge ' + (ad.role === 'owner' ? 'amber' : 'blue') + '">' + A.esc(ad.role) + '</span></td>' +
          '<td>' + (ad.is_active !== false ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Disabled</span>') + '</td>' +
          (isOwner ? '<td><button type="button" class="hba-btn hba-btn-sm" data-adm-edit="' + A.esc(ad.email) + '">Edit</button></td>' : '') + '</tr>';
      }).join('') + '</tbody></table>';
    if (isOwner) {
      wrap.querySelectorAll('[data-adm-edit]').forEach(function (b) {
        b.addEventListener('click', function () {
          openAdminDrawer(state.admins.find(function (x) { return x.email === b.getAttribute('data-adm-edit'); }));
        });
      });
    }
  }

  function openAdminDrawer(admin) {
    if (!A.getState().isOwner) { A.toast('Only store owners can manage admin accounts.', 'err'); return; }
    var isEdit = Boolean(admin);
    var ad = admin || { email: '', display_name: '', role: 'admin', is_active: true };
    var currentEmail = userEmail().toLowerCase();
    A.openDrawer({
      title: isEdit ? 'Edit Admin Account' : 'Add Admin Account',
      subtitle: 'Only store owners can modify access permissions.',
      bodyHtml: '<form id="admPermForm" class="hba-form-grid">' +
        '<div class="hba-field hba-form-full"><label>Google Account Email *</label><input type="email" id="apEmail" class="hba-input" value="' + A.esc(ad.email) + '" ' + (isEdit ? 'readonly' : 'required') + ' /></div>' +
        '<div class="hba-field hba-form-full"><label>Display Name</label><input id="apName" class="hba-input" value="' + A.esc(ad.display_name || '') + '" /></div>' +
        '<div class="hba-field"><label>Role</label><select id="apRole" class="hba-select"><option value="admin"' + (ad.role === 'admin' ? ' selected' : '') + '>Admin</option><option value="owner"' + (ad.role === 'owner' ? ' selected' : '') + '>Owner</option></select></div>' +
        '<div class="hba-field"><label>Access</label><label class="hba-check" style="margin-top:8px;"><input type="checkbox" id="apActive" ' + (ad.is_active !== false ? 'checked' : '') + ' /> Active</label></div>' +
        '<div class="hba-form-full" style="display:flex;gap:8px;"><button type="submit" class="hba-btn hba-btn-honey">Save Permissions</button>' +
        (isEdit && ad.email.toLowerCase() !== currentEmail ? '<button type="button" id="apRemove" class="hba-btn hba-btn-danger">Remove</button>' : '') + '</div></form>'
    });
    document.getElementById('admPermForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (_inFlight.adminSave) return;
      var email = document.getElementById('apEmail').value.trim().toLowerCase();
      if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        A.toast('Enter a valid Google account email.', 'err'); return;
      }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.adminSave = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = await A.client().rpc('admin_manage_allowlist', {
          p_action: 'upsert', p_email: email,
          p_role: document.getElementById('apRole').value, p_display_name: document.getElementById('apName').value.trim() || null,
          p_is_active: document.getElementById('apActive').checked
        });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer(); A.toast('Admin permissions updated', 'ok'); loadAll();
      } finally {
        _inFlight.adminSave = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Permissions'; }
      }
    });
    var rm = document.getElementById('apRemove');
    if (rm) rm.addEventListener('click', async function () {
      if (_inFlight.adminRemove) return;
      var ok = await A.confirm({ title: 'Remove admin?', message: 'Revoke access for ' + ad.email + '?', confirmText: 'Remove' });
      if (!ok) return;
      _inFlight.adminRemove = true;
      rm.disabled = true;
      try {
        var res = await A.client().rpc('admin_manage_allowlist', { p_action: 'remove', p_email: ad.email });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer(); A.toast('Admin removed', 'ok'); loadAll();
      } finally {
        _inFlight.adminRemove = false;
        if (rm.isConnected) rm.disabled = false;
      }
    });
  }

  A.onReady(function () {
    document.getElementById('setStoreForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!state.settingsLoaded) { A.toast('Settings not loaded — refresh before saving.', 'err'); return; }
      if (_inFlight.store) return;
      var sEmail = document.getElementById('stEmail').value.trim();
      var sInsta = document.getElementById('stInsta').value.trim();
      if (sEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(sEmail)) { A.toast('Enter a valid support email.', 'err'); return; }
      if (sInsta && !/^https?:\/\//i.test(sInsta)) { A.toast('Instagram URL must start with https:// or http://', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.store = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        await saveSetting('store_profile', 'store', {
          name: document.getElementById('stName').value.trim(), tagline: document.getElementById('stTagline').value.trim(),
          city: document.getElementById('stCity').value.trim(), state: document.getElementById('stState').value.trim(),
          pincode: document.getElementById('stPin').value.trim(), support_phone: document.getElementById('stPhone').value.trim(),
          support_email: sEmail, instagram_url: sInsta
        }, true);
        A.toast('Store info saved', 'ok');
      } catch (err) { A.toast(err.message, 'err'); }
      finally {
        _inFlight.store = false;
        if (btn) { btn.disabled = !state.settingsLoaded; btn.textContent = 'Save Store Info'; }
      }
    });

    document.getElementById('setNotifForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!state.settingsLoaded) { A.toast('Settings not loaded — refresh before saving.', 'err'); return; }
      if (_inFlight.notif) return;
      var ntEmail = document.getElementById('ntAdminEmail').value.trim();
      var bpRate = Number(document.getElementById('bpRate').value || 10);
      if (ntEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(ntEmail)) { A.toast('Enter a valid admin order email.', 'err'); return; }
      if (!Number.isInteger(bpRate) || bpRate < 1) { A.toast('Bee Points rate must be a positive whole number.', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.notif = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var existing = Object.assign({}, state.settings.notification_config || {});
        existing.admin_order_email = ntEmail;
        existing.email_enabled = document.getElementById('ntEmailOn').checked;
        var existingLoyalty = Object.assign({}, state.settings.loyalty_rules || {});
        existingLoyalty.points_per_100_inr = bpRate;
        if (existingLoyalty.expiry_enabled === undefined) existingLoyalty.expiry_enabled = false;
        existingLoyalty.redemption_channel = document.getElementById('bpChan').value.trim() || 'Cart Checkout';
        await Promise.all([
          saveSetting('notification_config', 'store', existing, false),
          saveSetting('loyalty_rules', 'loyalty', existingLoyalty, true)
        ]);
        A.toast('Email & Loyalty settings saved', 'ok');
      } catch (err) { A.toast(err.message, 'err'); }
      finally {
        _inFlight.notif = false;
        if (btn) { btn.disabled = !state.settingsLoaded; btn.textContent = 'Save Email & Loyalty'; }
      }
    });

    document.getElementById('setTelegramForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!state.settingsLoaded) { A.toast('Settings not loaded — refresh before saving.', 'err'); return; }
      if (_inFlight.telegram) return;
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.telegram = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var existing = Object.assign({}, state.settings.notification_config || {});
        var channels = Object.assign({}, DEFAULT_CHANNELS, existing.telegram_channels || {});
        document.querySelectorAll('[data-tg-ch-on]').forEach(function (inp) {
          var k = inp.getAttribute('data-tg-ch-on');
          if (channels[k]) channels[k] = Object.assign({}, channels[k], { enabled: inp.checked });
        });
        var routing = Object.assign({}, existing.telegram_event_routing || {});
        document.querySelectorAll('[data-tg-route]').forEach(function (sel) {
          routing[sel.getAttribute('data-tg-route')] = sel.value;
        });
        var nextCfg = Object.assign({}, existing, {
          telegram_enabled: document.getElementById('tgEnabled').checked,
          telegram_activity_enabled: document.getElementById('tgActivityEnabled').checked,
          telegram_daily_summary_enabled: document.getElementById('tgDailyEnabled').checked,
          telegram_daily_summary_time: document.getElementById('tgDailyTime').value || '21:00',
          telegram_timezone: 'Asia/Kolkata',
          telegram_high_value_threshold_inr: Math.max(0, parseInt(document.getElementById('tgHighValue').value, 10) || 0),
          telegram_channels: channels,
          telegram_event_routing: routing
        });
        await saveSetting('notification_config', 'store', nextCfg, false);
        A.toast('Telegram settings saved', 'ok');
        loadTelegramStatus();
      } catch (err) { A.toast(err.message, 'err'); }
      finally {
        _inFlight.telegram = false;
        if (btn) { btn.disabled = !state.settingsLoaded; btn.textContent = 'Save Telegram Settings'; }
      }
    });

    document.getElementById('setProdForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (!state.settingsLoaded) { A.toast('Settings not loaded — refresh before saving.', 'err'); return; }
      if (_inFlight.prod) return;
      var minGift = Number(document.getElementById('pcMinGift').value);
      var lowStock = Number(document.getElementById('pcLowStock').value);
      if (!Number.isInteger(minGift) || minGift < 1) { A.toast('Min return gift qty must be a positive whole number.', 'err'); return; }
      if (!Number.isInteger(lowStock) || lowStock < 0) { A.toast('Default low-stock threshold must be 0 or a positive whole number.', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.prod = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        await Promise.all([
          saveSetting('product_config', 'products', {
            min_return_gift_qty: minGift,
            low_stock_default_threshold: lowStock
          }, false),
          saveSetting('analytics_config', 'analytics', {
            ga4_measurement_id: document.getElementById('anGa4').value.trim(),
            meta_pixel_id: document.getElementById('anPixel').value.trim(),
            first_party_tracking_enabled: document.getElementById('anEnabled').checked
          }, false)
        ]);
        A.toast('Product & Analytics settings saved', 'ok');
      } catch (err) { A.toast(err.message, 'err'); }
      finally {
        _inFlight.prod = false;
        if (btn) { btn.disabled = !state.settingsLoaded; btn.textContent = 'Save Product & Analytics'; }
      }
    });

    document.getElementById('tgRefreshStatusBtn').addEventListener('click', loadTelegramStatus);
    document.getElementById('tgReloadLogsBtn').addEventListener('click', loadTelegramLogs);
    document.getElementById('tgClosePreview').addEventListener('click', function () {
      document.getElementById('tgSummaryPreviewBox').style.display = 'none';
    });
    document.getElementById('tgPreviewSummaryBtn').addEventListener('click', async function () {
      try {
        var res = await callEdge('daily-summary', { preview: true });
        document.getElementById('tgSummaryPreviewText').textContent = String(res.message_text || '').replace(/<[^>]+>/g, '');
        document.getElementById('tgSummaryPreviewBox').style.display = 'block';
      } catch (err) { A.toast('Preview failed: ' + err.message, 'err'); }
    });
    document.getElementById('tgSendSummaryBtn').addEventListener('click', async function () {
      var ok = await A.confirm({ title: 'Send daily report?', message: 'Send today\'s Asia/Kolkata business summary to the Telegram Daily Summary channel now?', confirmText: 'Send Now', danger: false });
      if (!ok) return;
      try {
        await callEdge('daily-summary', { force: true });
        A.toast('Daily summary sent!', 'ok');
        loadTelegramLogs();
      } catch (err) { A.toast('Send failed: ' + err.message, 'err'); }
    });
    document.getElementById('tgDigestNowBtn').addEventListener('click', async function () {
      try {
        var res = await callEdge('telegram-notify', { action: 'activity_digest', window_minutes: 1440, force: true });
        A.toast(res.status === 'skipped' ? res.reason : 'Activity digest sent!', 'ok');
        loadTelegramLogs();
      } catch (err) { A.toast('Digest failed: ' + err.message, 'err'); }
    });
    document.getElementById('tgRetryAllBtn').addEventListener('click', async function () {
      try {
        var res = await callEdge('telegram-notify', { action: 'retry' });
        A.toast('Retried ' + (res.retried || 0) + ' notification(s).', 'ok');
        loadTelegramLogs();
        A.refreshNotifications();
      } catch (err) { A.toast('Retry failed: ' + err.message, 'err'); }
    });

    document.getElementById('admAddBtn').addEventListener('click', function () { openAdminDrawer(null); });
    loadAll();
  });
})(window);
