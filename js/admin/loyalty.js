/* HoneyBee Learning Admin — Bee Points (/admin/loyalty) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var state = { tab: 'customers', customers: [], txs: [], search: '', txType: 'all', rules: null, errors: { customers: '', txs: '', rules: '' } };
  var _inFlight = { load: false, tx: false, addCustomer: false };

  function normalizeMobile(raw) {
    var digits = String(raw || '').replace(/[^0-9]/g, '');
    if (digits.length === 12 && digits.indexOf('91') === 0) return digits.slice(2);
    return digits;
  }

  function bindRetry(el) {
    if (!el) return;
    el.querySelectorAll('[data-bp-retry]').forEach(function (b) {
      b.onclick = function () { loadAll(); };
    });
  }

  function setTab(tab) {
    var allowed = ['customers', 'transactions', 'rules'];
    var next = allowed.indexOf(tab) !== -1 ? tab : 'customers';
    state.tab = next;
    document.querySelectorAll('[data-bp-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-bp-tab') === next);
    });
    document.getElementById('bpViewCustomers').style.display = next === 'customers' ? 'block' : 'none';
    document.getElementById('bpViewTx').style.display = next === 'transactions' ? 'block' : 'none';
    document.getElementById('bpViewRules').style.display = next === 'rules' ? 'block' : 'none';
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    setTab(h || 'customers');
  }

  async function loadAll() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    try {
      var c = A.client();
      var [cRes, tRes, rRes] = await Promise.all([
        c.from('bee_points_customers').select('*').order('points', { ascending: false }).limit(500),
        c.from('bee_points_transactions').select('*').order('created_at', { ascending: false }).limit(300),
        c.from('store_settings').select('value_json').eq('key', 'loyalty_rules').maybeSingle()
      ]);
      state.errors.customers = cRes.error ? (cRes.error.message || 'Unknown error') : '';
      state.errors.txs = tRes.error ? (tRes.error.message || 'Unknown error') : '';
      state.errors.rules = rRes.error ? (rRes.error.message || 'Unknown error') : '';
      if (cRes.error) A.toast(cRes.error.message, 'err');
      if (tRes.error) A.toast('Transactions load failed: ' + tRes.error.message, 'err');
      state.customers = (!cRes.error && cRes.data) ? cRes.data : [];
      state.txs = (!tRes.error && tRes.data) ? tRes.data : [];
      state.rules = (!rRes.error && rRes.data) ? rRes.data.value_json : null;
      renderStats();
      renderCustomers();
      renderTxs();
      renderRules();
      if (!cRes.error) A.warnIfTruncated('bpStats', state.customers.length, 500, 'Bee Points customers');
      if (!tRes.error) A.warnIfTruncated('bpStats', state.txs.length, 300, 'Bee Points transactions (KPI sums capped)');
    } finally {
      _inFlight.load = false;
    }
  }

  function renderStats() {
    var cErr = !!state.errors.customers;
    var tErr = !!state.errors.txs;
    var totalPts = state.customers.reduce(function (s, c) { return s + Number(c.points || 0); }, 0);
    var earned = state.txs.filter(function (t) { return t.points_delta > 0; }).reduce(function (s, t) { return s + Number(t.points_delta); }, 0);
    var redeemed = Math.abs(state.txs.filter(function (t) { return t.points_delta < 0; }).reduce(function (s, t) { return s + Number(t.points_delta); }, 0));
    document.getElementById('bpStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Customers</div><div class="hba-kpi-val">' + (cErr ? '—' : A.fmtNum(state.customers.length)) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Active Balance</div><div class="hba-kpi-val">' + (cErr ? '—' : (A.fmtNum(totalPts) + ' pts')) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Earned (Ledger)</div><div class="hba-kpi-val">' + (tErr ? '—' : (A.fmtNum(earned) + ' pts')) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Redeemed (Ledger)</div><div class="hba-kpi-val">' + (tErr ? '—' : (A.fmtNum(redeemed) + ' pts')) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Transactions</div><div class="hba-kpi-val">' + (tErr ? '—' : A.fmtNum(state.txs.length)) + '</div></div>';
  }

  function custName(id) {
    var c = state.customers.find(function (x) { return x.id === id; });
    return c ? c.name : 'Customer';
  }

  function renderCustomers() {
    var wrap = document.getElementById('bpCustTable');
    if (state.errors.customers) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Failed to load Bee Points customers. (' + A.esc(state.errors.customers) + ') <button type="button" class="hba-btn hba-btn-sm" data-bp-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var q = state.search.toLowerCase().trim();
    var list = state.customers.filter(function (c) {
      return !q || (c.name + ' ' + c.mobile + ' ' + (c.email || '')).toLowerCase().indexOf(q) !== -1;
    });
    wrap.innerHTML = list.length
      ? '<table class="hba-table"><thead><tr><th>Customer</th><th>Mobile</th><th>Balance</th><th>Orders</th><th>Total Spent</th><th>Actions</th></tr></thead><tbody>' +
        list.map(function (c) {
          return '<tr>' +
            '<td><div class="hba-cell-main">' + A.esc(c.name) + '</div><div class="hba-cell-sub">' + A.esc(c.email || '') + '</div></td>' +
            '<td>' + A.esc(c.mobile) + '</td>' +
            '<td><span class="hba-badge amber">' + A.fmtNum(c.points) + ' pts</span></td>' +
            '<td>' + A.fmtNum(c.total_orders) + '</td>' +
            '<td><strong>' + A.fmtINR(c.total_spent) + '</strong></td>' +
            '<td class="hba-td-actions">' +
              '<button type="button" class="hba-btn hba-btn-sm hba-btn-honey" data-bp-tx="' + A.esc(c.id) + '">Record Tx</button>' +
              '<button type="button" class="hba-btn hba-btn-sm" data-bp-hist="' + A.esc(c.id) + '">History</button>' +
            '</td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No Bee Points customers yet</strong>Add a customer or import existing v1 records using <code>docs/BEE_POINTS_MIGRATION.md</code>.</div>';

    wrap.querySelectorAll('[data-bp-tx]').forEach(function (b) {
      b.addEventListener('click', function () { openTxDrawer(b.getAttribute('data-bp-tx')); });
    });
    wrap.querySelectorAll('[data-bp-hist]').forEach(function (b) {
      b.addEventListener('click', function () { openHistoryDrawer(b.getAttribute('data-bp-hist')); });
    });
  }

  function renderTxs() {
    var wrap = document.getElementById('bpTxTable');
    if (state.errors.txs) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Failed to load transactions. (' + A.esc(state.errors.txs) + ') <button type="button" class="hba-btn hba-btn-sm" data-bp-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var list = state.txs.filter(function (t) {
      return state.txType === 'all' || t.tx_type === state.txType;
    });
    wrap.innerHTML = list.length
      ? '<table class="hba-table"><thead><tr><th>Customer</th><th>Type</th><th>Delta</th><th>Order Ref</th><th>Amount</th><th>Notes</th><th>Date</th></tr></thead><tbody>' +
        list.map(function (t) {
          return '<tr>' +
            '<td class="hba-cell-main">' + A.esc(custName(t.customer_id)) + '</td>' +
            '<td>' + A.statusBadge(t.tx_type) + '</td>' +
            '<td><strong style="color:' + (t.points_delta >= 0 ? 'var(--accent-green)' : 'var(--danger)') + ';">' + (t.points_delta > 0 ? '+' : '') + A.fmtNum(t.points_delta) + '</strong></td>' +
            '<td class="hba-cell-sub">' + A.esc(t.order_ref || '—') + '</td>' +
            '<td>' + (t.order_amount ? A.fmtINR(t.order_amount) : '—') + '</td>' +
            '<td class="hba-cell-sub">' + A.esc(t.notes || '—') + '</td>' +
            '<td class="hba-cell-sub">' + A.fmtDateTime(t.created_at) + '</td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No transactions recorded yet</strong></div>';
  }

  function renderRules() {
    var box = document.getElementById('bpRulesBox');
    if (state.errors.rules) {
      box.innerHTML = '<div class="hba-alert warn">Failed to load loyalty rules. (' + A.esc(state.errors.rules) + ') <button type="button" class="hba-btn hba-btn-sm" data-bp-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(box);
      return;
    }
    var r = state.rules || { points_per_100_inr: 10, expiry_enabled: false, redemption_channel: 'Cart Checkout' };
    box.innerHTML =
      '<dl class="hba-kv-grid">' +
        '<div><dt>Earn Rate</dt><dd><strong>' + A.esc(r.points_per_100_inr) + ' Bee Points per ₹100</strong></dd></div>' +
        '<div><dt>Expiry Enabled</dt><dd>' + (r.expiry_enabled ? 'Yes' : 'No (points never expire)') + '</dd></div>' +
        '<div><dt>Redemption Channel</dt><dd>' + A.esc(r.redemption_channel || 'Cart Checkout') + '</dd></div>' +
        '<div><dt>Edit Rules</dt><dd><a href="' + A.url('/admin/settings') + '">Update in Settings →</a></dd></div>' +
      '</dl>';
  }

  function openTxDrawer(custId) {
    var c = state.customers.find(function (x) { return x.id === custId; });
    if (!c) return;
    A.openDrawer({
      title: 'Record Bee Points Transaction',
      subtitle: c.name + ' · Current balance: ' + A.fmtNum(c.points) + ' pts',
      bodyHtml:
        '<form id="bpTxForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Transaction Type</label><select id="txType" class="hba-select"><option value="earn">Earn (+)</option><option value="redeem">Redeem (−)</option><option value="adjust">Manual Adjust (±)</option><option value="refund">Refund (+)</option><option value="reversal">Reversal (−)</option></select></div>' +
          '<div class="hba-field"><label>Points *</label><input type="number" id="txPts" class="hba-input" required placeholder="e.g. 50" /></div>' +
          '<div class="hba-field"><label>Order Amount (₹)</label><input type="number" min="0" id="txAmt" class="hba-input" value="0" /></div>' +
          '<div class="hba-field"><label>Order Reference</label><input id="txRef" class="hba-input" placeholder="e.g. HBL2-..." /></div>' +
          '<div class="hba-field hba-form-full"><label>Reason / Notes *</label><textarea id="txNotes" class="hba-textarea" required placeholder="Explain why points are being added or redeemed"></textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Submit Transaction</button></div>' +
        '</form>'
    });
    document.getElementById('bpTxForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (_inFlight.tx) return;
      var txType = document.getElementById('txType').value;
      var ptsRaw = Number(document.getElementById('txPts').value);
      var amt = Number(document.getElementById('txAmt').value || 0);
      var notes = document.getElementById('txNotes').value.trim();
      if (!Number.isInteger(ptsRaw) || ptsRaw === 0) { A.toast('Enter a non-zero whole number of points.', 'err'); return; }
      if (!Number.isFinite(amt) || amt < 0) { A.toast('Order amount must be 0 or greater.', 'err'); return; }
      if (!notes) { A.toast('Reason / notes are required.', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.tx = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = await A.client().rpc('record_bee_points_transaction', {
          p_customer_id: c.id,
          p_tx_type: txType,
          p_points_delta: ptsRaw,
          p_order_amount: amt,
          p_order_ref: document.getElementById('txRef').value.trim() || null,
          p_notes: notes
        });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer();
        A.toast('Transaction recorded for ' + c.name, 'ok');
        loadAll();
      } finally {
        _inFlight.tx = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Submit Transaction'; }
      }
    });
  }

  function openHistoryDrawer(custId) {
    var c = state.customers.find(function (x) { return x.id === custId; });
    if (!c) return;
    var items = state.txs.filter(function (t) { return t.customer_id === custId; });
    A.openDrawer({
      title: c.name + ' — Points History',
      subtitle: 'Balance: ' + A.fmtNum(c.points) + ' pts',
      bodyHtml: items.length
        ? '<div class="hba-timeline">' + items.map(function (t) {
            return '<div class="hba-timeline-item"><strong>' + A.esc(t.tx_type) + ' ' + (t.points_delta > 0 ? '+' : '') + t.points_delta + ' pts</strong>' +
              (t.notes ? ' · ' + A.esc(t.notes) : '') +
              '<small>' + A.fmtDateTime(t.created_at) + (t.order_ref ? ' · ' + A.esc(t.order_ref) : '') + '</small></div>';
          }).join('') + '</div>'
        : '<div class="hba-empty"><strong>No transactions yet</strong></div>'
    });
  }

  function openAddCustomerDrawer() {
    A.openDrawer({
      title: 'Add Bee Points Customer',
      subtitle: 'Starting points are logged as an initial transaction when > 0.',
      bodyHtml:
        '<form id="bpNewCustForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Name *</label><input id="bcName" class="hba-input" required /></div>' +
          '<div class="hba-field"><label>Mobile (10 digits) *</label><input id="bcMob" class="hba-input" maxlength="10" required /></div>' +
          '<div class="hba-field"><label>Email</label><input type="email" id="bcEmail" class="hba-input" /></div>' +
          '<div class="hba-field"><label>Opening Points</label><input type="number" min="0" value="0" id="bcPts" class="hba-input" /></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Create Customer</button></div>' +
        '</form>'
    });
    document.getElementById('bpNewCustForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (_inFlight.addCustomer) return;
      var name = document.getElementById('bcName').value.trim();
      var mob = normalizeMobile(document.getElementById('bcMob').value);
      var email = document.getElementById('bcEmail').value.trim() || null;
      var openPts = Number(document.getElementById('bcPts').value || 0);
      if (!name) { A.toast('Customer name is required.', 'err'); return; }
      if (mob.length !== 10) { A.toast('Enter a valid 10-digit mobile number.', 'err'); return; }
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { A.toast('Enter a valid email address.', 'err'); return; }
      if (!Number.isInteger(openPts) || openPts < 0) { A.toast('Opening points must be 0 or a positive whole number.', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.addCustomer = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var ins = await A.client().from('bee_points_customers').insert({
          name: name,
          mobile: mob,
          email: email,
          points: 0
        }).select('id').single();
        if (ins.error) { A.toast(ins.error.message, 'err'); return; }
        if (openPts > 0 && ins.data) {
          var txRes = await A.client().rpc('record_bee_points_transaction', {
            p_customer_id: ins.data.id, p_tx_type: 'earn', p_points_delta: openPts, p_notes: 'Opening balance'
          });
          if (txRes.error) {
            A.closeDrawer();
            A.toast('Customer created, but opening points failed: ' + txRes.error.message, 'err');
            loadAll();
            return;
          }
        }
        A.closeDrawer();
        A.toast('Bee Points customer created', 'ok');
        loadAll();
      } finally {
        _inFlight.addCustomer = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Create Customer'; }
      }
    });
  }

  A.onReady(function () {
    document.querySelectorAll('[data-bp-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        var next = b.getAttribute('data-bp-tab');
        global.location.hash = next;
        setTab(next);
      });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();
    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; renderCustomers(); }, 180));
    document.getElementById('bpTxTypeFilter').addEventListener('change', function (e) { state.txType = e.target.value; renderTxs(); });
    document.getElementById('bpAddCustBtn').addEventListener('click', openAddCustomerDrawer);
    document.getElementById('bpExportBtn').addEventListener('click', function () {
      A.csvExport('honeybee-bee-points.csv',
        ['Name', 'Mobile', 'Email', 'Points', 'Orders', 'Total Spent'],
        state.customers.map(function (c) { return [c.name, c.mobile, c.email, c.points, c.total_orders, c.total_spent]; })
      );
    });
    loadAll();
  });
})(window);
