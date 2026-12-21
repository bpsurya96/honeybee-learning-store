/* HoneyBee Learning Admin — Orders (/admin/orders) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var PAGE_SIZE = 15;
  var STATUSES = ['placed', 'confirmed', 'in_progress', 'ready_to_ship', 'shipped', 'delivered', 'cancelled'];
  var state = {
    orders: [],
    tab: 'all',
    payFilter: 'all',
    dateFrom: '',
    dateTo: '',
    search: '',
    page: 1
  };

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['all', 'placed', 'active', 'delivered', 'cancelled'].indexOf(h) !== -1 ? h : 'all';
    document.querySelectorAll('[data-ord-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-ord-tab') === state.tab);
    });
    state.page = 1;
    renderTable();
  }

  async function loadOrders() {
    var res = await A.client()
      .from('orders')
      .select('*, order_items(*)')
      .order('created_at', { ascending: false })
      .limit(500);
    if (res.error) {
      document.getElementById('ordTable').innerHTML = '<div class="hba-alert err" style="margin:16px;">Could not load orders: ' + A.esc(res.error.message) + '</div>';
      return;
    }
    state.orders = res.data || [];
    renderStats();
    renderTable();
  }

  function renderStats() {
    var pending = state.orders.filter(function (o) { return o.status === 'placed'; }).length;
    var active = state.orders.filter(function (o) { return ['confirmed', 'in_progress', 'ready_to_ship', 'shipped'].indexOf(o.status) !== -1; }).length;
    var delivered = state.orders.filter(function (o) { return o.status === 'delivered'; }).length;
    var cancelled = state.orders.filter(function (o) { return o.status === 'cancelled'; }).length;
    var rev = state.orders.filter(function (o) { return o.status !== 'cancelled'; }).reduce(function (s, o) { return s + Number(o.total_inr || 0); }, 0);

    document.getElementById('ordStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">All Orders</div><div class="hba-kpi-val">' + A.fmtNum(state.orders.length) + '</div></div>' +
      '<div class="hba-kpi ' + (pending > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">Pending</div><div class="hba-kpi-val">' + A.fmtNum(pending) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Processing / Shipped</div><div class="hba-kpi-val">' + A.fmtNum(active) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Completed</div><div class="hba-kpi-val">' + A.fmtNum(delivered) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Cancelled</div><div class="hba-kpi-val">' + A.fmtNum(cancelled) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Active Order Value</div><div class="hba-kpi-val">' + A.fmtINR(rev) + '</div></div>';
  }

  function filteredOrders() {
    var q = state.search.toLowerCase().trim();
    return state.orders.filter(function (o) {
      if (state.tab === 'placed' && o.status !== 'placed') return false;
      if (state.tab === 'active' && ['confirmed', 'in_progress', 'ready_to_ship', 'shipped'].indexOf(o.status) === -1) return false;
      if (state.tab === 'delivered' && o.status !== 'delivered') return false;
      if (state.tab === 'cancelled' && o.status !== 'cancelled') return false;
      if (state.payFilter !== 'all' && o.payment_status !== state.payFilter) return false;
      if (state.dateFrom && o.created_at.slice(0, 10) < state.dateFrom) return false;
      if (state.dateTo && o.created_at.slice(0, 10) > state.dateTo) return false;
      if (q) {
        var hay = [o.order_ref, o.customer_name, o.customer_mobile, o.customer_email, o.tracking_number].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function renderTable() {
    var rows = filteredOrders();
    var wrap = document.getElementById('ordTable');
    var pager = document.getElementById('ordPager');

    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No orders match these filters</strong>Try clearing your filters or switching tabs.</div>';
      pager.style.display = 'none';
      return;
    }

    var slice = rows.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Order</th><th>Customer</th><th>Items</th><th>Status</th><th>Payment</th><th>Total</th><th>Action</th>' +
    '</tr></thead><tbody>' +
    slice.map(function (o) {
      var itemCount = (o.order_items || []).reduce(function (s, i) { return s + Number(i.quantity || 1); }, 0);
      var hasPhoto = (o.order_items || []).some(function (i) { return Boolean(i.child_photo_path); });
      return '<tr>' +
        '<td><div class="hba-cell-main">' + A.esc(o.order_ref) + '</div><div class="hba-cell-sub">' + A.fmtDateTime(o.created_at) + '</div></td>' +
        '<td><div>' + A.esc(o.customer_name) + '</div><div class="hba-cell-sub">' + A.esc(o.customer_mobile) + '</div></td>' +
        '<td>' + itemCount + ' item' + (itemCount === 1 ? '' : 's') + (hasPhoto ? ' <span class="hba-badge purple">Photo</span>' : '') + '<div class="hba-cell-sub">' + A.esc(o.traffic_source || 'Direct') + '</div></td>' +
        '<td>' + A.statusBadge(o.status) + '</td>' +
        '<td>' + A.statusBadge(o.payment_status) + '</td>' +
        '<td><strong>' + A.fmtINR(o.total_inr) + '</strong></td>' +
        '<td><button type="button" class="hba-btn hba-btn-sm" data-open-ord="' + A.esc(o.id) + '">Details</button></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-open-ord]').forEach(function (btn) {
      btn.addEventListener('click', function () { openOrderDrawer(btn.getAttribute('data-open-ord')); });
    });

    var totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (rows.length <= PAGE_SIZE) { pager.style.display = 'none'; return; }
    pager.style.display = 'flex';
    pager.innerHTML = '<span>Showing ' + ((state.page - 1) * PAGE_SIZE + 1) + '–' + Math.min(state.page * PAGE_SIZE, rows.length) + ' of ' + rows.length + '</span>' +
      '<div class="hba-pagination-btns">' +
        '<button type="button" class="hba-btn hba-btn-sm" id="ordPrev" ' + (state.page <= 1 ? 'disabled' : '') + '>Prev</button>' +
        '<button type="button" class="hba-btn hba-btn-sm" id="ordNext" ' + (state.page >= totalPages ? 'disabled' : '') + '>Next</button>' +
      '</div>';
    document.getElementById('ordPrev').onclick = function () { if (state.page > 1) { state.page--; renderTable(); } };
    document.getElementById('ordNext').onclick = function () { if (state.page < totalPages) { state.page++; renderTable(); } };
  }

  async function openOrderDrawer(id) {
    var o = state.orders.find(function (x) { return x.id === id; });
    if (!o) return;

    var statusOpts = STATUSES.map(function (st) {
      return '<option value="' + st + '"' + (o.status === st ? ' selected' : '') + '>' + st.replace(/_/g, ' ') + '</option>';
    }).join('');
    var payOpts = ['pending_manual', 'paid', 'refunded'].map(function (pt) {
      return '<option value="' + pt + '"' + (o.payment_status === pt ? ' selected' : '') + '>' + pt.replace(/_/g, ' ') + '</option>';
    }).join('');

    var itemsHtml = (o.order_items || []).map(function (it) {
      var meta = it.age_band ? (it.age_band.replace('-', '–') + ' yrs · ' + it.book_type) : String(it.item_kind || '').replace(/_/g, ' ');
      return '<div class="hba-list-row">' +
        '<div><strong>' + A.esc(it.title) + '</strong> × ' + A.fmtNum(it.quantity) +
          '<div class="hba-cell-sub">' + A.esc(meta) + (it.child_name ? ' · Child: <strong>' + A.esc(it.child_name) + '</strong>' : '') + '</div>' +
          (it.personalization_notes ? '<div class="hba-cell-sub">Note: ' + A.esc(it.personalization_notes) + '</div>' : '') +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          (it.child_photo_path ? '<button type="button" class="hba-btn hba-btn-sm" data-view-photo="' + A.esc(it.child_photo_path) + '">Private Photo</button>' : '') +
          '<strong>' + A.fmtINR(it.line_total_inr) + '</strong>' +
        '</div>' +
      '</div>';
    }).join('');

    A.openDrawer({
      title: o.order_ref,
      subtitle: A.fmtDateTime(o.created_at) + ' · ' + A.fmtINR(o.total_inr),
      bodyHtml:
        '<dl class="hba-kv-grid">' +
          '<div><dt>Customer</dt><dd>' + A.esc(o.customer_name) + '</dd></div>' +
          '<div><dt>Mobile</dt><dd><a href="https://wa.me/91' + A.esc(o.customer_mobile) + '" target="_blank" rel="noopener">' + A.esc(o.customer_mobile) + '</a></dd></div>' +
          '<div style="grid-column:1/-1;"><dt>Email</dt><dd>' + A.esc(o.customer_email) + '</dd></div>' +
          '<div style="grid-column:1/-1;"><dt>Delivery Address</dt><dd>' + A.esc([o.delivery_address, o.delivery_city, o.delivery_state, o.delivery_pincode].filter(Boolean).join(', ') || '—') + '</dd></div>' +
          '<div><dt>Email Notice</dt><dd>' + A.statusBadge(o.email_status) + '</dd></div>' +
          '<div><dt>Source</dt><dd>' + A.esc(o.traffic_source || 'Direct') + (o.utm_campaign ? ' (' + A.esc(o.utm_campaign) + ')' : '') + '</dd></div>' +
        '</dl>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Order Items</h3>' +
        '<div style="margin-bottom:16px;">' + itemsHtml + '</div>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Order Status</h3>' +
        '<form id="ordStatusForm" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;">' +
          '<select id="odStatus" class="hba-select">' + statusOpts + '</select>' +
          '<input id="odStatusNote" class="hba-input" style="flex:1;min-width:160px;" placeholder="Status note (audit trail)" />' +
          '<button type="submit" class="hba-btn hba-btn-primary">Update Status</button>' +
        '</form>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Payment &amp; Fulfilment Details</h3>' +
        '<form id="ordDetailsForm" class="hba-form-grid" style="margin-bottom:16px;">' +
          '<div class="hba-field"><label>Payment Status</label><select id="odPay" class="hba-select">' + payOpts + '</select></div>' +
          '<div class="hba-field"><label>Courier Name</label><input id="odCourier" class="hba-input" value="' + A.esc(o.courier_name || '') + '" placeholder="e.g. DTDC, India Post" /></div>' +
          '<div class="hba-field"><label>Tracking Number</label><input id="odTrackNo" class="hba-input" value="' + A.esc(o.tracking_number || '') + '" /></div>' +
          '<div class="hba-field"><label>Tracking URL</label><input type="url" id="odTrackUrl" class="hba-input" value="' + A.esc(o.tracking_url || '') + '" /></div>' +
          '<div class="hba-field hba-form-full"><label>Internal Notes</label><textarea id="odNotes" class="hba-textarea">' + A.esc(o.notes || '') + '</textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Fulfilment Details</button></div>' +
        '</form>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Audit Trail</h3>' +
        '<div id="odHistory" class="hba-timeline"><p class="hba-muted-sm">Loading history…</p></div>'
    });

    // Private signed URL photo view
    document.getElementById('hbaDrawerBody').querySelectorAll('[data-view-photo]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var path = btn.getAttribute('data-view-photo');
        var s = await A.client().storage.from('child-photos').createSignedUrl(path, 300);
        if (s.error || !s.data || !s.data.signedUrl) {
          A.toast('Could not open photo: ' + ((s.error && s.error.message) || 'Unavailable'), 'err');
          return;
        }
        global.open(s.data.signedUrl, '_blank', 'noopener,noreferrer');
      });
    });

    document.getElementById('ordStatusForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var nextSt = document.getElementById('odStatus').value;
      var note = document.getElementById('odStatusNote').value.trim();
      if (nextSt === 'cancelled' && o.status !== 'cancelled') {
        var ok = await A.confirm({ title: 'Cancel order ' + o.order_ref + '?', message: 'Cancelling this order automatically restores variant stock quantities.', confirmText: 'Cancel Order' });
        if (!ok) return;
      }
      var res = await A.client().rpc('admin_update_order_status', { p_order_id: o.id, p_new_status: nextSt, p_note: note || null });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.toast('Order status updated to ' + nextSt.replace(/_/g, ' '), 'ok');
      A.refreshNotifications();
      await loadOrders();
      openOrderDrawer(o.id);
    });

    document.getElementById('ordDetailsForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var res = await A.client().rpc('admin_update_order_details', {
        p_order_id: o.id,
        p_payment_status: document.getElementById('odPay').value,
        p_courier_name: document.getElementById('odCourier').value,
        p_tracking_number: document.getElementById('odTrackNo').value,
        p_tracking_url: document.getElementById('odTrackUrl').value,
        p_notes: document.getElementById('odNotes').value
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.toast('Fulfilment details saved', 'ok');
      await loadOrders();
      openOrderDrawer(o.id);
    });

    var hRes = await A.client().from('order_status_history').select('*').eq('order_id', o.id).order('changed_at', { ascending: false });
    var hEl = document.getElementById('odHistory');
    var hList = (!hRes.error && hRes.data) ? hRes.data : [];
    hEl.innerHTML = hList.length
      ? hList.map(function (h) {
          var title = h.old_status && h.old_status !== h.new_status ? (h.old_status + ' → ' + h.new_status) : h.new_status;
          return '<div class="hba-timeline-item"><strong>' + A.esc(String(title).replace(/_/g, ' ')) + '</strong>' + (h.note ? ' · ' + A.esc(h.note) : '') +
            '<small>' + A.fmtDateTime(h.changed_at) + ' · ' + A.esc(h.changed_by || '') + '</small></div>';
        }).join('')
      : '<p class="hba-muted-sm">No status changes recorded yet.</p>';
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
    document.getElementById('ordDateFrom').addEventListener('change', function (e) { state.dateFrom = e.target.value; state.page = 1; renderTable(); });
    document.getElementById('ordDateTo').addEventListener('change', function (e) { state.dateTo = e.target.value; state.page = 1; renderTable(); });
    document.getElementById('ordClearFilters').addEventListener('click', function () {
      state.payFilter = 'all'; state.dateFrom = ''; state.dateTo = ''; state.search = ''; state.page = 1;
      document.getElementById('ordPayFilter').value = 'all';
      document.getElementById('ordDateFrom').value = '';
      document.getElementById('ordDateTo').value = '';
      if (searchEl) searchEl.value = '';
      renderTable();
    });
    document.getElementById('ordExportBtn').addEventListener('click', function () {
      var rows = filteredOrders();
      A.csvExport('honeybee-orders.csv',
        ['Order Ref', 'Date', 'Customer', 'Mobile', 'Email', 'Status', 'Payment', 'Total INR', 'Courier', 'Tracking', 'Source'],
        rows.map(function (o) { return [o.order_ref, o.created_at, o.customer_name, o.customer_mobile, o.customer_email, o.status, o.payment_status, o.total_inr, o.courier_name, o.tracking_number, o.traffic_source]; })
      );
    });

    loadOrders();
  });
})(window);
