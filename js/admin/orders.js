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

  var _deepLinkHandled = false;
  var _activeDrawerOrderId = null;
  var _inFlight = {
    createOrder: false,
    updateOrder: false,
    bulkStatus: false,
    saveExpenses: false
  };

  function toIstDateKey(iso) {
    if (!iso) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));
    } catch (_) {
      return String(iso).slice(0, 10);
    }
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['all', 'pending', 'active', 'completed', 'cancelled'].indexOf(h) !== -1 ? h : 'all';
    document.querySelectorAll('[data-ord-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-ord-tab') === state.tab);
    });
    state.selectedIds = {};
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
      var ordTableEl = document.getElementById('ordTable');
      ordTableEl.innerHTML = '<div class="hba-alert err" style="margin:16px;">Could not load orders: ' + A.esc(res.error.message) + ' <button type="button" class="hba-btn hba-btn-sm" data-ord-retry="1" style="margin-left:8px;">Retry</button></div>';
      ordTableEl.querySelector('[data-ord-retry]').addEventListener('click', loadOrders);
      return;
    }
    state.orders = res.data || [];
    state.expenses = {};
    if (!expRes.error && Array.isArray(expRes.data)) {
      expRes.data.forEach(function (ex) { state.expenses[ex.order_id] = ex; });
    } else if (expRes.error) {
      A.toast('Orders loaded, but private order costs failed to load: ' + expRes.error.message, 'err');
    }
    populateProductFilter();
    renderStats();
    renderTable();
    A.warnIfTruncated('ordTable', state.orders.length, 500, 'orders');
    if (!expRes.error && Array.isArray(expRes.data)) {
      A.warnIfTruncated('ordTable', expRes.data.length, 1000, 'order expense records');
    }

    // Support direct deep link ?order=HB-YYYYMMDD-0001 (once on initial boot only)
    if (!_deepLinkHandled) {
      _deepLinkHandled = true;
      var orderParam = new URLSearchParams(global.location.search).get('order');
      if (orderParam) {
        var match = state.orders.find(function (o) { return o.order_number === orderParam; });
        if (match) openOrderDrawer(match.id);
      }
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
      if (state.dateFrom && toIstDateKey(o.created_at) < state.dateFrom) return false;
      if (state.dateTo && toIstDateKey(o.created_at) > state.dateTo) return false;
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
        var checked = Boolean(selAll.checked);
        slice.forEach(function (o) {
          if (checked) state.selectedIds[o.id] = true;
          else delete state.selectedIds[o.id];
        });
        renderTable();
      });
    }
    wrap.querySelectorAll('[data-sel-ord]').forEach(function (chk) {
      chk.addEventListener('change', function () {
        var oid = chk.getAttribute('data-sel-ord');
        if (chk.checked) state.selectedIds[oid] = true;
        else delete state.selectedIds[oid];
        var allBtn = document.getElementById('ordSelAll');
        if (allBtn) allBtn.checked = slice.length > 0 && slice.every(function (o) { return Boolean(state.selectedIds[o.id]); });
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

  function numToWordsUnder100(n) {
    var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    if (n < 20) return ones[n];
    var t = tens[Math.floor(n / 10)];
    var o = ones[n % 10];
    return o ? (t + '-' + o.toLowerCase()) : t;
  }

  function numToWordsUnder1000(n) {
    var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    var h = Math.floor(n / 100);
    var rem = n % 100;
    if (h && rem) return ones[h] + ' Hundred and ' + numToWordsUnder100(rem);
    if (h) return ones[h] + ' Hundred';
    return numToWordsUnder100(rem);
  }

  function numberToIndianWords(amount) {
    var rounded = Math.round(Math.max(0, Number(amount || 0)));
    if (rounded === 0) return 'Zero Rupees Only';
    var parts = [];
    var crore = Math.floor(rounded / 10000000);
    rounded %= 10000000;
    var lakh = Math.floor(rounded / 100000);
    rounded %= 100000;
    var thousand = Math.floor(rounded / 1000);
    rounded %= 1000;
    if (crore) parts.push(numToWordsUnder1000(crore) + ' Crore');
    if (lakh) parts.push(numToWordsUnder100(lakh) + ' Lakh');
    if (thousand) parts.push(numToWordsUnder100(thousand) + ' Thousand');
    if (rounded) {
      if (parts.length && rounded < 100) parts.push('and ' + numToWordsUnder100(rounded));
      else parts.push(numToWordsUnder1000(rounded));
    }
    return parts.join(' ') + ' Rupees Only';
  }

  function fmtInvoiceDate(iso) {
    try {
      var d = iso ? new Date(iso) : new Date();
      var ist = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
      return ist;
    } catch (_) { return ''; }
  }

  function fmtPhoneIN(raw) {
    var d = String(raw || '').replace(/[^0-9]/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    if (d.length === 10) return '+91 ' + d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7);
    return String(raw || '—');
  }

  function resolveBillingAddress(o) {
    if (o.billing_address && String(o.billing_address).trim()) return String(o.billing_address).trim();
    var notes = String(o.customer_notes || '');
    var m = notes.match(/Delivery Address:\s*([\s\S]*?)(?:\n\nNotes:|$)/i);
    if (m && m[1] && m[1].trim()) return m[1].trim();
    return notes.trim();
  }

  function fmtPlainNum(v) {
    var n = Number(v || 0);
    if (!Number.isFinite(n)) return '0';
    return Number.isInteger(n) ? String(n) : n.toFixed(2);
  }

  function openPrintDoc(o, mode) {
    var isPack = mode === 'packing';
    var items = Array.isArray(o.order_items) ? o.order_items : [];
    if (isPack) {
      var pRows = items.map(function (it, idx) {
        var meta = [it.material, it.product_type, it.age_band].filter(Boolean).join(' · ');
        var cust = it.child_name ? ('<div style="font-size:12px;color:#1f6e43;">Personalised for: <strong>' + A.esc(it.child_name) + '</strong></div>') : '';
        return '<tr>' +
          '<td>' + (idx + 1) + '</td>' +
          '<td><strong>' + A.esc(it.product_name_snapshot) + '</strong><div style="font-size:12px;color:#666;">' + A.esc(meta) + '</div>' + cust + '</td>' +
          '<td style="text-align:center;">' + Number(it.quantity || 1) + '</td>' +
          '<td style="text-align:center;">&#9744;</td>' +
        '</tr>';
      }).join('');
      var pHtml = '<!doctype html><html><head><meta charset="utf-8"><title>Packing Slip ' + A.esc(o.order_number) + '</title>' +
        '<style>body{font-family:Arial,sans-serif;color:#222;padding:28px;max-width:760px;margin:0 auto;}table{width:100%;border-collapse:collapse;margin-top:16px;}th,td{border:1px solid #ddd;padding:9px;font-size:13px;text-align:left;}th{background:#f7f4ec;}@media print{.no-print{display:none;}}</style></head><body>' +
        '<div class="no-print" style="margin-bottom:14px;text-align:right;"><button onclick="window.print()" style="padding:8px 16px;font-weight:700;cursor:pointer;">Print / Save PDF</button></div>' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #f4a227;padding-bottom:12px;">' +
          '<div><h1 style="margin:0;font-size:20px;">HoneyBee Learning</h1><div style="font-size:12px;color:#666;">support@honeybeelearning.co.in · honeybeelearning.co.in</div></div>' +
          '<div style="text-align:right;"><h2 style="margin:0;font-size:16px;text-transform:uppercase;">Packing Slip</h2><div style="font-size:13px;"><strong>' + A.esc(o.order_number) + '</strong></div><div style="font-size:12px;color:#666;">' + A.fmtDate(o.created_at) + '</div></div>' +
        '</div>' +
        '<div style="display:flex;justify-content:space-between;gap:16px;margin-top:14px;font-size:13px;">' +
          '<div><strong>Ship To</strong><div>' + A.esc(o.customer_name) + '</div><div>' + A.esc(o.customer_phone) + '</div><div style="white-space:pre-line;">' + A.esc(resolveBillingAddress(o)) + '</div></div>' +
          '<div style="text-align:right;"><strong>Status:</strong> ' + A.esc(String(o.order_status || '—').replace(/_/g, ' ')) + '<br/><strong>Payment:</strong> ' + A.esc(o.payment_status || '—') + (o.courier_name ? '<br/><strong>Courier:</strong> ' + A.esc(o.courier_name) : '') + (o.tracking_number ? '<br/><strong>Tracking:</strong> ' + A.esc(o.tracking_number) : '') + (o.estimated_dispatch_date ? '<br/><strong>Est. Dispatch:</strong> ' + A.esc(o.estimated_dispatch_date) : '') + '</div>' +
        '</div>' +
        '<table><thead><tr><th style="width:36px;">#</th><th>Item</th><th style="width:60px;text-align:center;">Qty</th><th style="width:70px;text-align:center;">Packed</th></tr></thead><tbody>' + pRows + '</tbody></table>' +
        '<p style="margin-top:26px;font-size:11px;color:#777;text-align:center;">Thank you for supporting joyful screen-free learning with HoneyBee Learning!</p>' +
        '</body></html>';
      var pw = global.open('', '_blank', 'width=820,height=900');
      if (!pw) { A.toast('Allow pop-ups to print packing slip.', 'err'); return; }
      pw.opener = null; pw.document.open(); pw.document.write(pHtml); pw.document.close();
      return;
    }

    // ── BILL OF SUPPLY (matches uploaded HoneyBee Learning invoice template) ──
    var logoUrl = (global.location.origin || '') + (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '') + '/images/logo/logo.png';
    var billAddr = resolveBillingAddress(o);
    var itemsSub = Number(o.subtotal_amount || items.reduce(function (s, it) { return s + Number(it.total_price || 0); }, 0));
    var packingAmt = Number(o.packing_amount || 0);
    var shippingAmt = Number(o.shipping_amount || 0);
    var comboDisc = Number(o.combo_discount || 0);
    var couponDisc = Number(o.coupon_discount || 0);
    var ptsDisc = Number(o.points_discount || 0);
    var manualDisc = Number(o.manual_discount || 0);
    var totalDisc = comboDisc + couponDisc + ptsDisc + manualDisc;
    var subBeforeTotal = Math.round((itemsSub + packingAmt + shippingAmt) * 100) / 100;
    var grandTotal = Number(o.total_amount != null ? o.total_amount : Math.max(0, subBeforeTotal - totalDisc));
    var payMethodLabel = String(o.payment_method || (o.payment_status === 'paid' ? 'UPI TRANSACTION' : 'PENDING CONFIRMATION')).toUpperCase();

    var invRows = items.map(function (it) {
      var metaParts = [];
      if (it.material) metaParts.push(it.material);
      if (it.product_type && it.product_type !== 'standard') metaParts.push(it.product_type);
      if (it.age_band) metaParts.push('Age ' + it.age_band);
      if (it.child_name) metaParts.push('Name: ' + it.child_name);
      return '<tr>' +
        '<td><div class="prod-name">' + A.esc(it.product_name_snapshot) + '</div>' + (metaParts.length ? '<div class="prod-meta">' + A.esc(metaParts.join(' · ')) + '</div>' : '') + '</td>' +
        '<td class="c">' + Number(it.quantity || 1) + '</td>' +
        '<td class="c">' + fmtPlainNum(it.unit_price) + '</td>' +
        '<td class="c b">' + fmtPlainNum(it.total_price) + '</td>' +
      '</tr>';
    }).join('');
    if (packingAmt > 0) {
      invRows += '<tr><td><div class="prod-name">Packing</div></td><td class="c"></td><td class="c">' + fmtPlainNum(packingAmt) + '</td><td class="c b">' + fmtPlainNum(packingAmt) + '</td></tr>';
    }
    if (shippingAmt > 0) {
      invRows += '<tr><td><div class="prod-name">Shipping</div></td><td class="c"></td><td class="c">' + fmtPlainNum(shippingAmt) + '</td><td class="c b">' + fmtPlainNum(shippingAmt) + '</td></tr>';
    }
    invRows += '<tr class="blank-row"><td></td><td></td><td></td><td></td></tr>';

    var discRowsHtml = '';
    if (comboDisc > 0) discRowsHtml += '<div class="tot-row disc"><span>Combo Offer</span><span>− ₹ ' + fmtPlainNum(comboDisc) + '</span></div>';
    if (couponDisc > 0) discRowsHtml += '<div class="tot-row disc"><span>Coupon (' + A.esc(o.coupon_code || '') + ')</span><span>− ₹ ' + fmtPlainNum(couponDisc) + '</span></div>';
    if (ptsDisc > 0) discRowsHtml += '<div class="tot-row disc"><span>Bee Points (' + Number(o.points_redeemed || 0) + ')</span><span>− ₹ ' + fmtPlainNum(ptsDisc) + '</span></div>';
    if (manualDisc > 0) discRowsHtml += '<div class="tot-row disc"><span>Discount</span><span>− ₹ ' + fmtPlainNum(manualDisc) + '</span></div>';

    var html = '<!doctype html><html><head><meta charset="utf-8"><title>Bill of Supply ' + A.esc(o.order_number) + '</title>' +
      '<style>' +
        '*{box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact;}' +
        'body{margin:0;padding:24px;background:#f3f4f6;font-family:"Segoe UI",Arial,Helvetica,sans-serif;color:#1f1916;}' +
        '.no-print{max-width:794px;margin:0 auto 12px;text-align:right;}' +
        '.no-print button{background:#241814;color:#fff;border:none;border-radius:8px;padding:9px 18px;font-size:13px;font-weight:700;cursor:pointer;}' +
        '.sheet{position:relative;max-width:794px;min-height:1060px;margin:0 auto;background:#fff;padding:42px 58px 46px 68px;box-shadow:0 12px 36px rgba(0,0,0,0.08);display:flex;flex-direction:column;}' +
        '.left-notch{position:absolute;left:0;top:70px;width:28px;height:40px;background:#241814;}' +
        '.hdr{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;padding-bottom:18px;border-bottom:1.5px solid #444;}' +
        '.bos-title{margin:0;font-size:40px;font-weight:900;line-height:1.05;letter-spacing:0.01em;color:#0e0b0a;text-transform:uppercase;}' +
        '.bos-meta{margin-top:10px;font-size:13px;line-height:1.55;color:#222;}' +
        '.brand-right{display:flex;align-items:flex-start;gap:14px;text-align:right;}' +
        '.brand-txt{font-size:12.5px;line-height:1.45;color:#1f1916;font-weight:600;}' +
        '.brand-txt strong{display:block;font-size:13px;font-weight:800;letter-spacing:0.02em;}' +
        '.brand-logo{width:84px;height:84px;object-fit:contain;flex-shrink:0;}' +
        '.parties{display:flex;justify-content:space-between;gap:32px;padding:24px 0 26px;font-size:13.5px;line-height:1.48;}' +
        '.bill-to{flex:1.15;max-width:340px;}' +
        '.bill-from{flex:0.85;text-align:right;}' +
        '.party-lbl{font-size:17px;font-weight:800;color:#0e0b0a;margin:0 0 6px;letter-spacing:0.01em;}' +
        '.party-name{font-size:15px;font-weight:800;color:#0e0b0a;margin-bottom:3px;}' +
        '.party-addr{white-space:pre-line;color:#2a2523;}' +
        '.items-tbl{width:100%;border-collapse:collapse;margin-top:4px;font-size:13.5px;}' +
        '.items-tbl thead th{background:#241814;color:#fff;font-size:13.5px;font-weight:800;letter-spacing:0.03em;padding:11px 12px;border:1.5px solid #241814;text-transform:uppercase;}' +
        '.items-tbl thead th:first-child{text-align:left;width:54%;}' +
        '.items-tbl thead th:not(:first-child){text-align:center;}' +
        '.items-tbl td{border:1.5px solid #3a3330;padding:12px 12px;vertical-align:middle;}' +
        '.items-tbl td.c{text-align:center;font-weight:700;}' +
        '.items-tbl td.b{font-weight:800;}' +
        '.items-tbl tr.blank-row td{height:38px;}' +
        '.prod-name{font-weight:700;color:#111;line-height:1.35;}' +
        '.prod-meta{font-size:11.5px;color:#555;margin-top:2px;}' +
        '.after-tbl{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;}' +
        '.pay-box{padding-top:34px;flex:1;}' +
        '.pay-lbl{font-size:15px;font-weight:800;margin:0 0 6px;color:#0e0b0a;}' +
        '.pay-val{font-size:12.5px;color:#222;letter-spacing:0.01em;}' +
        '.tot-box{width:34%;min-width:227px;border-left:1.5px solid #3a3330;border-right:1.5px solid #3a3330;border-bottom:1.5px solid #3a3330;}' +
        '.tot-row{display:flex;justify-content:space-between;align-items:center;padding:10px 14px;font-size:13.5px;color:#222;}' +
        '.tot-row.sub{padding:14px 14px;}' +
        '.tot-row.disc{padding:4px 14px 8px;font-size:12px;color:#166534;}' +
        '.tot-row.grand{border-top:1.5px solid #3a3330;padding:11px 14px;font-size:16.5px;font-weight:900;color:#0e0b0a;}' +
        '.words-row{display:flex;justify-content:flex-end;align-items:flex-start;gap:14px;margin-top:20px;text-align:left;}' +
        '.words-lbl{font-size:15px;font-weight:800;line-height:1.25;text-align:right;color:#0e0b0a;}' +
        '.words-val{max-width:255px;font-size:14px;line-height:1.38;color:#1f1916;font-weight:500;}' +
        '.foot{margin-top:auto;padding-top:70px;display:flex;justify-content:space-between;align-items:flex-end;gap:20px;}' +
        '.ty{font-size:18px;font-weight:800;color:#0e0b0a;margin-bottom:10px;}' +
        '.sig{text-align:center;min-width:210px;}' +
        '.sig-name{font-size:18px;color:#222;margin-bottom:10px;font-weight:500;}' +
        '.sig-line{border-top:1.5px solid #222;padding-top:8px;font-size:12.5px;color:#333;}' +
        '.disclaimer{margin-top:34px;text-align:center;font-size:12px;font-style:italic;color:#333;}' +
        '@page{size:A4;margin:0;}' +
        '@media print{body{background:#fff;padding:0;}.no-print{display:none;}.sheet{box-shadow:none;min-height:100vh;padding:36px 48px 38px 60px;}}' +
      '</style></head><body>' +
      '<div class="no-print"><button onclick="window.print()">Print / Save PDF</button></div>' +
      '<div class="sheet">' +
        '<div class="left-notch"></div>' +
        '<div class="hdr">' +
          '<div>' +
            '<h1 class="bos-title">BILL OF<br/>SUPPLY</h1>' +
            '<div class="bos-meta">Bill no: ' + A.esc(o.order_number) + '<br/>Date: ' + A.esc(fmtInvoiceDate(o.created_at)) + '</div>' +
          '</div>' +
          '<div class="brand-right">' +
            '<div class="brand-txt">' +
              '<strong>HONEYBEE LEARNING</strong>' +
              'Fun &amp; Interactive Learning Books for Kids<br/>' +
              'Medavakkam, Chennai<br/>' +
              'Contact no: 8883624873<br/>' +
              'honeybeelearning.co.in' +
            '</div>' +
            '<img class="brand-logo" src="' + A.esc(logoUrl) + '" alt="HoneyBee Learning" />' +
          '</div>' +
        '</div>' +
        '<div class="parties">' +
          '<div class="bill-to">' +
            '<div class="party-lbl">BILL TO:</div>' +
            '<div class="party-name">' + A.esc(o.customer_name) + '</div>' +
            (billAddr ? '<div class="party-addr">' + A.esc(billAddr) + '</div>' : '') +
            '<div style="margin-top:3px;">Contact no: ' + A.esc(fmtPhoneIN(o.customer_phone)) + '</div>' +
            (o.customer_email ? '<div style="font-size:12px;color:#555;margin-top:2px;">' + A.esc(o.customer_email) + '</div>' : '') +
          '</div>' +
          '<div class="bill-from">' +
            '<div class="party-lbl">BILL FROM:</div>' +
            '<div class="party-name">Shanmugi</div>' +
            '<div>Honeybee Learning<br/>8/565A, VS nest,<br/>Vivekanandar street,<br/>Vijayanagaram, Medavakkam.<br/>Chennai - 600100<br/>contact no: +91 8883624873</div>' +
          '</div>' +
        '</div>' +
        '<table class="items-tbl">' +
          '<thead><tr><th>PRODUCTS</th><th style="width:12%;">QTY.</th><th style="width:17%;">PRICE</th><th style="width:17%;">TOTAL</th></tr></thead>' +
          '<tbody>' + invRows + '</tbody>' +
        '</table>' +
        '<div class="after-tbl">' +
          '<div class="pay-box">' +
            '<div class="pay-lbl">Payment Method :</div>' +
            '<div class="pay-val">' + A.esc(payMethodLabel) + (o.customer_name ? (' : ' + A.esc(o.customer_name)) : '') + '</div>' +
          '</div>' +
          '<div class="tot-box">' +
            '<div class="tot-row sub"><span>Sub-total :</span><span>₹ ' + fmtPlainNum(subBeforeTotal) + '</span></div>' +
            discRowsHtml +
            '<div class="tot-row grand"><span>Total :</span><span>₹ ' + fmtPlainNum(grandTotal) + '</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="words-row">' +
          '<div class="words-lbl">Total amount<br/>in words:</div>' +
          '<div class="words-val">' + A.esc(numberToIndianWords(grandTotal)) + '</div>' +
        '</div>' +
        '<div class="foot">' +
          '<div class="ty">Thank you for purchase!</div>' +
          '<div class="sig">' +
            '<div class="sig-name">Shanmugi</div>' +
            '<div class="sig-line">Founder &amp; Learning Director</div>' +
          '</div>' +
        '</div>' +
        '<div class="disclaimer">“Goods once sold will not be taken back or exchanged”</div>' +
      '</div></body></html>';

    var w = global.open('', '_blank', 'width=860,height=960');
    if (!w) { A.toast('Allow pop-ups to print invoice / Bill of Supply.', 'err'); return; }
    w.opener = null;
    w.document.open();
    w.document.write(html);
    w.document.close();
  }

  async function openCreateOrderDrawer() {
    var products = [];
    try {
      var pRes = await A.client().from('products').select('id, name, category_slug, base_price, discount_price').eq('is_archived', false).order('name', { ascending: true }).limit(200);
      if (!pRes.error && Array.isArray(pRes.data)) products = pRes.data;
    } catch (_) {}

    var prodOpts = '<option value="">— Custom item / pick product —</option>' + products.map(function (p) {
      var eff = (p.discount_price != null && Number(p.discount_price) > 0 && Number(p.discount_price) < Number(p.base_price)) ? p.discount_price : p.base_price;
      return '<option value="' + A.esc(p.id) + '" data-name="' + A.esc(p.name) + '" data-cat="' + A.esc(p.category_slug) + '" data-price="' + A.esc(eff) + '">' + A.esc(p.name) + ' (₹' + A.esc(eff) + ')</option>';
    }).join('');

    var draftItems = [{ product_id: '', name: '', item_kind: 'custom', product_type: 'standard', age_band: '', child_name: '', quantity: 1, unit_price: 0 }];

    A.openDrawer({
      title: 'Create Manual / WhatsApp Order',
      subtitle: 'Generates a Bill of Supply invoice and emails the customer a Google Sign-in link to track their order.',
      bodyHtml:
        '<form id="coForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Order Source</label><select id="coSource" class="hba-select"><option value="whatsapp" selected>WhatsApp Order</option><option value="instagram">Instagram DM</option><option value="phone">Phone / Call</option><option value="direct">Walk-in / Direct</option><option value="other">Other</option></select></div>' +
          '<div class="hba-field"><label>Payment Method</label><select id="coPayMethod" class="hba-select"><option value="UPI TRANSACTION" selected>UPI Transaction</option><option value="GPay">GPay</option><option value="PhonePe">PhonePe</option><option value="Cash">Cash</option><option value="Bank Transfer">Bank Transfer</option><option value="Pending">Pending / Unpaid</option></select></div>' +
          '<div class="hba-field"><label>Customer Name *</label><input id="coName" class="hba-input" required placeholder="Full name" /></div>' +
          '<div class="hba-field"><label>Mobile Number (10 digits) *</label><input id="coPhone" class="hba-input" maxlength="15" inputmode="tel" required placeholder="e.g. 9876543210" /></div>' +
          '<div class="hba-field hba-form-full"><label>Customer Gmail / Email * <span class="hba-muted-sm" style="font-weight:400;">(used to track orders after Google sign-in)</span></label><input id="coEmail" type="email" class="hba-input" required placeholder="customer@gmail.com" /></div>' +
          '<div class="hba-field hba-form-full"><label>Billing / Delivery Address *</label><textarea id="coAddr" class="hba-textarea" style="min-height:76px;" required placeholder="House/Flat, Street, Area, City, State & Pincode"></textarea></div>' +
          '<div class="hba-field"><label>Order Status</label><select id="coStatus" class="hba-select">' + STATUSES.map(function (s) { return '<option value="' + s + '"' + (s === 'order_received' ? ' selected' : '') + '>' + s.replace(/_/g, ' ') + '</option>'; }).join('') + '</select></div>' +
          '<div class="hba-field"><label>Payment Status</label><select id="coPayStatus" class="hba-select">' + PAY_STATUSES.map(function (s) { return '<option value="' + s + '"' + (s === 'paid' ? ' selected' : '') + '>' + s + '</option>'; }).join('') + '</select></div>' +
          '<div class="hba-form-full" style="border-top:1px solid var(--border);padding-top:12px;">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;"><strong style="font-size:0.9rem;">Order Items</strong><button type="button" id="coAddItem" class="hba-btn hba-btn-sm">+ Add Item</button></div>' +
            '<div id="coItemsWrap" style="display:flex;flex-direction:column;gap:10px;"></div>' +
          '</div>' +
          '<div class="hba-field"><label>Packing (₹)</label><input id="coPacking" type="number" min="0" step="0.01" class="hba-input" value="0" /></div>' +
          '<div class="hba-field"><label>Shipping (₹)</label><input id="coShipping" type="number" min="0" step="0.01" class="hba-input" value="0" /></div>' +
          '<div class="hba-field"><label>Discount (₹)</label><input id="coDiscount" type="number" min="0" step="0.01" class="hba-input" value="0" /></div>' +
          '<div class="hba-field"><label>Order Notes (optional)</label><input id="coNotes" class="hba-input" placeholder="Special instructions" /></div>' +
          '<div class="hba-form-full" style="background:#fcfaf5;border:1px solid var(--border);border-radius:12px;padding:12px;">' +
            '<div style="display:flex;justify-content:space-between;font-size:0.86rem;"><span>Items Subtotal</span><strong id="coSub">₹0</strong></div>' +
            '<div style="display:flex;justify-content:space-between;font-size:1.05rem;margin-top:4px;"><strong>Grand Total</strong><strong id="coTot" style="color:#1f6e43;">₹0</strong></div>' +
            '<div id="coWords" class="hba-muted-sm" style="margin-top:4px;">Zero Rupees Only</div>' +
          '</div>' +
          '<label class="hba-form-full" style="display:flex;align-items:center;gap:8px;font-size:0.84rem;font-weight:700;"><input type="checkbox" id="coDeductStock" /> Deduct inventory stock for linked catalog products</label>' +
          '<label class="hba-form-full" style="display:flex;align-items:center;gap:8px;font-size:0.84rem;font-weight:700;"><input type="checkbox" id="coSendEmail" checked /> Send automatic email (with Google Sign-in tracking link) &amp; Telegram alert</label>' +
          '<div class="hba-form-full"><button type="submit" id="coSubmitBtn" class="hba-btn hba-btn-honey">Create Order</button></div>' +
        '</form>'
    });

    function recalcTotals() {
      var sub = draftItems.reduce(function (s, it) { return s + (Math.max(0, Number(it.quantity) || 0) * Math.max(0, Number(it.unit_price) || 0)); }, 0);
      var pack = Math.max(0, Number(document.getElementById('coPacking').value) || 0);
      var ship = Math.max(0, Number(document.getElementById('coShipping').value) || 0);
      var disc = Math.min(sub, Math.max(0, Number(document.getElementById('coDiscount').value) || 0));
      var tot = Math.max(0, sub - disc + pack + ship);
      document.getElementById('coSub').textContent = A.fmtINR(sub);
      document.getElementById('coTot').textContent = A.fmtINR(tot);
      document.getElementById('coWords').textContent = numberToIndianWords(tot);
    }

    function renderItems() {
      var wrap = document.getElementById('coItemsWrap');
      wrap.innerHTML = draftItems.map(function (it, idx) {
        return '<div style="border:1px solid var(--border);border-radius:10px;padding:10px;background:#fff;display:grid;grid-template-columns:1fr 74px 96px auto;gap:8px;align-items:end;">' +
          '<div style="grid-column:1 / -1;"><label style="font-size:0.72rem;font-weight:700;color:#666;">Quick-pick catalog product (optional)</label><select class="hba-select" data-co-pick="' + idx + '">' + prodOpts + '</select></div>' +
          '<div><label style="font-size:0.72rem;font-weight:700;color:#666;">Product / Item Name *</label><input class="hba-input" data-co-name="' + idx + '" value="' + A.esc(it.name) + '" placeholder="e.g. A6 Fruits coloring book + Crayons" required /></div>' +
          '<div><label style="font-size:0.72rem;font-weight:700;color:#666;">Qty *</label><input type="number" min="1" max="500" class="hba-input" data-co-qty="' + idx + '" value="' + A.esc(it.quantity) + '" required /></div>' +
          '<div><label style="font-size:0.72rem;font-weight:700;color:#666;">Price (₹) *</label><input type="number" min="0" step="0.01" class="hba-input" data-co-price="' + idx + '" value="' + A.esc(it.unit_price) + '" required /></div>' +
          (draftItems.length > 1 ? '<button type="button" class="hba-btn hba-btn-sm" data-co-rem="' + idx + '" aria-label="Remove item">✕</button>' : '<span></span>') +
          '<div style="grid-column:1 / -1;display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
            '<input class="hba-input" data-co-child="' + idx + '" value="' + A.esc(it.child_name) + '" placeholder="Child name (optional)" />' +
            '<select class="hba-select" data-co-ed="' + idx + '"><option value="standard"' + (it.product_type !== 'customized' ? ' selected' : '') + '>Standard</option><option value="customized"' + (it.product_type === 'customized' ? ' selected' : '') + '>Customized</option></select>' +
          '</div>' +
        '</div>';
      }).join('');

      wrap.querySelectorAll('[data-co-pick]').forEach(function (sel) {
        var idx = Number(sel.getAttribute('data-co-pick'));
        sel.value = draftItems[idx].product_id || '';
        sel.addEventListener('change', function () {
          var opt = sel.options[sel.selectedIndex];
          draftItems[idx].product_id = sel.value;
          if (sel.value && opt) {
            draftItems[idx].name = opt.getAttribute('data-name') || '';
            draftItems[idx].item_kind = opt.getAttribute('data-cat') || 'custom';
            draftItems[idx].unit_price = Number(opt.getAttribute('data-price') || 0);
            renderItems();
            recalcTotals();
          }
        });
      });
      wrap.querySelectorAll('[data-co-name]').forEach(function (el) { el.addEventListener('input', function () { draftItems[Number(el.getAttribute('data-co-name'))].name = el.value; }); });
      wrap.querySelectorAll('[data-co-qty]').forEach(function (el) { el.addEventListener('input', function () { draftItems[Number(el.getAttribute('data-co-qty'))].quantity = parseInt(el.value, 10) || 1; recalcTotals(); }); });
      wrap.querySelectorAll('[data-co-price]').forEach(function (el) { el.addEventListener('input', function () { draftItems[Number(el.getAttribute('data-co-price'))].unit_price = Number(el.value) || 0; recalcTotals(); }); });
      wrap.querySelectorAll('[data-co-child]').forEach(function (el) { el.addEventListener('input', function () { draftItems[Number(el.getAttribute('data-co-child'))].child_name = el.value; }); });
      wrap.querySelectorAll('[data-co-ed]').forEach(function (el) { el.addEventListener('change', function () { draftItems[Number(el.getAttribute('data-co-ed'))].product_type = el.value; }); });
      wrap.querySelectorAll('[data-co-rem]').forEach(function (el) { el.addEventListener('click', function () { draftItems.splice(Number(el.getAttribute('data-co-rem')), 1); renderItems(); recalcTotals(); }); });
    }

    renderItems();
    recalcTotals();
    document.getElementById('coAddItem').addEventListener('click', function () {
      draftItems.push({ product_id: '', name: '', item_kind: 'custom', product_type: 'standard', age_band: '', child_name: '', quantity: 1, unit_price: 0 });
      renderItems();
    });
    ['coPacking', 'coShipping', 'coDiscount'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', recalcTotals);
    });

    document.getElementById('coForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (_inFlight.createOrder) return;
      var btn = document.getElementById('coSubmitBtn');
      var cName = document.getElementById('coName').value.trim();
      var cPhone = document.getElementById('coPhone').value.trim();
      var cEmail = document.getElementById('coEmail').value.trim();
      var cAddr = document.getElementById('coAddr').value.trim();
      var phoneDigits = cPhone.replace(/[^0-9]/g, '');
      if (phoneDigits.length === 12 && phoneDigits.indexOf('91') === 0) phoneDigits = phoneDigits.slice(2);
      else if (phoneDigits.length === 14 && phoneDigits.indexOf('0091') === 0) phoneDigits = phoneDigits.slice(4);
      else if (phoneDigits.length === 11 && phoneDigits.indexOf('0') === 0) phoneDigits = phoneDigits.slice(1);
      if (!cName) { A.toast('Customer name is required.', 'err'); return; }
      if (phoneDigits.length < 10 || phoneDigits.length > 15) { A.toast('Valid 10-digit mobile number is required.', 'err'); return; }
      if (!cEmail || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cEmail)) { A.toast('Valid customer Gmail / email is required.', 'err'); return; }
      if (!cAddr) { A.toast('Billing address is required.', 'err'); return; }
      var cleanItems = draftItems.map(function (it) {
        return {
          product_id: it.product_id || null,
          name: String(it.name || '').trim(),
          item_kind: it.item_kind || 'custom',
          product_type: it.product_type || 'standard',
          child_name: String(it.child_name || '').trim() || null,
          quantity: Number(it.quantity),
          unit_price: Number(it.unit_price)
        };
      });
      if (!cleanItems.length || cleanItems.some(function (it) { return !it.name; })) {
        A.toast('Each order item must have a product name.', 'err'); return;
      }
      if (cleanItems.some(function (it) { return !Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > 500; })) {
        A.toast('Item quantity must be between 1 and 500.', 'err'); return;
      }
      if (cleanItems.some(function (it) { return !Number.isFinite(it.unit_price) || it.unit_price < 0; })) {
        A.toast('Item unit price must be 0 or greater.', 'err'); return;
      }

      _inFlight.createOrder = true;
      btn.disabled = true; btn.textContent = 'Creating…';
      try {
        var payload = {
          order_source: document.getElementById('coSource').value,
          payment_method: document.getElementById('coPayMethod').value,
          customer_name: cName,
          customer_phone: cPhone,
          customer_email: cEmail,
          billing_address: cAddr,
          order_status: document.getElementById('coStatus').value,
          payment_status: document.getElementById('coPayStatus').value,
          packing_amount: Number(document.getElementById('coPacking').value) || 0,
          shipping_amount: Number(document.getElementById('coShipping').value) || 0,
          manual_discount: Number(document.getElementById('coDiscount').value) || 0,
          deduct_stock: Boolean(document.getElementById('coDeductStock') && document.getElementById('coDeductStock').checked),
          customer_notes: document.getElementById('coNotes').value.trim() || null,
          items: cleanItems
        };

        var res = await A.client().rpc('admin_create_manual_order', { p_payload: payload });
        if (res.error || !res.data || !res.data.order_number) {
          A.toast((res.error && res.error.message) || 'Could not create order.', 'err');
          return;
        }

        var created = res.data;
        var emailWarn = '';
        if (document.getElementById('coSendEmail').checked) {
          try {
            var cfg = global.HBL_CONFIG || {};
            var sess = global.HBLAuth ? await global.HBLAuth.getSession() : null;
            var authTok = (sess && sess.access_token) || cfg.SUPABASE_ANON_KEY;
            var fnRes = await fetch(cfg.SUPABASE_URL + '/functions/v1/order-notifications', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                apikey: cfg.SUPABASE_ANON_KEY,
                Authorization: 'Bearer ' + authTok
              },
              body: JSON.stringify({
                order_number: created.order_number,
                idempotency_key: created.idempotency_key
              })
            });
            if (!fnRes.ok) {
              emailWarn = 'Notification service returned HTTP ' + fnRes.status + '. Please retry from the order drawer.';
            }
          } catch (fnErr) {
            emailWarn = 'Could not reach notification service. Please retry from the order drawer.';
          }
        }

        A.closeDrawer();
        if (emailWarn) {
          A.toast('Order ' + created.order_number + ' created, but email/Telegram failed: ' + emailWarn, 'err');
        } else {
          A.toast(
            'Order ' + created.order_number + ' created! ' +
            (created.account_exists ? 'Linked to existing Google account.' : 'Tracking sign-in email queued.'),
            'ok'
          );
        }
        await loadOrders();
        openOrderDrawer(created.order_id);
      } finally {
        _inFlight.createOrder = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Create Order'; }
      }
    });
  }

  async function openOrderDrawer(id) {
    var o = state.orders.find(function (x) { return x.id === id; });
    if (!o) return;
    _activeDrawerOrderId = o.id;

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
          (o.billing_address ? '<div style="grid-column:1/-1;"><dt>Billing / Delivery Address</dt><dd style="white-space:pre-line;">' + A.esc(o.billing_address) + '</dd></div>' : '') +
          ((Number(o.combo_discount || 0) > 0 || Number(o.coupon_discount || 0) > 0 || Number(o.manual_discount || 0) > 0 || Number(o.points_discount || 0) > 0 || Number(o.packing_amount || 0) > 0 || Number(o.shipping_amount || 0) > 0)
            ? '<div style="grid-column:1/-1;"><dt>Pricing Breakdown</dt><dd>Subtotal ' + A.fmtINR(o.subtotal_amount || o.total_amount) +
              (Number(o.combo_discount || 0) > 0 ? ' · Combo (−' + A.fmtINR(o.combo_discount) + ')' : '') +
              (Number(o.coupon_discount || 0) > 0 ? ' · Coupon ' + A.esc(o.coupon_code || '') + ' (−' + A.fmtINR(o.coupon_discount) + ')' : '') +
              (Number(o.manual_discount || 0) > 0 ? ' · Discount (−' + A.fmtINR(o.manual_discount) + ')' : '') +
              (Number(o.points_discount || 0) > 0 ? ' · Bee Points ' + Number(o.points_redeemed || 0) + ' pts (−' + A.fmtINR(o.points_discount) + ')' : '') +
              (Number(o.packing_amount || 0) > 0 ? ' · Packing (+' + A.fmtINR(o.packing_amount) + ')' : '') +
              (Number(o.shipping_amount || 0) > 0 ? ' · Shipping (+' + A.fmtINR(o.shipping_amount) + ')' : '') +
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
      if (_inFlight.updateOrder) return;
      var saveBtn = ev.target.querySelector('button[type="submit"]');
      var nextSt = document.getElementById('odStatus').value;
      var nextPay = document.getElementById('odPay').value;
      var statusNote = document.getElementById('odStatusNote').value.trim() || null;
      _inFlight.updateOrder = true;
      if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving…'; }
      try {
        if (nextSt === 'cancelled' && o.order_status !== 'cancelled') {
          var ok = await A.confirm({ title: 'Cancel ' + o.order_number + '?', message: 'Cancelling restores deducted variant/product stock and refunds redeemed Bee Points automatically.', confirmText: 'Cancel Order' });
          if (!ok) return;
        } else if (nextSt === 'refunded' && o.order_status !== 'refunded') {
          var okRef = await A.confirm({ title: 'Mark ' + o.order_number + ' as Refunded?', message: 'Refunding restores deducted stock, reverses awarded Bee Points, and updates revenue reports.', confirmText: 'Mark Refunded' });
          if (!okRef) return;
        }
        var rawTrackUrl = document.getElementById('odTrackUrl').value.trim();
        if (rawTrackUrl && !/^https?:\/\//i.test(rawTrackUrl)) {
          A.toast('Tracking link must start with https:// or http://', 'err');
          return;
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
        var metaErr = '';
        if (estDisp !== (o.estimated_dispatch_date || null) || cancelRsn !== (o.cancellation_reason || null)) {
          var metaRes = await A.client().rpc('admin_update_order_dispatch_meta', {
            p_order_id: o.id,
            p_estimated_dispatch_date: estDisp,
            p_cancellation_reason: cancelRsn
          });
          if (metaRes.error) {
            metaErr = metaRes.error.message || 'Unknown error';
          }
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
        if (metaErr) {
          A.toast('Order saved, but dispatch/cancellation details failed: ' + metaErr, 'err');
        } else {
          A.toast('Order updated', 'ok');
        }
        A.refreshNotifications();
        await loadOrders();
        openOrderDrawer(o.id);
      } finally {
        _inFlight.updateOrder = false;
        if (saveBtn && saveBtn.isConnected) { saveBtn.disabled = false; saveBtn.textContent = 'Save Changes'; }
      }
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
        if (_inFlight.saveExpenses) return;
        var expBtn = ev.target.querySelector('button[type="submit"]');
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
        _inFlight.saveExpenses = true;
        if (expBtn) expBtn.disabled = true;
        try {
          var eRes = await A.client().from('order_expenses').upsert(payload, { onConflict: 'order_id' });
          if (eRes.error) { A.toast(eRes.error.message, 'err'); return; }
          A.toast('Private order costs saved!', 'ok');
          await loadOrders();
          openOrderDrawer(o.id);
        } finally {
          _inFlight.saveExpenses = false;
          if (expBtn && expBtn.isConnected) expBtn.disabled = false;
        }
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
    if (_activeDrawerOrderId !== o.id) return;
    var hEl = document.getElementById('odHistory');
    if (!hEl) return;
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
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; state.selectedIds = {}; state.page = 1; renderTable(); }, 180));

    document.getElementById('ordPayFilter').addEventListener('change', function (e) { state.payFilter = e.target.value; state.selectedIds = {}; state.page = 1; renderTable(); });
    document.getElementById('ordProductFilter').addEventListener('change', function (e) { state.productFilter = e.target.value; state.selectedIds = {}; state.page = 1; renderTable(); });
    document.getElementById('ordDateFrom').addEventListener('change', function (e) { state.dateFrom = e.target.value; state.selectedIds = {}; state.page = 1; renderTable(); });
    document.getElementById('ordDateTo').addEventListener('change', function (e) { state.dateTo = e.target.value; state.selectedIds = {}; state.page = 1; renderTable(); });
    document.getElementById('ordClearFilters').addEventListener('click', function () {
      state.payFilter = 'all'; state.productFilter = 'all'; state.dateFrom = ''; state.dateTo = ''; state.search = ''; state.selectedIds = {}; state.page = 1;
      document.getElementById('ordPayFilter').value = 'all';
      document.getElementById('ordProductFilter').value = 'all';
      document.getElementById('ordDateFrom').value = '';
      document.getElementById('ordDateTo').value = '';
      if (searchEl) searchEl.value = '';
      renderTable();
    });
    document.getElementById('ordBulkStatus').addEventListener('change', refreshBulkBtn);
    document.getElementById('ordBulkApplyBtn').addEventListener('click', async function () {
      if (_inFlight.bulkStatus) return;
      var bulkBtn = document.getElementById('ordBulkApplyBtn');
      var ids = selectedOrderIds();
      var nextSt = document.getElementById('ordBulkStatus').value;
      if (!ids.length || !nextSt) return;
      _inFlight.bulkStatus = true;
      if (bulkBtn) bulkBtn.disabled = true;
      try {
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
        await loadOrders();
      } finally {
        _inFlight.bulkStatus = false;
        refreshBulkBtn();
      }
    });
    document.getElementById('ordExportBtn').addEventListener('click', function () {
      A.csvExport('honeybee-orders.csv',
        ['Order #', 'Date', 'Customer', 'Phone', 'Email', 'Status', 'Payment', 'Total INR', 'Source', 'Notes'],
        filteredOrders().map(function (o) { return [o.order_number, o.created_at, o.customer_name, o.customer_phone, o.customer_email, o.order_status, o.payment_status, o.total_amount, o.traffic_source, o.customer_notes]; })
      );
    });
    var createBtn = document.getElementById('ordCreateBtn');
    if (createBtn) createBtn.addEventListener('click', openCreateOrderDrawer);
    loadOrders();
  });
})(window);
