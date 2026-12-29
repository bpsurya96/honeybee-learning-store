/* HoneyBee Learning Admin — Orders (/admin/orders)
   Supports dynamic order schema, payment/status updates, internal notes,
   notification_logs status display, and safe retry of failed email/Telegram. */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var PAGE_SIZE = 15;
  var STATUSES = [
    'order_received', 'payment_confirmed', 'production_started',
    'quality_check', 'packed', 'shipped', 'delivered',
    'pending', 'confirmed', 'processing', 'ready', 'completed',
    'cancelled', 'refunded'
  ];
  var PAY_STATUSES = ['unpaid', 'pending', 'paid', 'refunded'];

  var state = {
    orders: [],
    expenses: {},
    selectedIds: {},
    tab: 'all',
    payFilter: 'all',
    productFilter: 'all',
    dateFrom: '',
    dateTo: '',
    search: '',
    page: 1
  };

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['all', 'pending', 'active', 'completed', 'cancelled'].indexOf(h) !== -1 ? h : 'all';
    document.querySelectorAll('[data-ord-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-ord-tab') === state.tab);
    });
    state.page = 1;
    renderTable();
  }

  async function loadOrders() {
    var [res, expRes] = await Promise.all([
      A.client()
        .from('orders')
        .select('*, order_items(*), notification_logs(*)')
        .order('created_at', { ascending: false })
        .limit(500),
      A.client().from('order_expenses').select('*')
    ]);
    if (res.error) {
      document.getElementById('ordTable').innerHTML = '<div class="hba-alert err" style="margin:16px;">Could not load orders: ' + A.esc(res.error.message) + '</div>';
      return;
    }
    state.orders = res.data || [];
    state.expenses = {};
    if (!expRes.error && Array.isArray(expRes.data)) {
      expRes.data.forEach(function (ex) { state.expenses[ex.order_id] = ex; });
    }
    populateProductFilter();
    renderStats();
    renderTable();

    // Support direct deep link ?order=HB-YYYYMMDD-0001
    var orderParam = new URLSearchParams(global.location.search).get('order');
    if (orderParam) {
      var match = state.orders.find(function (o) { return o.order_number === orderParam; });
      if (match) openOrderDrawer(match.id);
    }
  }

  function populateProductFilter() {
    var set = {};
    state.orders.forEach(function (o) {
      (o.order_items || []).forEach(function (it) {
        if (it.product_name_snapshot) set[it.product_name_snapshot] = true;
      });
    });
    var sel = document.getElementById('ordProductFilter');
    var cur = sel.value;
    sel.innerHTML = '<option value="all">All Products</option>' + Object.keys(set).sort().map(function (p) {
      return '<option value="' + A.esc(p) + '"' + (p === cur ? ' selected' : '') + '>' + A.esc(p) + '</option>';
    }).join('');
  }

  function renderStats() {
    var pending = state.orders.filter(function (o) { return ['pending', 'order_received'].indexOf(o.order_status) !== -1; }).length;
    var active = state.orders.filter(function (o) { return ['confirmed', 'processing', 'ready', 'payment_confirmed', 'production_started', 'quality_check', 'packed', 'shipped'].indexOf(o.order_status) !== -1; }).length;
    var completed = state.orders.filter(function (o) { return ['completed', 'delivered'].indexOf(o.order_status) !== -1; }).length;
    var paidRev = state.orders.filter(function (o) { return o.payment_status === 'paid' && ['cancelled', 'refunded'].indexOf(o.order_status) === -1; })
      .reduce(function (s, o) { return s + Number(o.total_amount || 0); }, 0);
    var failedNotifs = state.orders.reduce(function (s, o) {
      return s + (o.notification_logs || []).filter(function (n) { return n.delivery_status === 'failed'; }).length;
    }, 0);

    document.getElementById('ordStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">All Orders</div><div class="hba-kpi-val">' + A.fmtNum(state.orders.length) + '</div></div>' +
      '<div class="hba-kpi ' + (pending > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">Pending</div><div class="hba-kpi-val">' + A.fmtNum(pending) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Confirmed / Active</div><div class="hba-kpi-val">' + A.fmtNum(active) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Completed</div><div class="hba-kpi-val">' + A.fmtNum(completed) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Paid Revenue</div><div class="hba-kpi-val">' + A.fmtINR(paidRev) + '</div></div>' +
      '<div class="hba-kpi ' + (failedNotifs > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">Failed Alerts</div><div class="hba-kpi-val">' + A.fmtNum(failedNotifs) + '</div></div>';
  }

  function filteredOrders() {
    var q = state.search.toLowerCase().trim();
    return state.orders.filter(function (o) {
      if (state.tab === 'pending' && ['pending', 'order_received'].indexOf(o.order_status) === -1) return false;
      if (state.tab === 'active' && ['confirmed', 'processing', 'ready', 'payment_confirmed', 'production_started', 'quality_check', 'packed', 'shipped'].indexOf(o.order_status) === -1) return false;
      if (state.tab === 'completed' && ['completed', 'delivered'].indexOf(o.order_status) === -1) return false;
      if (state.tab === 'cancelled' && ['cancelled', 'refunded'].indexOf(o.order_status) === -1) return false;
      if (state.payFilter !== 'all' && o.payment_status !== state.payFilter) return false;
      if (state.productFilter !== 'all' && !(o.order_items || []).some(function (it) { return it.product_name_snapshot === state.productFilter; })) return false;
      if (state.dateFrom && String(o.created_at).slice(0, 10) < state.dateFrom) return false;
      if (state.dateTo && String(o.created_at).slice(0, 10) > state.dateTo) return false;
      if (q) {
        var itemsTxt = (o.order_items || []).map(function (i) { return (i.product_name_snapshot || '') + ' ' + (i.child_name || ''); }).join(' ');
        var hay = [o.order_number, o.customer_name, o.customer_phone, o.customer_email, itemsTxt].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function notifSummaryHtml(logs) {
    logs = Array.isArray(logs) ? logs : [];
    if (!logs.length) return '<span class="hba-cell-sub">—</span>';
    var sent = logs.filter(function (l) { return l.delivery_status === 'sent'; }).length;
    var failed = logs.filter(function (l) { return l.delivery_status === 'failed'; }).length;
    if (failed > 0) return '<span class="hba-badge red">' + failed + ' failed</span>';
    if (sent === logs.length) return '<span class="hba-badge green">' + sent + '/' + logs.length + ' sent</span>';
    return '<span class="hba-badge amber">' + sent + '/' + logs.length + ' sent</span>';
  }

  function selectedOrderIds() {
    return Object.keys(state.selectedIds).filter(function (k) { return state.selectedIds[k]; });
  }

  function refreshBulkBtn() {
    var btn = document.getElementById('ordBulkApplyBtn');
    var sel = document.getElementById('ordBulkStatus');
    if (!btn) return;
    var count = selectedOrderIds().length;
    btn.textContent = 'Apply (' + count + ')';
    btn.disabled = count === 0 || !sel || !sel.value;
  }

  function renderTable() {
    var rows = filteredOrders();
    var wrap = document.getElementById('ordTable');
    var pager = document.getElementById('ordPager');

    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No orders match these filters</strong>New website form orders appear here immediately.</div>';
      pager.style.display = 'none';
      refreshBulkBtn();
      return;
    }

    var slice = rows.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    var allChecked = slice.length > 0 && slice.every(function (o) { return state.selectedIds[o.id]; });
    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th style="width:32px;"><input type="checkbox" id="ordSelAll" aria-label="Select all on page" ' + (allChecked ? 'checked' : '') + ' /></th>' +
      '<th>Order #</th><th>Customer</th><th>Product(s)</th><th>Status</th><th>Payment</th><th>Alerts</th><th>Total</th><th>Action</th>' +
    '</tr></thead><tbody>' +
    slice.map(function (o) {
      var first = (o.order_items || [])[0];
      var prodSummary = first ? first.product_name_snapshot : '—';
      if ((o.order_items || []).length > 1) prodSummary += ' +' + (o.order_items.length - 1);
      return '<tr>' +
        '<td><input type="checkbox" data-sel-ord="' + A.esc(o.id) + '" ' + (state.selectedIds[o.id] ? 'checked' : '') + ' aria-label="Select ' + A.esc(o.order_number) + '" /></td>' +
        '<td><div class="hba-cell-main">' + A.esc(o.order_number) + '</div><div class="hba-cell-sub">' + A.fmtDateTime(o.created_at) + '</div></td>' +
        '<td><div>' + A.esc(o.customer_name) + '</div><div class="hba-cell-sub">' + A.esc(o.customer_phone) + '</div></td>' +
        '<td><div>' + A.esc(prodSummary) + '</div><div class="hba-cell-sub">' + A.esc(first ? (first.product_type + (first.child_name ? ' · ' + first.child_name : '')) : '') +
          (o.tracking_number ? ' · <span style="color:#1d4ed8;font-weight:700;">🚚 ' + A.esc(o.tracking_number) + '</span>' : '') +
          (Number(o.bee_points_awarded || 0) > 0 ? ' · <span style="color:#b45309;font-weight:700;">🐝 +' + Number(o.bee_points_awarded) + '</span>' : '') +
        '</div></td>' +
        '<td>' + A.statusBadge(o.order_status) + '</td>' +
        '<td>' + A.statusBadge(o.payment_status) + '</td>' +
        '<td>' + notifSummaryHtml(o.notification_logs) + '</td>' +
        '<td><strong>' + A.fmtINR(o.total_amount) + '</strong>' +
          (state.expenses[o.id]
            ? '<div class="hba-cell-sub" style="color:' + ((Number(o.total_amount || 0) - Number(state.expenses[o.id].total_cost || 0)) >= 0 ? '#15803d' : '#b91c1c') + ';font-weight:700;">P: ' + A.fmtINR(Number(o.total_amount || 0) - Number(state.expenses[o.id].total_cost || 0)) + '</div>'
            : '') +
        '</td>' +
        '<td><div style="display:flex;gap:6px;align-items:center;">' +
          '<button type="button" class="hba-btn hba-btn-sm" data-open-ord="' + A.esc(o.id) + '">Manage</button>' +
          '<button type="button" class="hba-btn hba-btn-sm" data-email-ord="' + A.esc(o.id) + '" title="Send status / tracking / Bee Points email to ' + A.esc(o.customer_email) + '" aria-label="Send status update email to customer">✉️</button>' +
        '</div></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-open-ord]').forEach(function (b) {
      b.addEventListener('click', function () { openOrderDrawer(b.getAttribute('data-open-ord')); });
    });
    wrap.querySelectorAll('[data-email-ord]').forEach(function (b) {
      b.addEventListener('click', function () { sendStatusUpdateEmail(b.getAttribute('data-email-ord'), ''); });
    });
    var selAll = document.getElementById('ordSelAll');
    if (selAll) {
      selAll.addEventListener('change', function () {
        slice.forEach(function (o) { state.selectedIds[o.id] = selAll.checked; });
        renderTable();
      });
    }
    wrap.querySelectorAll('[data-sel-ord]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        state.selectedIds[chk.getAttribute('data-sel-ord')] = chk.checked;
        refreshBulkBtn();
      });
    });
    refreshBulkBtn();

    var totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (rows.length <= PAGE_SIZE) { pager.style.display = 'none'; return; }
    pager.style.display = 'flex';
    pager.innerHTML = '<span>Showing ' + ((state.page - 1) * PAGE_SIZE + 1) + '–' + Math.min(state.page * PAGE_SIZE, rows.length) + ' of ' + rows.length + '</span>' +
      '<div class="hba-pagination-btns"><button type="button" class="hba-btn hba-btn-sm" id="ordPrev" ' + (state.page <= 1 ? 'disabled' : '') + '>Prev</button><button type="button" class="hba-btn hba-btn-sm" id="ordNext" ' + (state.page >= totalPages ? 'disabled' : '') + '>Next</button></div>';
    document.getElementById('ordPrev').onclick = function () { if (state.page > 1) { state.page--; renderTable(); } };
    document.getElementById('ordNext').onclick = function () { if (state.page < totalPages) { state.page++; renderTable(); } };
  }

  async function sendStatusUpdateEmail(orderId, customNote, reopenDrawer) {
    var o = state.orders.find(function (x) { return x.id === orderId; });
    if (!o) return;
    var summary = [
      'To: ' + o.customer_email,
      'Status: ' + o.order_status + ' · Payment: ' + o.payment_status,
      o.tracking_number ? ('Tracking: ' + (o.courier_name ? o.courier_name + ' · ' : '') + o.tracking_number) : 'Tracking: (not added yet)',
      Number(o.bee_points_awarded || 0) > 0 ? ('Bee Points Added: +' + o.bee_points_awarded + ' pts') : 'Bee Points Added: 0'
    ].join('\n');
    var ok = await A.confirm({
      title: 'Send email update for ' + o.order_number + '?',
      message: summary + (customNote ? ('\nNote: ' + customNote) : ''),
      confirmText: 'Send Email ✉️',
      danger: false
    });
    if (!ok) return;

    var cfg = global.HBL_CONFIG || {};
    var session = await global.HBLAuth.getSession();
    if (!session || !session.access_token) { A.toast('Session expired. Please sign in again.', 'err'); return; }
    A.toast('Sending status update email…');
    try {
      var res = await fetch(cfg.SUPABASE_URL + '/functions/v1/order-notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + session.access_token
        },
        body: JSON.stringify({ order_id: orderId, send_status_update: true, custom_note: customNote || '' })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok || !data.ok) throw new Error(data.error || ('HTTP ' + res.status));
      A.toast('Update email sent to ' + o.customer_email + '!', 'ok');
    } catch (err) {
      A.toast('Email failed: ' + err.message, 'err');
    }
    A.refreshNotifications();
    await loadOrders();
    if (reopenDrawer) openOrderDrawer(orderId);
  }

  async function retryNotifications(orderId, types) {
    var cfg = global.HBL_CONFIG || {};
    var session = await global.HBLAuth.getSession();
    if (!session || !session.access_token) { A.toast('Session expired. Please sign in again.', 'err'); return; }
    A.toast('Retrying notifications…');
    try {
      var res = await fetch(cfg.SUPABASE_URL + '/functions/v1/order-notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + session.access_token
        },
        body: JSON.stringify({ order_id: orderId, notification_types: types, retry: true })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      A.toast('Notification retry complete', 'ok');
    } catch (err) {
      A.toast('Retry failed: ' + err.message, 'err');
    }
    A.refreshNotifications();
    await loadOrders();
    openOrderDrawer(orderId);
  }

  function openPrintDoc(o, mode) {
    var isPack = mode === 'packing';
    var items = o.order_items || [];
    var rows = items.map(function (it, idx) {
      var meta = [it.material, it.product_type, it.age_band].filter(Boolean).join(' · ');
      var cust = it.child_name ? ('<div style="font-size:12px;color:#1f6e43;">Personalised for: <strong>' + A.esc(it.child_name) + '</strong></div>') : '';
      return '<tr>' +
        '<td>' + (idx + 1) + '</td>' +
        '<td><strong>' + A.esc(it.product_name_snapshot) + '</strong><div style="font-size:12px;color:#666;">' + A.esc(meta) + '</div>' + cust + '</td>' +
        '<td style="text-align:center;">' + Number(it.quantity || 1) + '</td>' +
        (isPack ? '<td style="text-align:center;">&#9744;</td>' : '<td style="text-align:right;">' + A.fmtINR(it.unit_price) + '</td><td style="text-align:right;"><strong>' + A.fmtINR(it.total_price) + '</strong></td>') +
      '</tr>';
    }).join('');

    var totals = isPack ? '' :
      '<div style="max-width:280px;margin:16px 0 0 auto;font-size:13px;">' +
        '<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Subtotal</span><strong>' + A.fmtINR(o.subtotal_amount || o.total_amount) + '</strong></div>' +
        (Number(o.combo_discount || 0) > 0 ? '<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Combo Offer</span><strong>−' + A.fmtINR(o.combo_discount) + '</strong></div>' : '') +
        (Number(o.coupon_discount || 0) > 0 ? '<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Coupon (' + A.esc(o.coupon_code || '') + ')</span><strong>−' + A.fmtINR(o.coupon_discount) + '</strong></div>' : '') +
        (Number(o.points_discount || 0) > 0 ? '<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Bee Points (' + Number(o.points_redeemed || 0) + ')</span><strong>−' + A.fmtINR(o.points_discount) + '</strong></div>' : '') +
        (Number(o.shipping_amount || 0) > 0 ? '<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Shipping</span><strong>' + A.fmtINR(o.shipping_amount) + '</strong></div>' : '') +
        '<div style="display:flex;justify-content:space-between;padding:8px 0;border-top:2px solid #222;font-size:15px;"><strong>Total</strong><strong>' + A.fmtINR(o.total_amount) + '</strong></div>' +
      '</div>';

    var html = '<!doctype html><html><head><meta charset="utf-8"><title>' + (isPack ? 'Packing Slip ' : 'Invoice ') + A.esc(o.order_number) + '</title>' +
      '<style>body{font-family:Arial,sans-serif;color:#222;padding:28px;max-width:760px;margin:0 auto;}table{width:100%;border-collapse:collapse;margin-top:16px;}th,td{border:1px solid #ddd;padding:9px;font-size:13px;text-align:left;}th{background:#f7f4ec;}@media print{.no-print{display:none;}}</style></head><body>' +
      '<div class="no-print" style="margin-bottom:14px;text-align:right;"><button onclick="window.print()" style="padding:8px 16px;font-weight:700;cursor:pointer;">Print / Save PDF</button></div>' +
      '<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #f4a227;padding-bottom:12px;">' +
        '<div><h1 style="margin:0;font-size:20px;">HoneyBee Learning</h1><div style="font-size:12px;color:#666;">support@honeybeelearning.co.in · honeybeelearning.co.in</div></div>' +
        '<div style="text-align:right;"><h2 style="margin:0;font-size:16px;text-transform:uppercase;">' + (isPack ? 'Packing Slip' : 'Order Invoice') + '</h2><div style="font-size:13px;"><strong>' + A.esc(o.order_number) + '</strong></div><div style="font-size:12px;color:#666;">' + A.fmtDate(o.created_at) + '</div></div>' +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;gap:16px;margin-top:14px;font-size:13px;">' +
        '<div><strong>Customer</strong><div>' + A.esc(o.customer_name) + '</div><div>' + A.esc(o.customer_phone) + '</div><div>' + A.esc(o.customer_email) + '</div></div>' +
        '<div style="text-align:right;"><strong>Status:</strong> ' + A.esc(String(o.order_status).replace(/_/g, ' ')) + '<br/><strong>Payment:</strong> ' + A.esc(o.payment_status) + (o.courier_name ? '<br/><strong>Courier:</strong> ' + A.esc(o.courier_name) : '') + (o.tracking_number ? '<br/><strong>Tracking:</strong> ' + A.esc(o.tracking_number) : '') + (o.estimated_dispatch_date ? '<br/><strong>Est. Dispatch:</strong> ' + A.esc(o.estimated_dispatch_date) : '') + '</div>' +
      '</div>' +
      (o.customer_notes ? '<div style="margin-top:12px;padding:8px 10px;background:#faf7f0;border:1px solid #e5dcc5;font-size:12px;"><strong>Customer Notes / Address:</strong> ' + A.esc(o.customer_notes) + '</div>' : '') +
      '<table><thead><tr><th style="width:36px;">#</th><th>Item</th><th style="width:60px;text-align:center;">Qty</th>' + (isPack ? '<th style="width:70px;text-align:center;">Packed</th>' : '<th style="width:90px;text-align:right;">Rate</th><th style="width:100px;text-align:right;">Amount</th>') + '</tr></thead><tbody>' + rows + '</tbody></table>' +
      totals +
      '<p style="margin-top:26px;font-size:11px;color:#777;text-align:center;">Thank you for supporting joyful screen-free learning with HoneyBee Learning!</p>' +
      '</body></html>';
    var w = global.open('', '_blank', 'width=820,height=900');
    if (!w) { A.toast('Allow pop-ups to print invoice / packing slip.', 'err'); return; }
    w.opener = null;
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  async function openOrderDrawer(id) {
    var o = state.orders.find(function (x) { return x.id === id; });
    if (!o) return;

    var statusOpts = STATUSES.map(function (st) {
      return '<option value="' + st + '"' + (o.order_status === st ? ' selected' : '') + '>' + st + '</option>';
    }).join('');
    var payOpts = PAY_STATUSES.map(function (pt) {
      return '<option value="' + pt + '"' + (o.payment_status === pt ? ' selected' : '') + '>' + pt + '</option>';
    }).join('');

    var itemsHtml = (o.order_items || []).map(function (it) {
      var custom = it.customization_details || {};
      var extra = Object.keys(custom).map(function (k) {
        return '<div class="hba-cell-sub">' + A.esc(k.replace(/_/g, ' ')) + ': <strong>' + A.esc(custom[k]) + '</strong></div>';
      }).join('');
      return '<div class="hba-list-row">' +
        '<div><strong>' + A.esc(it.product_name_snapshot) + '</strong> × ' + it.quantity +
          '<div class="hba-cell-sub">' + (it.material ? ('Format: ' + A.esc(it.material) + ' · ') : '') + 'Type: ' + A.esc(it.product_type) + (it.age_band ? ' · Age: ' + A.esc(it.age_band.replace('-', '–') + ' yrs') : '') + '</div>' +
          (it.child_name ? '<div class="hba-cell-sub">Child Name: <strong>' + A.esc(it.child_name) + '</strong>' + (it.has_photo_attachment ? ' · <span class="hba-badge purple">Photo in Email</span>' : '') + '</div>' : '') +
          (it.child_photo_path ? '<div class="hba-cell-sub" style="margin-top:4px;"><button type="button" class="hba-mini-btn" data-signed-photo="' + A.esc(it.child_photo_path) + '">🔒 View Private Photo</button></div>' : '') +
          extra +
        '</div>' +
        '<div style="text-align:right;"><strong>' + A.fmtINR(it.total_price) + '</strong><div class="hba-cell-sub">' + A.fmtINR(it.unit_price) + ' each</div></div>' +
      '</div>';
    }).join('');

    var logs = o.notification_logs || [];
    var hasRetryable = logs.some(function (l) { return l.delivery_status === 'failed' || l.delivery_status === 'pending'; });
    var logsHtml = logs.length
      ? logs.map(function (l) {
          var label = l.notification_type === 'email_admin'
            ? 'Admin Email'
            : (l.notification_type === 'email_customer'
              ? 'Customer Confirmation Email'
              : (l.notification_type === 'email_status_update' ? 'Customer Status Update Email' : 'Telegram (Orders)'));
          return '<div class="hba-list-row">' +
            '<div><strong>' + A.esc(label) + '</strong><div class="hba-cell-sub">' + A.esc(l.recipient || '') + ' · Attempts: ' + (l.attempts || 0) + (l.sent_at ? ' · Sent ' + A.fmtDateTime(l.sent_at) : '') + '</div>' +
            (l.error_message ? '<div class="hba-cell-sub" style="color:var(--danger);">' + A.esc(l.error_message) + '</div>' : '') + '</div>' +
            '<div style="display:flex;gap:6px;align-items:center;">' +
              A.statusBadge(l.delivery_status) +
              (l.delivery_status !== 'sent' ? '<button type="button" class="hba-btn hba-btn-sm" data-retry-type="' + A.esc(l.notification_type) + '">Retry</button>' : '') +
            '</div>' +
          '</div>';
        }).join('')
      : '<p class="hba-muted-sm">No notification log rows.</p>';

    A.openDrawer({
      title: o.order_number,
      subtitle: A.fmtDateTime(o.created_at) + ' · ' + A.fmtINR(o.total_amount),
      bodyHtml:
        '<dl class="hba-kv-grid">' +
          '<div><dt>Customer</dt><dd>' + A.esc(o.customer_name) + '</dd></div>' +
          '<div><dt>Phone</dt><dd><a href="tel:' + A.esc(o.customer_phone) + '">' + A.esc(o.customer_phone) + '</a></dd></div>' +
          '<div style="grid-column:1/-1;"><dt>Email</dt><dd><a href="mailto:' + A.esc(o.customer_email) + '">' + A.esc(o.customer_email) + '</a></dd></div>' +
          '<div><dt>Source</dt><dd>' + A.esc(o.traffic_source || 'Direct') + (o.utm_campaign ? ' (' + A.esc(o.utm_campaign) + ')' : '') + '</dd></div>' +
          '<div><dt>Landing Page</dt><dd>' + A.esc(o.landing_page || '—') + '</dd></div>' +
          ((Number(o.coupon_discount || 0) > 0 || Number(o.points_discount || 0) > 0)
            ? '<div style="grid-column:1/-1;"><dt>Pricing Breakdown</dt><dd>Subtotal ' + A.fmtINR(o.subtotal_amount || o.total_amount) +
              (Number(o.coupon_discount || 0) > 0 ? ' · Coupon ' + A.esc(o.coupon_code || '') + ' (−' + A.fmtINR(o.coupon_discount) + ')' : '') +
              (Number(o.points_discount || 0) > 0 ? ' · Bee Points ' + Number(o.points_redeemed || 0) + ' pts (−' + A.fmtINR(o.points_discount) + ')' : '') +
              ' → <strong>' + A.fmtINR(o.total_amount) + '</strong></dd></div>'
            : '') +
          (o.customer_notes ? '<div style="grid-column:1/-1;"><dt>Customer Notes</dt><dd>' + A.esc(o.customer_notes) + '</dd></div>' : '') +
        '</dl>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Order Items</h3>' +
        '<div style="margin-bottom:16px;">' + itemsHtml + '</div>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Update Order, Tracking &amp; Bee Points</h3>' +
        '<form id="ordUpdateForm" class="hba-form-grid" style="margin-bottom:16px;">' +
          '<div class="hba-field"><label>Order Status</label><select id="odStatus" class="hba-select">' + statusOpts + '</select></div>' +
          '<div class="hba-field"><label>Payment Status</label><select id="odPay" class="hba-select">' + payOpts + '</select></div>' +
          '<div class="hba-field"><label>Courier Name</label><input id="odCourier" class="hba-input" value="' + A.esc(o.courier_name || '') + '" placeholder="e.g. India Post, DTDC, BlueDart" /></div>' +
          '<div class="hba-field"><label>Tracking Number</label><input id="odTrackNo" class="hba-input" value="' + A.esc(o.tracking_number || '') + '" placeholder="e.g. EM123456789IN" /></div>' +
          '<div class="hba-field"><label>Tracking Link (optional)</label><input id="odTrackUrl" type="url" class="hba-input" value="' + A.esc(o.tracking_url || '') + '" placeholder="https://..." /></div>' +
          '<div class="hba-field"><label>Bee Points Added</label><input id="odBpAwarded" type="number" min="0" step="1" class="hba-input" value="' + Number(o.bee_points_awarded || 0) + '" /></div>' +
          '<div class="hba-field"><label>Est. Dispatch Date</label><input id="odEstDispatch" type="date" class="hba-input" value="' + A.esc(o.estimated_dispatch_date || '') + '" /></div>' +
          '<div class="hba-field"><label>Cancellation Reason</label><input id="odCancelReason" class="hba-input" value="' + A.esc(o.cancellation_reason || '') + '" placeholder="Only if cancelled / refunded" /></div>' +
          '<div class="hba-field hba-form-full"><label>Customer Note / Status Update Message</label><input id="odStatusNote" class="hba-input" placeholder="Shown in status history & customer update email" /></div>' +
          '<div class="hba-field hba-form-full"><label>Internal Admin Notes (private)</label><textarea id="odAdminNotes" class="hba-textarea">' + A.esc(o.admin_notes || '') + '</textarea></div>' +
          '<div class="hba-form-full" style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
            '<button type="submit" class="hba-btn hba-btn-honey">Save Changes</button>' +
            '<button type="button" id="odSendEmailBtn" class="hba-btn">✉️ Send Status Email</button>' +
            '<button type="button" id="odInvoiceBtn" class="hba-btn">🧾 Print Invoice</button>' +
            '<button type="button" id="odPackBtn" class="hba-btn">📦 Packing Slip</button>' +
            (o.last_customer_email_sent_at ? '<span class="hba-cell-sub">Last update email: ' + A.fmtDateTime(o.last_customer_email_sent_at) + '</span>' : '') +
          '</div>' +
        '</form>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 8px;">' +
          '<h3 style="margin:0;font-size:0.9rem;">🔒 Private Order Costs &amp; Profit</h3>' +
          '<span class="hba-badge amber">Admin Only · Never Emailed</span>' +
        '</div>' +
        '<form id="ordExpenseForm" class="hba-form-grid" style="margin-bottom:16px;padding:12px;background:#fcfaf5;border:1px dashed #e2c779;border-radius:10px;">' +
          '<div class="hba-field"><label>Printing (₹)</label><input id="oePrint" type="number" min="0" step="0.01" class="hba-input" value="' + Number((state.expenses[o.id] || {}).printing_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Binding / Lamination (₹)</label><input id="oeBind" type="number" min="0" step="0.01" class="hba-input" value="' + Number((state.expenses[o.id] || {}).binding_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Packaging (₹)</label><input id="oePack" type="number" min="0" step="0.01" class="hba-input" value="' + Number((state.expenses[o.id] || {}).packaging_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Shipping / Courier (₹)</label><input id="oeShip" type="number" min="0" step="0.01" class="hba-input" value="' + Number((state.expenses[o.id] || {}).shipping_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Stationery / Freebies (₹)</label><input id="oeStat" type="number" min="0" step="0.01" class="hba-input" value="' + Number((state.expenses[o.id] || {}).stationery_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Other Cost (₹)</label><input id="oeOther" type="number" min="0" step="0.01" class="hba-input" value="' + Number((state.expenses[o.id] || {}).other_cost || 0) + '" /></div>' +
          '<div class="hba-field hba-form-full"><label>Private Cost Note</label><input id="oeNotes" class="hba-input" value="' + A.esc((state.expenses[o.id] || {}).notes || '') + '" placeholder="Vendor / reprint note (private)" /></div>' +
          '<div id="oeProfitPreview" class="hba-form-full" style="font-size:0.84rem;font-weight:700;"></div>' +
          '<div class="hba-form-full" style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
            '<button type="submit" class="hba-btn hba-btn-sm hba-btn-honey">Save Costs (Private)</button>' +
            '<a href="' + A.url('/admin/finance#orders') + '" class="hba-btn hba-btn-sm">Open Finance Tab →</a>' +
          '</div>' +
        '</form>' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin:16px 0 8px;">' +
          '<h3 style="margin:0;font-size:0.9rem;">Notifications (Email &amp; Telegram)</h3>' +
          (hasRetryable ? '<button type="button" id="odRetryAll" class="hba-btn hba-btn-sm">Retry All Failed/Pending</button>' : '') +
        '</div>' +
        '<div style="margin-bottom:16px;">' + logsHtml + '</div>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Status History</h3>' +
        '<div id="odHistory" class="hba-timeline"><p class="hba-muted-sm">Loading history…</p></div>'
    });

    document.getElementById('ordUpdateForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var nextSt = document.getElementById('odStatus').value;
      var nextPay = document.getElementById('odPay').value;
      var statusNote = document.getElementById('odStatusNote').value.trim() || null;
      if (nextSt === 'cancelled' && o.order_status !== 'cancelled') {
        var ok = await A.confirm({ title: 'Cancel ' + o.order_number + '?', message: 'Cancelling restores deducted variant/product stock and refunds redeemed Bee Points automatically.', confirmText: 'Cancel Order' });
        if (!ok) return;
      } else if (nextSt === 'refunded' && o.order_status !== 'refunded') {
        var okRef = await A.confirm({ title: 'Mark ' + o.order_number + ' as Refunded?', message: 'Refunding restores deducted stock, reverses awarded Bee Points, and updates revenue reports.', confirmText: 'Mark Refunded' });
        if (!okRef) return;
      }
      var res = await A.client().rpc('admin_update_order', {
        p_order_id: o.id,
        p_order_status: nextSt,
        p_payment_status: nextPay,
        p_admin_notes: document.getElementById('odAdminNotes').value,
        p_status_note: statusNote,
        p_courier_name: document.getElementById('odCourier').value,
        p_tracking_number: document.getElementById('odTrackNo').value,
        p_tracking_url: document.getElementById('odTrackUrl').value,
        p_bee_points_awarded: parseInt(document.getElementById('odBpAwarded').value, 10) || 0
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      var estDisp = document.getElementById('odEstDispatch').value || null;
      var cancelRsn = document.getElementById('odCancelReason').value.trim() || null;
      if (estDisp !== (o.estimated_dispatch_date || null) || cancelRsn !== (o.cancellation_reason || null)) {
        await A.client().rpc('admin_update_order_dispatch_meta', {
          p_order_id: o.id,
          p_estimated_dispatch_date: estDisp,
          p_cancellation_reason: cancelRsn
        });
      }
      // Non-blocking Telegram alert for status / payment / cancellation updates
      if (nextSt !== o.order_status || nextPay !== o.payment_status) {
        var evType = nextSt === 'cancelled'
          ? 'order_cancelled'
          : (nextPay !== o.payment_status ? 'payment_status_changed' : 'order_status_changed');
        global.HBLAuth.getSession().then(function (sess) {
          var cfg = global.HBL_CONFIG || {};
          if (!sess || !sess.access_token || !cfg.SUPABASE_URL) return;
          fetch(cfg.SUPABASE_URL + '/functions/v1/telegram-notify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: cfg.SUPABASE_ANON_KEY,
              Authorization: 'Bearer ' + sess.access_token
            },
            body: JSON.stringify({
              action: 'event',
              event_type: evType,
              metadata: {
                order_number: o.order_number,
                old_order_status: o.order_status,
                old_payment_status: o.payment_status,
                note: statusNote || ''
              }
            })
          }).catch(function () {});
        }).catch(function () {});
      }
      A.toast('Order updated', 'ok');
      A.refreshNotifications();
      await loadOrders();
      openOrderDrawer(o.id);
    });

    var sendEmailBtn = document.getElementById('odSendEmailBtn');
    if (sendEmailBtn) {
      sendEmailBtn.addEventListener('click', function () {
        var note = document.getElementById('odStatusNote').value.trim();
        sendStatusUpdateEmail(o.id, note, true);
      });
    }
    var invBtn = document.getElementById('odInvoiceBtn');
    if (invBtn) invBtn.addEventListener('click', function () { openPrintDoc(o, 'invoice'); });
    var packBtn = document.getElementById('odPackBtn');
    if (packBtn) packBtn.addEventListener('click', function () { openPrintDoc(o, 'packing'); });

    // Private Order Costs & Profit handler (isolated table: public.order_expenses)
    function recalcOrderProfit() {
      var rev = Number(o.total_amount || 0);
      var cost = ['oePrint', 'oeBind', 'oePack', 'oeShip', 'oeStat', 'oeOther'].reduce(function (s, cid) {
        var el = document.getElementById(cid);
        return s + Math.max(0, Number((el && el.value) || 0));
      }, 0);
      var prof = rev - cost;
      var pct = rev > 0 ? ((prof / rev) * 100).toFixed(1) + '%' : '0%';
      var pBox = document.getElementById('oeProfitPreview');
      if (pBox) {
        pBox.innerHTML = 'Revenue: ' + A.fmtINR(rev) + ' · Cost: <span style="color:#b45309;">' + A.fmtINR(cost) + '</span> · Gross Profit: <span style="color:' + (prof >= 0 ? '#15803d' : '#b91c1c') + ';">' + A.fmtINR(prof) + ' (' + pct + ')</span>';
      }
    }
    ['oePrint', 'oeBind', 'oePack', 'oeShip', 'oeStat', 'oeOther'].forEach(function (cid) {
      var el = document.getElementById(cid);
      if (el) el.addEventListener('input', recalcOrderProfit);
    });
    recalcOrderProfit();

    var expForm = document.getElementById('ordExpenseForm');
    if (expForm) {
      expForm.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var payload = {
          order_id: o.id,
          printing_cost: Math.max(0, Number(document.getElementById('oePrint').value || 0)),
          binding_cost: Math.max(0, Number(document.getElementById('oeBind').value || 0)),
          packaging_cost: Math.max(0, Number(document.getElementById('oePack').value || 0)),
          shipping_cost: Math.max(0, Number(document.getElementById('oeShip').value || 0)),
          stationery_cost: Math.max(0, Number(document.getElementById('oeStat').value || 0)),
          other_cost: Math.max(0, Number(document.getElementById('oeOther').value || 0)),
          notes: document.getElementById('oeNotes').value.trim() || null,
          updated_by: (A.getState().user && A.getState().user.email) || 'admin',
          updated_at: new Date().toISOString()
        };
        var eRes = await A.client().from('order_expenses').upsert(payload, { onConflict: 'order_id' });
        if (eRes.error) { A.toast(eRes.error.message, 'err'); return; }
        A.toast('Private order costs saved!', 'ok');
        await loadOrders();
        openOrderDrawer(o.id);
      });
    }

    var retryAll = document.getElementById('odRetryAll');
    if (retryAll) {
      retryAll.addEventListener('click', function () {
        var types = logs.filter(function (l) { return l.delivery_status !== 'sent'; }).map(function (l) { return l.notification_type; });
        retryNotifications(o.id, types);
      });
    }
    document.getElementById('hbaDrawerBody').querySelectorAll('[data-retry-type]').forEach(function (btn) {
      btn.addEventListener('click', function () { retryNotifications(o.id, [btn.getAttribute('data-retry-type')]); });
    });
    document.getElementById('hbaDrawerBody').querySelectorAll('[data-signed-photo]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var path = btn.getAttribute('data-signed-photo');
        if (!global.HBLMedia) return;
        var url = await global.HBLMedia.createSignedCustomerPhotoUrl(path, 180);
        if (!url) { A.toast('Could not generate signed URL for private photo.', 'err'); return; }
        global.open(url, '_blank', 'noopener');
      });
    });

    var hRes = await A.client().from('order_status_history').select('*').eq('order_id', o.id).order('changed_at', { ascending: false });
    var hEl = document.getElementById('odHistory');
    var list = (!hRes.error && hRes.data) ? hRes.data : [];
    hEl.innerHTML = list.length
      ? list.map(function (h) {
          var t = h.old_status && h.old_status !== h.new_status ? (h.old_status + ' → ' + h.new_status) : h.new_status;
          return '<div class="hba-timeline-item"><strong>' + A.esc(t) + '</strong>' + (h.note ? ' · ' + A.esc(h.note) : '') +
            '<small>' + A.fmtDateTime(h.changed_at) + ' · ' + A.esc(h.changed_by || '') + '</small></div>';
        }).join('')
      : '<p class="hba-muted-sm">No history yet.</p>';
  }

  A.onReady(function () {
    document.querySelectorAll('[data-ord-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-ord-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; state.page = 1; renderTable(); }, 180));

    document.getElementById('ordPayFilter').addEventListener('change', function (e) { state.payFilter = e.target.value; state.page = 1; renderTable(); });
    document.getElementById('ordProductFilter').addEventListener('change', function (e) { state.productFilter = e.target.value; state.page = 1; renderTable(); });
    document.getElementById('ordDateFrom').addEventListener('change', function (e) { state.dateFrom = e.target.value; state.page = 1; renderTable(); });
    document.getElementById('ordDateTo').addEventListener('change', function (e) { state.dateTo = e.target.value; state.page = 1; renderTable(); });
    document.getElementById('ordClearFilters').addEventListener('click', function () {
      state.payFilter = 'all'; state.productFilter = 'all'; state.dateFrom = ''; state.dateTo = ''; state.search = ''; state.page = 1;
      document.getElementById('ordPayFilter').value = 'all';
      document.getElementById('ordProductFilter').value = 'all';
      document.getElementById('ordDateFrom').value = '';
      document.getElementById('ordDateTo').value = '';
      if (searchEl) searchEl.value = '';
      renderTable();
    });
    document.getElementById('ordBulkStatus').addEventListener('change', refreshBulkBtn);
    document.getElementById('ordBulkApplyBtn').addEventListener('click', async function () {
      var ids = selectedOrderIds();
      var nextSt = document.getElementById('ordBulkStatus').value;
      if (!ids.length || !nextSt) return;
      var ok = await A.confirm({
        title: 'Bulk update ' + ids.length + ' order(s)?',
        message: 'Set selected order(s) to "' + nextSt.replace(/_/g, ' ') + '". Cancelling/refunding restores stock and Bee Points automatically.',
        confirmText: 'Apply Bulk Update',
        danger: ['cancelled', 'refunded'].indexOf(nextSt) !== -1
      });
      if (!ok) return;
      var res = await A.client().rpc('admin_bulk_update_order_status', {
        p_order_ids: ids,
        p_order_status: nextSt,
        p_note: 'Bulk status update from Orders'
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      state.selectedIds = {};
      document.getElementById('ordBulkStatus').value = '';
      A.toast('Updated ' + ((res.data && res.data.updated) || ids.length) + ' order(s)!', 'ok');
      A.refreshNotifications();
      loadOrders();
    });
    document.getElementById('ordExportBtn').addEventListener('click', function () {
      A.csvExport('honeybee-orders.csv',
        ['Order #', 'Date', 'Customer', 'Phone', 'Email', 'Status', 'Payment', 'Total INR', 'Source', 'Notes'],
        filteredOrders().map(function (o) { return [o.order_number, o.created_at, o.customer_name, o.customer_phone, o.customer_email, o.order_status, o.payment_status, o.total_amount, o.traffic_source, o.customer_notes]; })
      );
    });
    loadOrders();
  });
})(window);
