/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning Store (v2) — Admin Dashboard Controller
   Google OAuth only · Server-enforced via Supabase RLS & RPCs.
   Tabs: Overview · Inventory · Orders · Bee Points · Reviews
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var state = {
    activeTab: 'overview',
    themes: [],
    variants: [],
    adjustments: [],
    orders: [],
    customers: [],
    reviews: [],
    invSearch: '',
    invCategory: 'all',
    invAge: 'all',
    invType: 'all',
    invStock: 'all',
    orderStatusFilter: 'all',
    bpSearch: ''
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function client() {
    return global.HBLAuth ? global.HBLAuth.getClient() : null;
  }

  function toast(msg, isErr) {
    var el = global.document.getElementById('admToast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'adm-toast show' + (isErr ? ' err' : '');
    setTimeout(function () { el.className = 'adm-toast'; }, 3500);
  }

  function showGate(mode, msg) {
    global.document.getElementById('admLoginGate').style.display = mode === 'login' ? 'flex' : 'none';
    global.document.getElementById('admDeniedGate').style.display = mode === 'denied' ? 'flex' : 'none';
    global.document.getElementById('admSetupGate').style.display = mode === 'setup' ? 'flex' : 'none';
    global.document.getElementById('admApp').style.display = mode === 'app' ? 'grid' : 'none';
    if (mode === 'denied' && msg) {
      global.document.getElementById('admDeniedMsg').textContent = msg;
    }
  }

  function switchTab(tab) {
    state.activeTab = tab;
    global.document.querySelectorAll('[data-adm-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-adm-tab') === tab);
    });
    global.document.querySelectorAll('.adm-section').forEach(function (s) {
      s.classList.toggle('active', s.id === 'adm-tab-' + tab);
    });
    refreshTab(tab);
  }

  async function refreshTab(tab) {
    if (tab === 'overview') return loadOverview();
    if (tab === 'inventory') return loadInventory();
    if (tab === 'orders') return loadOrders();
    if (tab === 'bee-points') return loadBeePoints();
    if (tab === 'reviews') return loadReviews();
  }

  // ── 1. Overview ──
  async function loadOverview() {
    var c = client();
    var days = Number((global.document.getElementById('admDaysSelect') || {}).value) || 30;
    var kpiEl = global.document.getElementById('admOverviewKpis');
    var srcEl = global.document.getElementById('admOverviewSources');
    if (!c || !kpiEl) return;

    var res = await c.rpc('get_v2_admin_overview', { p_days: days });
    if (res.error) {
      kpiEl.innerHTML = '<div class="adm-err">Could not load overview: ' + esc(res.error.message) + '</div>';
      return;
    }
    var d = res.data || {};
    var cards = [
      { label: 'Sessions (' + days + 'd)', val: d.sessions || 0 },
      { label: 'Unique Visitors', val: d.unique_visitors || 0 },
      { label: 'Theme Selected', val: d.theme_selected || 0 },
      { label: 'Age Band Selected', val: d.age_group_selected || 0 },
      { label: 'Book Type Selected', val: d.book_type_selected || 0 },
      { label: 'WhatsApp Clicks', val: d.whatsapp_clicks || 0 },
      { label: 'Orders Placed', val: d.orders_placed || 0 },
      { label: 'Order Value (INR)', val: '₹' + Number(d.orders_revenue || 0).toLocaleString('en-IN') },
      { label: 'Low-Stock Variants', val: d.low_stock_variants || 0, warn: Number(d.low_stock_variants || 0) > 0 },
      { label: 'Bee Points Customers', val: d.bee_points_customers || 0 },
      { label: 'Total Bee Points', val: Number(d.total_bee_points || 0).toLocaleString('en-IN') }
    ];
    kpiEl.innerHTML = cards.map(function (k) {
      return '<div class="adm-kpi' + (k.warn ? ' warn' : '') + '"><div class="adm-kpi-label">' + esc(k.label) + '</div><div class="adm-kpi-val">' + esc(k.val) + '</div></div>';
    }).join('');

    var sources = Array.isArray(d.sources) ? d.sources : [];
    srcEl.innerHTML = sources.length
      ? sources.map(function (s) {
          return '<div class="adm-src-row"><strong>' + esc(s.source) + '</strong><span>' + esc(s.visits) + ' visits</span></div>';
        }).join('')
      : '<p class="adm-muted">No traffic recorded in this period yet.</p>';
  }

  // ── 2. Inventory Management ──
  async function loadInventory() {
    var c = client();
    if (!c) return;
    var [tRes, vRes, aRes] = await Promise.all([
      c.from('themes').select('*').order('sort_order', { ascending: true }),
      c.from('product_variants').select('*').order('sku', { ascending: true }),
      c.from('inventory_adjustments').select('*').order('created_at', { ascending: false }).limit(25)
    ]);
    if (tRes.error || vRes.error) {
      toast('Failed to load inventory: ' + ((tRes.error || vRes.error).message), true);
      return;
    }
    state.themes = tRes.data || [];
    state.variants = vRes.data || [];
    state.adjustments = aRes.data || [];
    populateVariantThemeSelect();
    renderInventory();
  }

  function themeById(id) {
    return state.themes.find(function (t) { return t.id === id; }) || null;
  }

  function populateVariantThemeSelect() {
    var sel = global.document.getElementById('newVarTheme');
    if (!sel) return;
    sel.innerHTML = state.themes.map(function (t) {
      return '<option value="' + esc(t.id) + '">' + esc(t.name) + ' (' + esc(t.category) + ')</option>';
    }).join('');
  }

  function renderInventory() {
    var statsEl = global.document.getElementById('admInvStats');
    var tbody = global.document.getElementById('admInvBody');
    var adjEl = global.document.getElementById('admAdjList');
    if (!tbody) return;

    var lowCount = state.variants.filter(function (v) { return v.is_active && v.stock_qty > 0 && v.stock_qty <= v.low_stock_threshold; }).length;
    var outCount = state.variants.filter(function (v) { return v.is_active && v.stock_qty === 0; }).length;
    var sampleCount = state.variants.filter(function (v) { return v.is_sample_price; }).length;

    if (statsEl) {
      statsEl.innerHTML =
        '<div class="adm-kpi"><div class="adm-kpi-label">Themes</div><div class="adm-kpi-val">' + state.themes.length + '</div></div>' +
        '<div class="adm-kpi"><div class="adm-kpi-label">Variants</div><div class="adm-kpi-val">' + state.variants.length + '</div></div>' +
        '<div class="adm-kpi' + (lowCount ? ' warn' : '') + '"><div class="adm-kpi-label">Low Stock</div><div class="adm-kpi-val">' + lowCount + '</div></div>' +
        '<div class="adm-kpi' + (outCount ? ' warn' : '') + '"><div class="adm-kpi-label">Out of Stock</div><div class="adm-kpi-val">' + outCount + '</div></div>' +
        '<div class="adm-kpi' + (sampleCount ? ' warn' : '') + '"><div class="adm-kpi-label">Sample Prices</div><div class="adm-kpi-val">' + sampleCount + '</div></div>';
    }

    var q = state.invSearch.toLowerCase().trim();
    var filtered = state.variants.filter(function (v) {
      var t = themeById(v.theme_id);
      if (state.invCategory !== 'all' && (!t || t.category !== state.invCategory)) return false;
      if (state.invAge !== 'all' && v.age_band !== state.invAge) return false;
      if (state.invType !== 'all' && v.book_type !== state.invType) return false;
      if (state.invStock === 'low' && !(v.stock_qty > 0 && v.stock_qty <= v.low_stock_threshold)) return false;
      if (state.invStock === 'out' && v.stock_qty !== 0) return false;
      if (state.invStock === 'sample' && !v.is_sample_price) return false;
      if (q) {
        var hay = ((t ? t.name : '') + ' ' + v.sku + ' ' + v.age_band + ' ' + v.book_type).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    tbody.innerHTML = filtered.length ? filtered.map(function (v) {
      var t = themeById(v.theme_id);
      var stockCls = v.stock_qty === 0 ? 'bad' : (v.stock_qty <= v.low_stock_threshold ? 'warn' : 'ok');
      return '<tr>' +
        '<td><strong>' + esc(t ? t.name : 'Unknown') + '</strong><div class="adm-sub">' + esc(v.sku) + '</div></td>' +
        '<td>' + esc(v.age_band.replace('-', '–')) + ' yrs</td>' +
        '<td><span class="adm-pill ' + esc(v.book_type) + '">' + esc(v.book_type) + '</span></td>' +
        '<td>' +
          '<input type="number" min="1" step="1" class="adm-num-in" data-price-id="' + esc(v.id) + '" value="' + Number(v.price_inr) + '" />' +
          (v.is_sample_price ? ' <span class="adm-pill warn">Sample</span>' : '') +
        '</td>' +
        '<td>' +
          '<input type="number" min="0" step="1" class="adm-num-in ' + stockCls + '" data-stock-id="' + esc(v.id) + '" value="' + Number(v.stock_qty) + '" />' +
        '</td>' +
        '<td><label class="adm-switch"><input type="checkbox" data-active-id="' + esc(v.id) + '" ' + (v.is_active ? 'checked' : '') + ' /> Active</label></td>' +
        '<td><button type="button" class="adm-btn adm-btn-sm" data-save-var="' + esc(v.id) + '">Save</button></td>' +
      '</tr>';
    }).join('') : '<tr><td colspan="7" class="adm-muted">No matching variants found.</td></tr>';

    tbody.querySelectorAll('[data-save-var]').forEach(function (btn) {
      btn.addEventListener('click', function () { saveVariantRow(btn.getAttribute('data-save-var')); });
    });

    if (adjEl) {
      adjEl.innerHTML = state.adjustments.length ? state.adjustments.map(function (a) {
        var v = state.variants.find(function (x) { return x.id === a.variant_id; });
        var dt = new Date(a.created_at).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' });
        return '<div class="adm-src-row"><div><strong>' + esc(v ? v.sku : 'Variant') + '</strong> · ' + esc(a.reason) + (a.order_ref ? ' (' + esc(a.order_ref) + ')' : '') + '<div class="adm-sub">' + esc(dt) + ' · ' + esc(a.changed_by || '') + '</div></div><strong style="color:' + (a.delta < 0 ? '#b91c1c' : '#1a6b3c') + '">' + (a.delta > 0 ? '+' : '') + a.delta + ' → ' + a.new_qty + '</strong></div>';
      }).join('') : '<p class="adm-muted">No inventory adjustments yet.</p>';
    }
  }

  async function saveVariantRow(id) {
    var c = client();
    var v = state.variants.find(function (x) { return x.id === id; });
    if (!c || !v) return;

    var priceVal = Number(global.document.querySelector('[data-price-id="' + id + '"]').value);
    var stockVal = parseInt(global.document.querySelector('[data-stock-id="' + id + '"]').value, 10);
    var activeVal = global.document.querySelector('[data-active-id="' + id + '"]').checked;

    if (!Number.isFinite(priceVal) || priceVal <= 0) { toast('Price must be greater than 0.', true); return; }
    if (!Number.isInteger(stockVal) || stockVal < 0) { toast('Stock must be 0 or higher.', true); return; }

    var upd = await c.from('product_variants').update({
      price_inr: priceVal,
      is_active: activeVal,
      is_sample_price: false
    }).eq('id', id);
    if (upd.error) { toast('Save failed: ' + upd.error.message, true); return; }

    if (stockVal !== v.stock_qty) {
      var st = await c.rpc('admin_adjust_stock', {
        p_variant_id: id,
        p_new_qty: stockVal,
        p_reason: 'Admin Inventory update'
      });
      if (st.error) { toast('Stock update failed: ' + st.error.message, true); return; }
    }

    toast('Saved ' + v.sku + ' (₹' + priceVal + ', qty ' + stockVal + ')');
    loadInventory();
  }

  async function createTheme(e) {
    e.preventDefault();
    var c = client();
    if (!c) return;
    var slug = global.document.getElementById('newThemeSlug').value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    var name = global.document.getElementById('newThemeName').value.trim();
    var cat = global.document.getElementById('newThemeCat').value;
    var img = global.document.getElementById('newThemeImg').value.trim() || 'images/logo/logo.png';
    var desc = global.document.getElementById('newThemeDesc').value.trim();
    if (!slug || !name) { toast('Slug and name are required.', true); return; }

    var res = await c.from('themes').insert({ slug: slug, name: name, category: cat, image_url: img, short_desc: desc, is_active: true });
    if (res.error) { toast('Could not add theme: ' + res.error.message, true); return; }
    e.target.reset();
    toast('Theme added: ' + name);
    loadInventory();
  }

  async function createVariant(e) {
    e.preventDefault();
    var c = client();
    if (!c) return;
    var themeId = global.document.getElementById('newVarTheme').value;
    var age = global.document.getElementById('newVarAge').value;
    var btype = global.document.getElementById('newVarType').value;
    var price = Number(global.document.getElementById('newVarPrice').value);
    var stock = parseInt(global.document.getElementById('newVarStock').value, 10) || 0;
    var t = themeById(themeId);
    if (!t || !price || price <= 0) { toast('Select a theme and valid price.', true); return; }

    var sku = (t.slug + '-' + age.replace('-', '') + '-' + (btype === 'customized' ? 'CST' : 'STD')).toUpperCase();
    var res = await c.from('product_variants').insert({
      theme_id: themeId,
      sku: sku,
      age_band: age,
      book_type: btype,
      format_label: t.category === 'reusable' ? 'Reusable Wipe & Learn' : 'Activity Book',
      price_inr: price,
      stock_qty: Math.max(0, stock),
      requires_name: btype === 'customized',
      requires_photo: btype === 'customized',
      is_sample_price: false,
      is_active: true
    });
    if (res.error) { toast('Could not add variant: ' + res.error.message, true); return; }
    toast('Variant added: ' + sku);
    loadInventory();
  }

  // ── 3. Orders (w/ private signed-URL child photo preview) ──
  async function loadOrders() {
    var c = client();
    var listEl = global.document.getElementById('admOrdersList');
    if (!c || !listEl) return;

    var res = await c.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(200);
    if (res.error) {
      listEl.innerHTML = '<div class="adm-err">Could not load orders: ' + esc(res.error.message) + '</div>';
      return;
    }
    state.orders = res.data || [];
    renderOrders();
  }

  function renderOrders() {
    var listEl = global.document.getElementById('admOrdersList');
    if (!listEl) return;

    var rows = state.orders.filter(function (o) {
      return state.orderStatusFilter === 'all' || o.status === state.orderStatusFilter;
    });
    if (!rows.length) {
      listEl.innerHTML = '<p class="adm-muted">No orders match this filter yet.</p>';
      return;
    }

    var statuses = ['placed', 'confirmed', 'in_progress', 'ready_to_ship', 'shipped', 'delivered', 'cancelled'];
    listEl.innerHTML = rows.map(function (o) {
      var dt = new Date(o.created_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
      var opts = statuses.map(function (st) {
        return '<option value="' + st + '"' + (o.status === st ? ' selected' : '') + '>' + st.replace(/_/g, ' ') + '</option>';
      }).join('');
      var itemsHtml = (o.order_items || []).map(function (it) {
        var meta = it.age_band ? (it.age_band.replace('-', '–') + ' yrs · ' + it.book_type) : it.item_kind.replace(/_/g, ' ');
        var photoHtml = it.child_photo_path
          ? '<button type="button" class="adm-btn adm-btn-sm" data-view-photo="' + esc(it.child_photo_path) + '">🔒 View Child Photo</button>'
          : '';
        return '<div class="adm-ord-item">' +
          '<div><strong>' + esc(it.title) + '</strong> × ' + it.quantity + ' <span class="adm-sub">(' + esc(meta) + ')</span>' +
          (it.child_name ? '<div class="adm-sub">Child Name: <strong>' + esc(it.child_name) + '</strong></div>' : '') +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;">' + photoHtml + '<strong>₹' + Number(it.line_total_inr).toLocaleString('en-IN') + '</strong></div>' +
        '</div>';
      }).join('');

      return '<article class="adm-ord-card">' +
        '<div class="adm-ord-head">' +
          '<div>' +
            '<strong>' + esc(o.order_ref) + '</strong> · ₹' + Number(o.total_inr).toLocaleString('en-IN') +
            '<div class="adm-sub">' + esc(dt) + ' · ' + esc(o.customer_name) + ' (' + esc(o.customer_mobile) + ') · ' + esc(o.customer_email) + '</div>' +
            '<div class="adm-sub">Address: ' + esc(o.delivery_address || '—') + (o.notes ? ' · Note: ' + esc(o.notes) : '') + '</div>' +
            '<div class="adm-sub">Email notice: <strong>' + esc(o.email_status) + '</strong> · Source: ' + esc(o.traffic_source || 'Direct') + '</div>' +
          '</div>' +
          '<div style="display:flex;align-items:center;gap:8px;">' +
            '<select class="adm-select" data-ord-status="' + esc(o.id) + '">' + opts + '</select>' +
            '<button type="button" class="adm-btn adm-btn-sm" data-save-ord="' + esc(o.id) + '">Update</button>' +
          '</div>' +
        '</div>' +
        itemsHtml +
      '</article>';
    }).join('');

    listEl.querySelectorAll('[data-save-ord]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var oid = btn.getAttribute('data-save-ord');
        var newSt = global.document.querySelector('[data-ord-status="' + oid + '"]').value;
        var res = await client().rpc('admin_update_order_status', { p_order_id: oid, p_new_status: newSt });
        if (res.error) { toast('Status update failed: ' + res.error.message, true); return; }
        toast('Order updated to ' + newSt);
        loadOrders();
      });
    });

    listEl.querySelectorAll('[data-view-photo]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var path = btn.getAttribute('data-view-photo');
        var s = await client().storage.from('child-photos').createSignedUrl(path, 300);
        if (s.error || !s.data || !s.data.signedUrl) {
          toast('Could not open private photo: ' + ((s.error && s.error.message) || 'Unavailable'), true);
          return;
        }
        global.open(s.data.signedUrl, '_blank', 'noopener,noreferrer');
      });
    });
  }

  // ── 4. Bee Points ──
  async function loadBeePoints() {
    var c = client();
    var tbody = global.document.getElementById('admBpBody');
    if (!c || !tbody) return;
    var res = await c.from('bee_points_customers').select('*').order('points', { ascending: false }).limit(500);
    if (res.error) {
      tbody.innerHTML = '<tr><td colspan="6" class="adm-err">' + esc(res.error.message) + '</td></tr>';
      return;
    }
    state.customers = res.data || [];
    renderBeePoints();
  }

  function renderBeePoints() {
    var tbody = global.document.getElementById('admBpBody');
    if (!tbody) return;
    var q = state.bpSearch.toLowerCase().trim();
    var list = state.customers.filter(function (cust) {
      return !q || (cust.name + ' ' + cust.mobile + ' ' + (cust.email || '')).toLowerCase().indexOf(q) !== -1;
    });
    tbody.innerHTML = list.length ? list.map(function (cust) {
      return '<tr>' +
        '<td><strong>' + esc(cust.name) + '</strong><div class="adm-sub">' + esc(cust.email || '') + '</div></td>' +
        '<td>' + esc(cust.mobile) + '</td>' +
        '<td><strong>' + Number(cust.points).toLocaleString('en-IN') + '</strong></td>' +
        '<td>' + Number(cust.total_orders) + '</td>' +
        '<td>₹' + Number(cust.total_spent).toLocaleString('en-IN') + '</td>' +
        '<td><button type="button" class="adm-btn adm-btn-sm" data-bp-tx="' + esc(cust.id) + '" data-bp-name="' + esc(cust.name) + '">± Points</button></td>' +
      '</tr>';
    }).join('') : '<tr><td colspan="6" class="adm-muted">No Bee Points customers yet. Import CSV from v1 using docs/BEE_POINTS_MIGRATION.md.</td></tr>';

    tbody.querySelectorAll('[data-bp-tx]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var cid = btn.getAttribute('data-bp-tx');
        var cname = btn.getAttribute('data-bp-name');
        var deltaStr = global.prompt('Adjust Bee Points for ' + cname + ' (e.g. +50 or -30):');
        if (!deltaStr) return;
        var delta = parseInt(deltaStr, 10);
        if (!delta) return;
        var note = global.prompt('Reason / note (optional):') || 'Admin adjustment';
        client().rpc('record_bee_points_transaction', {
          p_customer_id: cid,
          p_tx_type: delta > 0 ? 'earn' : 'redeem',
          p_points_delta: delta,
          p_notes: note
        }).then(function (r) {
          if (r.error) toast('Points update failed: ' + r.error.message, true);
          else { toast('Updated points for ' + cname); loadBeePoints(); }
        });
      });
    });
  }

  async function addBpCustomer(e) {
    e.preventDefault();
    var c = client();
    if (!c) return;
    var name = global.document.getElementById('bpNewName').value.trim();
    var mobile = global.document.getElementById('bpNewMobile').value.replace(/[^0-9]/g, '');
    var email = global.document.getElementById('bpNewEmail').value.trim() || null;
    var pts = parseInt(global.document.getElementById('bpNewPts').value, 10) || 0;
    if (!name || mobile.length !== 10) { toast('Name and 10-digit mobile required.', true); return; }
    var res = await c.from('bee_points_customers').insert({ name: name, mobile: mobile, email: email, points: Math.max(0, pts) });
    if (res.error) { toast('Add customer failed: ' + res.error.message, true); return; }
    e.target.reset();
    toast('Added Bee Points customer: ' + name);
    loadBeePoints();
  }

  // ── 5. Reviews ──
  async function loadReviews() {
    var c = client();
    var el = global.document.getElementById('admReviewsList');
    if (!c || !el) return;
    var res = await c.from('customer_reviews').select('*').order('created_at', { ascending: false }).limit(100);
    if (res.error) { el.innerHTML = '<div class="adm-err">' + esc(res.error.message) + '</div>'; return; }
    state.reviews = res.data || [];
    el.innerHTML = state.reviews.length ? state.reviews.map(function (r) {
      return '<div class="adm-ord-card">' +
        '<div class="adm-ord-head">' +
          '<div><strong>' + esc(r.name) + '</strong> (' + esc(r.location) + ') · ⭐ ' + esc(r.overall_rating) + '<div class="adm-sub">' + esc(r.category) + ' · Status: <strong>' + esc(r.status) + '</strong></div></div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="adm-btn adm-btn-sm" data-rev-id="' + esc(r.id) + '" data-rev-st="approved">Approve</button>' +
            '<button type="button" class="adm-btn adm-btn-sm adm-danger" data-rev-id="' + esc(r.id) + '" data-rev-st="rejected">Reject</button>' +
          '</div>' +
        '</div>' +
        '<p style="margin:8px 0 0;font-size:0.9rem;">"' + esc(r.parent_quote) + '"</p>' +
      '</div>';
    }).join('') : '<p class="adm-muted">No reviews submitted yet.</p>';

    el.querySelectorAll('[data-rev-id]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var r = await client().from('customer_reviews').update({ status: b.getAttribute('data-rev-st') }).eq('id', b.getAttribute('data-rev-id'));
        if (r.error) toast(r.error.message, true);
        else { toast('Review updated.'); loadReviews(); }
      });
    });
  }

  function bindEvents() {
    global.document.querySelectorAll('[data-adm-tab]').forEach(function (b) {
      b.addEventListener('click', function () { switchTab(b.getAttribute('data-adm-tab')); });
    });
    var daysSel = global.document.getElementById('admDaysSelect');
    if (daysSel) daysSel.addEventListener('change', loadOverview);

    var signInBtn = global.document.getElementById('admGoogleBtn');
    if (signInBtn) {
      signInBtn.addEventListener('click', function () {
        global.HBLAuth.signInWithGoogle('admin.html').catch(function (err) { toast(err.message, true); });
      });
    }
    global.document.querySelectorAll('[data-adm-logout]').forEach(function (b) {
      b.addEventListener('click', function () { global.HBLAuth.signOut('admin.html'); });
    });

    ['admInvSearch', 'admInvCategory', 'admInvAge', 'admInvType', 'admInvStock'].forEach(function (id) {
      var el = global.document.getElementById(id);
      if (!el) return;
      el.addEventListener(el.tagName === 'INPUT' ? 'input' : 'change', function () {
        state.invSearch = global.document.getElementById('admInvSearch').value;
        state.invCategory = global.document.getElementById('admInvCategory').value;
        state.invAge = global.document.getElementById('admInvAge').value;
        state.invType = global.document.getElementById('admInvType').value;
        state.invStock = global.document.getElementById('admInvStock').value;
        renderInventory();
      });
    });

    var ordFilter = global.document.getElementById('admOrderStatusFilter');
    if (ordFilter) ordFilter.addEventListener('change', function () { state.orderStatusFilter = ordFilter.value; renderOrders(); });

    var bpSearch = global.document.getElementById('admBpSearch');
    if (bpSearch) bpSearch.addEventListener('input', function () { state.bpSearch = bpSearch.value; renderBeePoints(); });

    var tForm = global.document.getElementById('newThemeForm');
    if (tForm) tForm.addEventListener('submit', createTheme);
    var vForm = global.document.getElementById('newVariantForm');
    if (vForm) vForm.addEventListener('submit', createVariant);
    var bpForm = global.document.getElementById('bpNewForm');
    if (bpForm) bpForm.addEventListener('submit', addBpCustomer);
  }

  async function boot() {
    bindEvents();
    if (!global.HBLAuth || !global.HBLAuth.isConfigured()) {
      showGate('setup');
      return;
    }
    var user = await global.HBLAuth.getUser();
    if (!user) {
      showGate('login');
      return;
    }
    if (!global.HBLAuth.isAdmin(user)) {
      showGate('denied', 'Signed in as ' + user.email + ', which is not listed in public.admin_allowlist.');
      return;
    }
    // Verify server-side admin check too
    var chk = await client().rpc('is_hbl_admin');
    if (chk.error || !chk.data) {
      showGate('denied', 'Server rejected admin access for ' + user.email + '. Confirm it exists in public.admin_allowlist.');
      return;
    }
    global.document.getElementById('admUserEmail').textContent = user.email;
    showGate('app');
    loadOverview();
  }

  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
