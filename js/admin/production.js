/* HoneyBee Learning Admin — Production Management (/admin/production)
   Strictly separates Production Stage from Payment Status with full audit history. */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var STAGES = [
    ['awaiting', 'Awaiting Production'],
    ['in_production', 'In Production'],
    ['quality_check', 'Quality Check'],
    ['packing', 'Packing'],
    ['completed', 'Completed'],
    ['on_hold', 'On Hold']
  ];
  var state = { orders: [], tab: 'awaiting', staff: 'all', search: '', error: '' };
  var _inFlight = { load: false, save: false };
  var _activeOrderId = null;

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    var allowed = ['awaiting', 'in_production', 'quality_check', 'packing', 'completed', 'on_hold', 'all'];
    state.tab = allowed.indexOf(h) !== -1 ? h : 'awaiting';
    document.querySelectorAll('[data-prod-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-prod-tab') === state.tab);
    });
    renderTable();
  }

  async function loadQueue() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    var refreshBtn = document.getElementById('prodRefreshBtn');
    if (refreshBtn) { refreshBtn.disabled = true; refreshBtn.textContent = 'Refreshing…'; }
    try {
      var res = await A.client()
        .from('orders')
        .select('id, order_number, customer_name, order_status, payment_status, production_stage, production_assigned_to, production_started_at, production_completed_at, estimated_completion_date, production_notes, created_at, order_items(product_name_snapshot, product_type, age_band, child_name, quantity)')
        .not('order_status', 'in', '(cancelled,refunded)')
        .order('created_at', { ascending: true })
        .limit(500);

      if (res.error) {
        state.error = res.error.message || 'Unknown error';
        state.orders = [];
        document.getElementById('prodStats').innerHTML = '';
        renderTable();
        return;
      }
      state.error = '';
      state.orders = (res.data || []).sort(function (a, b) {
        return String(a.created_at || '').localeCompare(String(b.created_at || ''));
      });
      populateStaffFilter();
      renderStats();
      renderTable();
      A.warnIfTruncated('prodStats', state.orders.length, 500, 'active production orders');
    } finally {
      _inFlight.load = false;
      if (refreshBtn) { refreshBtn.disabled = false; refreshBtn.textContent = 'Refresh'; }
    }
  }

  function populateStaffFilter() {
    var set = {};
    state.orders.forEach(function (o) { if (o.production_assigned_to) set[o.production_assigned_to] = true; });
    var sel = document.getElementById('prodStaffFilter');
    var cur = sel.value;
    sel.innerHTML = '<option value="all">All Staff</option>' + Object.keys(set).sort().map(function (s) {
      return '<option value="' + A.esc(s) + '"' + (s === cur ? ' selected' : '') + '>' + A.esc(s) + '</option>';
    }).join('');
  }

  function renderStats() {
    var cnt = function (st) { return state.orders.filter(function (o) { return (o.production_stage || 'awaiting') === st; }).length; };
    document.getElementById('prodStats').innerHTML =
      '<div class="hba-kpi is-warn"><div class="hba-kpi-label">Awaiting</div><div class="hba-kpi-val">' + cnt('awaiting') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">In Production</div><div class="hba-kpi-val">' + cnt('in_production') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Quality Check</div><div class="hba-kpi-val">' + cnt('quality_check') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Packing</div><div class="hba-kpi-val">' + cnt('packing') + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Completed</div><div class="hba-kpi-val">' + cnt('completed') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">On Hold</div><div class="hba-kpi-val">' + cnt('on_hold') + '</div></div>';
  }

  function renderTable() {
    var q = state.search.toLowerCase().trim();
    var rows = state.orders.filter(function (o) {
      var st = o.production_stage || 'awaiting';
      if (state.tab !== 'all' && st !== state.tab) return false;
      if (state.staff !== 'all' && (o.production_assigned_to || '') !== state.staff) return false;
      if (q) {
        var names = (o.order_items || []).map(function (i) { return (i.product_name_snapshot || '') + ' ' + (i.child_name || ''); }).join(' ');
        if ([o.order_number, o.customer_name, o.production_assigned_to || '', names].join(' ').toLowerCase().indexOf(q) === -1) return false;
      }
      return true;
    });

    var wrap = document.getElementById('prodTable');
    if (state.error) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Apply migration <code>20261225000007_phase3_orders_and_production.sql</code> to enable production columns. (' + A.esc(state.error) + ') <button type="button" id="prodRetryBtn" class="hba-btn hba-btn-sm" style="margin-left:8px;">Retry</button></div>';
      var retryBtn = document.getElementById('prodRetryBtn');
      if (retryBtn) retryBtn.onclick = loadQueue;
      return;
    }
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No orders in this stage</strong></div>';
      return;
    }

    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Order #</th><th>Items / Custom</th><th>Stage</th><th>Payment (Separate)</th><th>Assigned</th><th>Est. Done</th><th>Action</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (o) {
      var itemsTxt = (o.order_items || []).map(function (it) {
        return it.product_name_snapshot + ' ×' + it.quantity + (it.child_name ? ' (' + it.child_name + ')' : '');
      }).join(', ');
      return '<tr>' +
        '<td><div class="hba-cell-main">' + A.esc(o.order_number) + '</div><div class="hba-cell-sub">' + A.esc(o.customer_name) + ' · ' + A.fmtDate(o.created_at) + '</div></td>' +
        '<td style="max-width:260px;"><div class="hba-cell-sub">' + A.esc(itemsTxt || '—') + '</div></td>' +
        '<td>' + A.statusBadge(o.production_stage || 'awaiting') + '</td>' +
        '<td>' + A.statusBadge(o.payment_status) + '</td>' +
        '<td>' + A.esc(o.production_assigned_to || '—') + '</td>' +
        '<td class="hba-cell-sub">' + A.esc(o.estimated_completion_date || '—') + '</td>' +
        '<td><button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-prod-open="' + A.esc(o.id) + '">Update</button></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-prod-open]').forEach(function (b) {
      b.onclick = function () { openProductionDrawer(b.getAttribute('data-prod-open')); };
    });
  }

  async function openProductionDrawer(orderId) {
    var o = state.orders.find(function (x) { return x.id === orderId; });
    if (!o) return;
    _activeOrderId = o.id;
    var opts = STAGES.map(function (p) {
      return '<option value="' + p[0] + '"' + ((o.production_stage || 'awaiting') === p[0] ? ' selected' : '') + '>' + A.esc(p[1]) + '</option>';
    }).join('');

    A.openDrawer({
      title: 'Production — ' + o.order_number,
      subtitle: o.customer_name + ' · Payment status: ' + o.payment_status + ' (managed separately in Orders)',
      bodyHtml:
        '<form id="prodForm" class="hba-form-grid" style="margin-bottom:16px;">' +
          '<div class="hba-field"><label>Production Stage *</label><select id="pfStage" class="hba-select">' + opts + '</select></div>' +
          '<div class="hba-field"><label>Assigned Staff</label><input id="pfStaff" class="hba-input" value="' + A.esc(o.production_assigned_to || '') + '" placeholder="Name / email" /></div>' +
          '<div class="hba-field"><label>Estimated Completion</label><input id="pfEst" type="date" class="hba-input" value="' + A.esc(o.estimated_completion_date || '') + '" /></div>' +
          '<div class="hba-field"><label>Started / Completed</label><div class="hba-cell-sub" style="padding-top:8px;">Start: ' + (o.production_started_at ? A.fmtDate(o.production_started_at) : '—') + '<br/>Done: ' + (o.production_completed_at ? A.fmtDate(o.production_completed_at) : '—') + '</div></div>' +
          '<div class="hba-field hba-form-full"><label>Production Notes</label><textarea id="pfNotes" class="hba-textarea" placeholder="Lamination details, reprints, packaging notes…">' + A.esc(o.production_notes || '') + '</textarea></div>' +
          '<div class="hba-field hba-form-full"><label>Audit Note (optional)</label><input id="pfHistNote" class="hba-input" placeholder="Reason for stage change" /></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Production Stage</button></div>' +
        '</form>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Production Audit History</h3>' +
        '<div id="prodHist" class="hba-timeline"><p class="hba-muted-sm">Loading history…</p></div>'
    });

    document.getElementById('prodForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (_inFlight.save) return;
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.save = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = await A.client().rpc('admin_update_production', {
          p_order_id: o.id,
          p_stage: document.getElementById('pfStage').value,
          p_assigned_to: document.getElementById('pfStaff').value.trim() || null,
          p_estimated_completion_date: document.getElementById('pfEst').value || null,
          p_notes: document.getElementById('pfNotes').value.trim() || null,
          p_history_note: document.getElementById('pfHistNote').value.trim() || null
        });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.toast('Production stage updated!', 'ok');
        A.closeDrawer();
        loadQueue();
      } finally {
        _inFlight.save = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Production Stage'; }
      }
    });

    async function loadHistory() {
      var hElInit = document.getElementById('prodHist');
      if (hElInit) hElInit.innerHTML = '<p class="hba-muted-sm">Loading history…</p>';
      var hRes = await A.client().from('production_history').select('*').eq('order_id', o.id).order('changed_at', { ascending: false });
      if (_activeOrderId !== o.id) return;
      var hEl = document.getElementById('prodHist');
      if (!hEl) return;
      if (hRes.error) {
        hEl.innerHTML = '<div class="hba-alert warn">Failed to load production history. (' + A.esc(hRes.error.message) + ') <button type="button" id="prodHistRetryBtn" class="hba-btn hba-btn-sm" style="margin-left:8px;">Retry</button></div>';
        var hRetry = document.getElementById('prodHistRetryBtn');
        if (hRetry) hRetry.onclick = loadHistory;
        return;
      }
      var list = hRes.data || [];
      hEl.innerHTML = list.length
        ? list.map(function (h) {
            return '<div class="hba-timeline-item"><strong>' + A.esc((h.old_stage || '—') + ' → ' + h.new_stage) + '</strong>' +
              (h.assigned_to ? ' · ' + A.esc(h.assigned_to) : '') +
              (h.note ? ' · ' + A.esc(h.note) : '') +
              '<small>' + A.fmtDateTime(h.changed_at) + ' · ' + A.esc(h.changed_by || '') + '</small></div>';
          }).join('')
        : '<p class="hba-muted-sm">No production history yet.</p>';
    }

    loadHistory();
  }

  A.onReady(function () {
    document.querySelectorAll('[data-prod-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-prod-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();
    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; renderTable(); }, 180));
    document.getElementById('prodStaffFilter').addEventListener('change', function (e) { state.staff = e.target.value; renderTable(); });
    document.getElementById('prodRefreshBtn').addEventListener('click', loadQueue);
    loadQueue();
  });
})(window);
