/* HoneyBee Learning Admin — Procurement & Raw Materials (/admin/procurement)
   Strictly separated from finished-product inventory. */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var CATS = ['paper', 'printing', 'binding', 'packaging', 'consumables', 'other'];
  var state = {
    tab: 'materials',
    materials: [],
    movements: [],
    activeOrders: [],
    cat: 'all',
    search: '',
    errors: { materials: '', movements: '', orders: '' }
  };
  var _inFlight = { load: false, material: false, movement: false, alert: false };

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['materials', 'movements', 'estimates'].indexOf(h) !== -1 ? h : 'materials';
    document.querySelectorAll('[data-prc-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-prc-tab') === state.tab);
    });
    document.getElementById('prcViewMaterials').style.display = state.tab === 'materials' ? 'block' : 'none';
    document.getElementById('prcViewMovements').style.display = state.tab === 'movements' ? 'block' : 'none';
    document.getElementById('prcViewEstimates').style.display = state.tab === 'estimates' ? 'block' : 'none';
  }

  function bindRetry(wrap) {
    wrap.querySelectorAll('[data-prc-retry]').forEach(function (b) {
      b.onclick = function () { loadAll(); };
    });
  }

  async function loadAll() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    try {
      var c = A.client();
      var [mRes, mvRes, oRes] = await Promise.all([
        c.from('raw_materials').select('*').order('category').order('name'),
        c.from('raw_material_movements').select('*').order('created_at', { ascending: false }).limit(200),
        c.from('orders').select('order_number, order_status, order_items(item_kind, quantity, material)').in('order_status', ['confirmed', 'payment_confirmed', 'processing', 'production_started', 'quality_check', 'packed', 'ready'])
      ]);
      state.errors.materials = mRes.error ? (mRes.error.message || 'Unknown error') : '';
      state.errors.movements = mvRes.error ? (mvRes.error.message || 'Unknown error') : '';
      state.errors.orders = oRes.error ? (oRes.error.message || 'Unknown error') : '';
      state.materials = (!mRes.error && mRes.data) ? mRes.data : [];
      state.movements = (!mvRes.error && mvRes.data) ? mvRes.data : [];
      state.activeOrders = (!oRes.error && oRes.data) ? oRes.data : [];
      renderStats();
      renderMaterials();
      renderMovements();
      renderEstimates();
      if (!mvRes.error) {
        A.warnIfTruncated('prcStats', state.movements.length, 200, 'material movements');
      }
    } finally {
      _inFlight.load = false;
    }
  }

  function renderStats() {
    var matErr = !!state.errors.materials;
    var mvErr = !!state.errors.movements;
    var low = state.materials.filter(function (m) { return m.is_active && Number(m.current_qty) <= Number(m.min_stock_level); }).length;
    var val = state.materials.reduce(function (s, m) { return s + Number(m.current_qty || 0) * Number(m.unit_cost || 0); }, 0);
    var monthPurch = state.movements.filter(function (mv) { return mv.movement_type === 'purchase'; }).reduce(function (s, mv) { return s + Number(mv.total_cost || 0); }, 0);
    document.getElementById('prcStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Raw Materials</div><div class="hba-kpi-val">' + (matErr ? '—' : state.materials.length) + '</div></div>' +
      '<div class="hba-kpi ' + (!matErr && low > 0 ? 'is-warn' : (!matErr ? 'is-good' : '')) + '"><div class="hba-kpi-label">Low Stock</div><div class="hba-kpi-val">' + (matErr ? '—' : low) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Est. Stock Value</div><div class="hba-kpi-val">' + (matErr ? '—' : A.fmtINR(val)) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Recorded Purchases</div><div class="hba-kpi-val">' + (mvErr ? '—' : A.fmtINR(monthPurch)) + '</div></div>';
  }

  function renderMaterials() {
    var wrap = document.getElementById('prcMaterialsTable');
    if (state.errors.materials) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Apply migration <code>20261225000012_phase8_procurement.sql</code> to enable raw materials tracking. (' + A.esc(state.errors.materials) + ') <button type="button" class="hba-btn hba-btn-sm" data-prc-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var q = state.search.toLowerCase().trim();
    var rows = state.materials.filter(function (m) {
      if (state.cat !== 'all' && m.category !== state.cat) return false;
      return !q || [m.name, m.category, m.supplier_name || ''].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    if (!rows.length) { wrap.innerHTML = '<div class="hba-empty"><strong>No raw materials added yet</strong>Click "+ Add Material" to track paper, ink, binding, and packaging.</div>'; return; }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Material</th><th>Category</th><th>Qty / Min</th><th>Unit Cost</th><th>Supplier</th><th>Actions</th></tr></thead><tbody>' +
      rows.map(function (m) {
        var isLow = Number(m.current_qty) <= Number(m.min_stock_level);
        return '<tr><td class="hba-cell-main">' + A.esc(m.name) + '</td><td>' + A.esc(m.category) + '</td><td><span class="hba-badge ' + (isLow ? 'red' : 'green') + '">' + m.current_qty + ' ' + A.esc(m.unit) + '</span><div class="hba-cell-sub">Min: ' + m.min_stock_level + '</div></td><td>' + A.fmtINR(m.unit_cost) + '</td><td class="hba-cell-sub">' + A.esc(m.supplier_name || '—') + '</td><td class="hba-td-actions"><button type="button" class="hba-btn hba-btn-sm hba-btn-green" data-rm-move="purchase" data-rm-id="' + A.esc(m.id) + '">+ Purchase</button><button type="button" class="hba-btn hba-btn-sm" data-rm-move="consumption" data-rm-id="' + A.esc(m.id) + '">− Consume</button><button type="button" class="hba-btn hba-btn-sm" data-rm-edit="' + A.esc(m.id) + '">Edit</button></td></tr>';
      }).join('') + '</tbody></table>';
    wrap.querySelectorAll('[data-rm-move]').forEach(function (b) {
      b.onclick = function () { openMovementDrawer(b.getAttribute('data-rm-id'), b.getAttribute('data-rm-move')); };
    });
    wrap.querySelectorAll('[data-rm-edit]').forEach(function (b) {
      b.onclick = function () { openMaterialDrawer(state.materials.find(function (x) { return x.id === b.getAttribute('data-rm-edit'); })); };
    });
  }

  function openMaterialDrawer(existing) {
    var m = existing || { name: '', category: 'paper', unit: 'sheets', current_qty: 0, min_stock_level: 100, unit_cost: 0, supplier_name: '', supplier_contact: '', notes: '' };
    var catOpts = CATS.map(function (c) { return '<option value="' + c + '"' + (m.category === c ? ' selected' : '') + '>' + c + '</option>'; }).join('');
    A.openDrawer({
      title: existing ? ('Edit Material: ' + m.name) : 'Add Raw Material',
      bodyHtml: '<form id="rmForm" class="hba-form-grid"><div class="hba-field"><label>Name *</label><input id="rmName" class="hba-input" value="' + A.esc(m.name) + '" required placeholder="e.g. A4 250 GSM Art Sheet" /></div><div class="hba-field"><label>Category</label><select id="rmCat" class="hba-select">' + catOpts + '</select></div><div class="hba-field"><label>Unit *</label><input id="rmUnit" class="hba-input" value="' + A.esc(m.unit) + '" required placeholder="sheets / rolls / pcs" /></div><div class="hba-field"><label>Min Stock Level</label><input id="rmMin" type="number" min="0" step="0.01" class="hba-input" value="' + m.min_stock_level + '" /></div><div class="hba-field"><label>Unit Cost (₹)</label><input id="rmCost" type="number" min="0" step="0.01" class="hba-input" value="' + m.unit_cost + '" /></div><div class="hba-field"><label>Supplier Name</label><input id="rmSup" class="hba-input" value="' + A.esc(m.supplier_name || '') + '" /></div><div class="hba-field hba-form-full"><label>Supplier Contact</label><input id="rmSupC" class="hba-input" value="' + A.esc(m.supplier_contact || '') + '" /></div><div class="hba-field hba-form-full"><label>Notes</label><textarea id="rmNotes" class="hba-textarea">' + A.esc(m.notes || '') + '</textarea></div><div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Material</button></div></form>'
    });
    document.getElementById('rmForm').onsubmit = async function (ev) {
      ev.preventDefault();
      if (_inFlight.material) return;
      var name = document.getElementById('rmName').value.trim();
      var unit = document.getElementById('rmUnit').value.trim();
      var minVal = Number(document.getElementById('rmMin').value || 0);
      var costVal = Number(document.getElementById('rmCost').value || 0);
      if (!name) { A.toast('Material name is required.', 'err'); return; }
      if (!unit) { A.toast('Unit is required.', 'err'); return; }
      if (!Number.isFinite(minVal) || minVal < 0) { A.toast('Min stock level must be 0 or greater.', 'err'); return; }
      if (!Number.isFinite(costVal) || costVal < 0) { A.toast('Unit cost must be 0 or greater.', 'err'); return; }
      var payload = {
        name: name,
        category: document.getElementById('rmCat').value,
        unit: unit,
        min_stock_level: minVal,
        unit_cost: costVal,
        supplier_name: document.getElementById('rmSup').value.trim() || null,
        supplier_contact: document.getElementById('rmSupC').value.trim() || null,
        notes: document.getElementById('rmNotes').value.trim() || null
      };
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.material = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = existing
          ? await A.client().from('raw_materials').update(payload).eq('id', m.id)
          : await A.client().from('raw_materials').insert(payload);
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer(); A.toast('Material saved!', 'ok'); loadAll();
      } finally {
        _inFlight.material = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Material'; }
      }
    };
  }

  function openMovementDrawer(matId, moveType) {
    var m = state.materials.find(function (x) { return x.id === matId; });
    if (!m) return;
    A.openDrawer({
      title: (moveType === 'purchase' ? 'Record Purchase — ' : 'Record Consumption — ') + m.name,
      subtitle: 'Current stock: ' + m.current_qty + ' ' + m.unit,
      bodyHtml: '<form id="mvForm" class="hba-form-grid"><div class="hba-field"><label>Quantity (' + A.esc(m.unit) + ') *</label><input id="mvQty" type="number" min="0.01" step="0.01" class="hba-input" required /></div><div class="hba-field"><label>Unit Cost (₹)</label><input id="mvCost" type="number" min="0" step="0.01" class="hba-input" value="' + Number(m.unit_cost || 0) + '" /></div><div class="hba-field"><label>Vendor / Supplier</label><input id="mvVendor" class="hba-input" value="' + A.esc(m.supplier_name || '') + '" /></div><div class="hba-field"><label>Reference (Invoice / Order #)</label><input id="mvRef" class="hba-input" /></div><div class="hba-field hba-form-full"><label>Note</label><textarea id="mvNote" class="hba-textarea"></textarea></div><div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Movement</button></div></form>'
    });
    document.getElementById('mvForm').onsubmit = async function (ev) {
      ev.preventDefault();
      if (_inFlight.movement) return;
      var qty = Number(document.getElementById('mvQty').value);
      var cost = Number(document.getElementById('mvCost').value || 0);
      if (!Number.isFinite(qty) || qty <= 0) { A.toast('Quantity must be greater than zero.', 'err'); return; }
      if (!Number.isFinite(cost) || cost < 0) { A.toast('Unit cost must be 0 or greater.', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.movement = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = await A.client().rpc('admin_record_material_movement', {
          p_material_id: m.id,
          p_movement_type: moveType,
          p_qty: qty,
          p_unit_cost: cost,
          p_vendor: document.getElementById('mvVendor').value.trim() || null,
          p_reference: document.getElementById('mvRef').value.trim() || null,
          p_note: document.getElementById('mvNote').value.trim() || null
        });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer(); A.toast('Material stock updated!', 'ok'); loadAll();
      } finally {
        _inFlight.movement = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Movement'; }
      }
    };
  }

  function renderMovements() {
    var wrap = document.getElementById('prcMovementsTable');
    if (state.errors.movements) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Failed to load movement history. (' + A.esc(state.errors.movements) + ') <button type="button" class="hba-btn hba-btn-sm" data-prc-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    if (!state.movements.length) { wrap.innerHTML = '<div class="hba-empty"><strong>No movements recorded yet</strong></div>'; return; }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Date</th><th>Material</th><th>Type</th><th>Delta</th><th>New Qty</th><th>Cost</th><th>By</th></tr></thead><tbody>' +
      state.movements.map(function (mv) {
        var mat = state.materials.find(function (m) { return m.id === mv.material_id; });
        return '<tr><td class="hba-cell-sub">' + A.fmtDateTime(mv.created_at) + '</td><td class="hba-cell-main">' + A.esc(mat ? mat.name : 'Material') + '</td><td>' + A.statusBadge(mv.movement_type) + '</td><td><strong>' + (mv.qty_delta > 0 ? '+' : '') + mv.qty_delta + '</strong></td><td>' + mv.new_qty + '</td><td>' + (mv.total_cost > 0 ? A.fmtINR(mv.total_cost) : '—') + '</td><td class="hba-cell-sub">' + A.esc(mv.created_by || '') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderEstimates() {
    var body = document.getElementById('prcEstimatesBody');
    if (state.errors.orders) {
      body.innerHTML = '<div class="hba-alert warn">Failed to load active order estimates. (' + A.esc(state.errors.orders) + ') <button type="button" class="hba-btn hba-btn-sm" data-prc-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(body);
      return;
    }
    var bookUnits = 0, reusableUnits = 0, totalUnits = 0;
    state.activeOrders.forEach(function (o) {
      (o.order_items || []).forEach(function (it) {
        var q = Number(it.quantity || 1);
        totalUnits += q;
        if (it.item_kind === 'theme_books') {
          if (it.material === 'reusable') reusableUnits += q;
          else bookUnits += q;
        }
      });
    });
    body.innerHTML =
      '<div class="hba-kpi-grid">' +
        '<div class="hba-kpi"><div class="hba-kpi-label">Active Orders</div><div class="hba-kpi-val">' + state.activeOrders.length + '</div></div>' +
        '<div class="hba-kpi"><div class="hba-kpi-label">Est. Paper Sheets (~25/book)</div><div class="hba-kpi-val">' + (bookUnits * 25) + '</div></div>' +
        '<div class="hba-kpi"><div class="hba-kpi-label">Est. Lamination Pouches (~15/book)</div><div class="hba-kpi-val">' + (reusableUnits * 15) + '</div></div>' +
        '<div class="hba-kpi"><div class="hba-kpi-label">Est. Packaging Sleeves</div><div class="hba-kpi-val">' + totalUnits + '</div></div>' +
      '</div>' +
      '<p class="hba-muted-sm">Estimates are planning guides derived from confirmed/in-production orders only (actual usage varies by product size).</p>';
  }

  async function sendLowStockAlert() {
    if (_inFlight.alert) return;
    var lows = state.materials.filter(function (m) { return m.is_active && Number(m.current_qty) <= Number(m.min_stock_level); });
    if (!lows.length) { A.toast('All raw materials are above minimum levels!', 'ok'); return; }
    var cfg = global.HBL_CONFIG || {};
    var btn = document.getElementById('prcAlertBtn');
    _inFlight.alert = true;
    if (btn) { btn.disabled = true; btn.textContent = 'Sending…'; }
    try {
      var sess = await global.HBLAuth.getSession();
      if (!sess || !sess.access_token) { A.toast('Session expired.', 'err'); return; }
      var res = await fetch(cfg.SUPABASE_URL + '/functions/v1/telegram-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + sess.access_token },
        body: JSON.stringify({
          action: 'event',
          event_type: 'low_stock_alert',
          metadata: { items: lows.map(function (m) { return { label: '[Raw] ' + m.name + ' (' + m.unit + ')', stock_qty: m.current_qty, threshold: m.min_stock_level }; }) }
        })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      A.toast(data.status === 'skipped' ? data.reason : 'Low-stock raw material alert sent!', 'ok');
    } catch (err) {
      A.toast('Alert failed: ' + err.message, 'err');
    } finally {
      _inFlight.alert = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Low-Stock Telegram Alert'; }
    }
  }

  A.onReady(function () {
    document.querySelectorAll('[data-prc-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-prc-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();
    var s = document.getElementById('hbaTopSearch');
    if (s) s.addEventListener('input', A.debounce(function () { state.search = s.value; renderMaterials(); }, 180));
    document.getElementById('prcCatFilter').addEventListener('change', function (e) { state.cat = e.target.value; renderMaterials(); });
    document.getElementById('prcAddBtn').addEventListener('click', function () { openMaterialDrawer(null); });
    document.getElementById('prcAlertBtn').addEventListener('click', sendLowStockAlert);
    loadAll();
  });
})(window);
