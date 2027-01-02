/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning Admin — Dynamic Product & Image Management
   4 Dedicated Sections:
     1. Theme Based Books (Standard / Customized / Age-wise images & variations)
     2. Ocean Kits (age group, worth price, included items w/ optional images)
     3. Divine Stories (configurable series, deity, learning value, previews)
     4. Return Gifts (MOQ, custom tag options, included items w/ optional images)
   Plus: Stock & Variations Matrix, Categories, Stock Audit Log.
   All uploads auto-optimize to WebP + thumbnail via HBLMedia into Supabase Storage.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var A = global.HBLAdmin;
  var M = global.HBLMedia;
  var C = global.HBLCatalog;

  var PAGE_SIZE = 24;
  var PRODUCT_TABS = ['theme_books', 'ocean_kits', 'divine_stories', 'return_gifts', 'charts'];

  var TAB_META = {
    theme_books: {
      title: 'Theme Based Books',
      sub: 'Configure themes, material/type, dynamic age groups, variations, and separate Standard / Customized / Age-wise images.',
      addLabel: '+ Add Theme Book'
    },
    ocean_kits: {
      title: 'Ocean Kits',
      sub: 'Add or edit any Ocean learning kit with age group, pricing, gallery images, and configurable included items.',
      addLabel: '+ Add Ocean Kit'
    },
    divine_stories: {
      title: 'Divine Stories',
      sub: 'Add new deity/story series, learning values, prices, customisation options, covers, and preview images.',
      addLabel: '+ Add Divine Story'
    },
    return_gifts: {
      title: 'Return Gifts',
      sub: 'Create and manage birthday return gift packs with MOQ, personalisation tags, gallery images, and contents.',
      addLabel: '+ Add Return Gift'
    },
    charts: {
      title: 'Reusable Charts',
      sub: 'Double-sided laminated wipe-clean learning charts with free whiteboard marker.',
      addLabel: '+ Add Chart'
    }
  };

  var state = {
    tab: 'theme_books',
    products: [],
    categories: [],
    adjustments: [],
    errors: { products: '', categories: '', adjustments: '' },
    loaded: { categories: false },
    search: '',
    statusFilter: 'all',
    stockCat: 'all',
    stockMat: 'all',
    stockEd: 'all',
    stockLvl: 'all',
    stockPage: 1,
    editor: null // holds working draft while drawer is open
  };

  var _inFlight = {
    reorder: false,
    duplicate: false,
    delete: false,
    bulkPrice: false,
    categorySave: false
  };

  function slugify(s) {
    return String(s || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
  }

  function imgSrc(url) {
    return C ? C.resolveAssetUrl(url) : (url || A.url('/images/logo/logo.png'));
  }

  function tempId(prefix) {
    return (prefix || 'tmp') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function isRealUuid(id) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id || ''));
  }

  function parseList(text) {
    return String(text || '')
      .split(/[\n,]+/)
      .map(function (s) { return s.trim(); })
      .filter(Boolean);
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    var allowed = PRODUCT_TABS.concat(['stock', 'categories', 'audit']);
    state.tab = allowed.indexOf(h) !== -1 ? h : 'theme_books';
    document.querySelectorAll('[data-inv-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-inv-tab') === state.tab);
    });
    var isCat = PRODUCT_TABS.indexOf(state.tab) !== -1;
    document.getElementById('invViewCategory').style.display = isCat ? 'block' : 'none';
    document.getElementById('invViewStock').style.display = state.tab === 'stock' ? 'block' : 'none';
    document.getElementById('invViewCategories').style.display = state.tab === 'categories' ? 'block' : 'none';
    document.getElementById('invViewAudit').style.display = state.tab === 'audit' ? 'block' : 'none';
    if (isCat) {
      var meta = TAB_META[state.tab];
      document.getElementById('invCatTitle').textContent = meta.title;
      document.getElementById('invCatSub').textContent = meta.sub;
      document.getElementById('invAddProductBtn').textContent = meta.addLabel;
    }
    render();
  }

  async function loadAll() {
    var c = A.client();
    var warnEl = document.getElementById('invMigrationWarn');
    warnEl.style.display = 'none';

    var [pRes, cRes, aRes] = await Promise.all([
      c.from('products')
        .select('*, product_age_groups(*), product_variations(*), product_images(*), product_included_items(*)')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      c.from('product_categories').select('*').order('sort_order', { ascending: true }),
      c.from('inventory_adjustments').select('*').order('created_at', { ascending: false }).limit(100)
    ]);

    if (pRes.error) {
      state.errors.products = pRes.error.message || 'Failed to load products';
      warnEl.innerHTML = '<strong>Database setup required:</strong> Could not load <code>public.products</code> (' + A.esc(state.errors.products) + '). Please apply <code>supabase/migrations/20261223000001_dynamic_catalog_and_storage.sql</code> and <code>20261223000002_seed_dynamic_catalog.sql</code> in your Supabase SQL Editor. <button type="button" class="hba-btn hba-btn-sm" data-inv-retry="1" style="margin-left:8px;">Retry</button>';
      warnEl.style.display = 'block';
      warnEl.querySelector('[data-inv-retry]').addEventListener('click', loadAll);
    } else {
      state.errors.products = '';
      state.products = (pRes.data || []).map(function (p) {
        p.product_age_groups = (p.product_age_groups || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
        p.product_variations = (p.product_variations || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
        p.product_images = (p.product_images || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
        p.product_included_items = (p.product_included_items || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
        return p;
      });
    }

    if (cRes.error) {
      state.errors.categories = cRes.error.message || 'Failed to load categories';
      state.loaded.categories = false;
    } else {
      state.errors.categories = '';
      state.loaded.categories = true;
      state.categories = cRes.data || [];
    }

    if (aRes.error) {
      state.errors.adjustments = aRes.error.message || 'Failed to load stock audit log';
    } else {
      state.errors.adjustments = '';
      state.adjustments = aRes.data || [];
    }

    renderStats();
    render();
  }

  function allVariationsFlat() {
    var out = [];
    state.products.forEach(function (p) {
      (p.product_variations || []).forEach(function (v) {
        out.push({ product: p, variation: v });
      });
    });
    return out;
  }

  function renderStats() {
    var byCat = function (slug) {
      return state.products.filter(function (p) { return !p.is_archived && p.category_slug === slug; }).length;
    };
    var vars = allVariationsFlat();
    var prodLow = state.products.filter(function (p) {
      var thr = p.low_stock_threshold != null ? Number(p.low_stock_threshold) : 5;
      return !p.is_archived && p.is_active && p.category_slug !== 'theme_books' && p.stock_qty != null && p.stock_qty > 0 && p.stock_qty <= thr;
    }).length;
    var prodOut = state.products.filter(function (p) {
      return !p.is_archived && p.is_active && p.category_slug !== 'theme_books' && p.stock_qty != null && p.stock_qty === 0;
    }).length;
    var low = vars.filter(function (x) { return x.variation.is_active && x.variation.stock_qty > 0 && x.variation.stock_qty <= x.variation.low_stock_threshold; }).length + prodLow;
    var out = vars.filter(function (x) { return x.variation.is_active && x.variation.stock_qty === 0; }).length + prodOut;
    document.getElementById('invStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Theme Books</div><div class="hba-kpi-val">' + byCat('theme_books') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Ocean Kits</div><div class="hba-kpi-val">' + byCat('ocean_kits') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Divine Stories</div><div class="hba-kpi-val">' + byCat('divine_stories') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Return Gifts</div><div class="hba-kpi-val">' + byCat('return_gifts') + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Charts</div><div class="hba-kpi-val">' + byCat('charts') + '</div></div>' +
      '<div class="hba-kpi ' + (low ? 'is-warn' : '') + '"><div class="hba-kpi-label">Low Stock</div><div class="hba-kpi-val">' + low + '</div></div>' +
      '<div class="hba-kpi ' + (out ? 'is-warn' : '') + '"><div class="hba-kpi-label">Out of Stock</div><div class="hba-kpi-val">' + out + '</div></div>';
  }

  function filteredCategoryProducts() {
    var q = state.search.toLowerCase().trim();
    return state.products.filter(function (p) {
      if (p.category_slug !== state.tab) return false;
      var archived = Boolean(p.is_archived);
      if (state.statusFilter === 'archived') {
        if (!archived) return false;
      } else {
        if (archived) return false;
        if (state.statusFilter === 'active' && !p.is_active) return false;
        if (state.statusFilter === 'inactive' && p.is_active) return false;
        if (state.statusFilter === 'featured' && !p.is_featured) return false;
      }
      if (q) {
        var attrs = p.attributes || {};
        var hay = [p.name, p.slug, p.badge, attrs.theme_name, attrs.series_name, attrs.age_group, attrs.learning_value].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    }).sort(function (a, b) {
      return (a.sort_order || 0) - (b.sort_order || 0);
    });
  }

  function render() {
    if (PRODUCT_TABS.indexOf(state.tab) !== -1) renderCategoryTable();
    else if (state.tab === 'stock') renderStockTable();
    else if (state.tab === 'categories') renderCategoriesTable();
    else if (state.tab === 'audit') renderAuditTable();
  }

  function priceCellHtml(p) {
    var base = Number(p.base_price || 0);
    var disc = p.discount_price != null ? Number(p.discount_price) : null;
    var vars = p.product_variations || [];
    if (p.category_slug === 'theme_books' && vars.length) {
      var minP = C.themeMinPrice(p);
      return '<strong>From ' + A.fmtINR(minP) + '</strong><div class="hba-cell-sub">' + vars.length + ' variation(s)</div>';
    }
    if (p.category_slug === 'divine_stories' && vars.length) {
      var vStd = vars.find(function (v) { return v.edition_type === 'standard'; });
      var vCust = vars.find(function (v) { return v.edition_type === 'customized'; });
      if (vStd || vCust) {
        var sp = vStd ? C.effectivePrice(vStd.price_inr, vStd.discount_price_inr) : base;
        var cp = vCust ? C.effectivePrice(vCust.price_inr, vCust.discount_price_inr) : null;
        return '<strong>Std ' + A.fmtINR(sp) + '</strong>' + (cp != null ? '<div class="hba-cell-sub">Cust ' + A.fmtINR(cp) + '</div>' : '');
      }
    }
    if (disc !== null && disc < base) {
      return '<strong>' + A.fmtINR(disc) + '</strong> <span class="hba-cell-sub" style="text-decoration:line-through;">' + A.fmtINR(base) + '</span>';
    }
    return '<strong>' + A.fmtINR(base) + '</strong>';
  }

  function detailColHeader() {
    if (state.tab === 'theme_books') return 'Ages / Images';
    if (state.tab === 'ocean_kits') return 'Age / Contents';
    if (state.tab === 'divine_stories') return 'Series / Value';
    if (state.tab === 'return_gifts') return 'MOQ / Contents';
    return 'Details';
  }

  function detailColHtml(p) {
    var attrs = p.attributes || {};
    var imgs = (p.product_images || []).length;
    var items = (p.product_included_items || []).length;
    if (p.category_slug === 'theme_books') {
      var ages = (p.product_age_groups || []).length;
      return '<div class="hba-cell-main">' + ages + ' age group(s)</div><div class="hba-cell-sub">' + imgs + ' image(s) · ' + (attrs.material_type || 'paper') + '</div>';
    }
    if (p.category_slug === 'ocean_kits') {
      return '<div class="hba-cell-main">' + A.esc(attrs.age_group || 'All ages') + '</div><div class="hba-cell-sub">' + items + ' item(s) · ' + imgs + ' img(s)</div>';
    }
    if (p.category_slug === 'divine_stories') {
      return '<div class="hba-cell-main">' + A.esc((attrs.deity_emoji || '') + ' ' + (attrs.series_name || '—')) + '</div><div class="hba-cell-sub">' + A.esc(attrs.learning_value || '') + '</div>';
    }
    if (p.category_slug === 'return_gifts') {
      return '<div class="hba-cell-main">MOQ ' + (p.min_order_qty || 10) + ' sets</div><div class="hba-cell-sub">' + items + ' item(s) · ' + (p.is_customizable ? 'Custom tag' : 'Standard') + '</div>';
    }
    if (p.category_slug === 'charts') {
      var chMain = attrs.subject || 'Chart';
      var chSubParts = [];
      if (attrs.topic) chSubParts.push(attrs.topic);
      if (attrs.age_group) chSubParts.push(attrs.age_group);
      chSubParts.push(imgs + ' image(s)');
      if (p.stock_qty != null) chSubParts.push('Stock ' + Number(p.stock_qty));
      return '<div class="hba-cell-main">' + A.esc(chMain) + '</div><div class="hba-cell-sub">' + A.esc(chSubParts.join(' · ')) + '</div>';
    }
    return '—';
  }

  function renderCategoryTable() {
    var wrap = document.getElementById('invProductsTable');
    if (state.errors.products) {
      wrap.innerHTML = '<div class="hba-empty"><strong>Migration pending</strong>Run the SQL setup script in Supabase to activate the dynamic product manager. <div style="margin-top:10px;"><button type="button" class="hba-btn hba-btn-sm" data-inv-retry="1">Retry</button></div></div>';
      wrap.querySelector('[data-inv-retry]').addEventListener('click', loadAll);
      return;
    }
    var rows = filteredCategoryProducts();
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No products in ' + A.esc(TAB_META[state.tab].title) + '</strong>Click "' + A.esc(TAB_META[state.tab].addLabel) + '" to create your first product.</div>';
      return;
    }

    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Product</th><th>' + detailColHeader() + '</th><th>Price</th><th>Order</th><th>Status</th><th>Actions</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (p, idx) {
      var thumb = p.default_thumbnail_url || p.default_image_url;
      var thumbHtml = thumb
        ? '<img class="hba-thumb" src="' + A.esc(imgSrc(thumb)) + '" alt="' + A.esc(p.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + A.url('/images/logo/logo.png') + '\'" />'
        : '<div class="hba-thumb" style="display:flex;align-items:center;justify-content:center;font-size:1.25rem;">' + A.esc(p.fallback_emoji || '📦') + '</div>';
      return '<tr>' +
        '<td><div style="display:flex;align-items:center;gap:10px;">' + thumbHtml +
          '<div><div class="hba-cell-main">' + A.esc(p.name) + (p.is_featured ? ' <span class="hba-badge amber">Featured</span>' : '') + '</div>' +
          '<div class="hba-cell-sub">' + A.esc(p.slug) + (p.badge ? ' · ' + A.esc(p.badge) : '') + '</div></div></div></td>' +
        '<td>' + detailColHtml(p) + '</td>' +
        '<td>' + priceCellHtml(p) + '</td>' +
        '<td><div class="hba-order-btns">' +
          '<button type="button" class="hba-mini-btn" data-move-up="' + A.esc(p.id) + '" ' + (idx === 0 ? 'disabled' : '') + ' title="Move up">▲</button>' +
          '<span style="font-size:0.78rem;min-width:24px;text-align:center;">' + (p.sort_order || 0) + '</span>' +
          '<button type="button" class="hba-mini-btn" data-move-dn="' + A.esc(p.id) + '" ' + (idx === rows.length - 1 ? 'disabled' : '') + ' title="Move down">▼</button>' +
        '</div></td>' +
        '<td><label class="hba-switch"><input type="checkbox" data-toggle-active="' + A.esc(p.id) + '" ' + (p.is_active ? 'checked' : '') + (p.is_archived ? ' disabled' : '') + ' /> ' + (p.is_archived ? '<span class="hba-badge">Archived</span>' : (p.is_active ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Hidden</span>')) + '</label></td>' +
        '<td class="hba-td-actions">' +
          '<button type="button" class="hba-btn hba-btn-sm" data-p-preview="' + A.esc(p.id) + '">Preview</button>' +
          '<button type="button" class="hba-btn hba-btn-sm" data-p-dup="' + A.esc(p.id) + '">Duplicate</button>' +
          '<button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-p-edit="' + A.esc(p.id) + '">Edit</button>' +
          '<button type="button" class="hba-btn hba-btn-sm" data-p-arch="' + A.esc(p.id) + '">' + (p.is_archived ? 'Restore' : 'Archive') + '</button>' +
          '<button type="button" class="hba-btn hba-btn-sm hba-btn-danger" data-p-del="' + A.esc(p.id) + '">Delete</button>' +
        '</td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-p-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var prod = state.products.find(function (x) { return x.id === b.getAttribute('data-p-edit'); });
        if (prod) openProductEditor(prod, prod.category_slug);
      });
    });
    wrap.querySelectorAll('[data-p-preview]').forEach(function (b) {
      b.addEventListener('click', function () {
        var prod = state.products.find(function (x) { return x.id === b.getAttribute('data-p-preview'); });
        if (prod) openPreviewModal(prod);
      });
    });
    wrap.querySelectorAll('[data-p-del]').forEach(function (b) {
      b.addEventListener('click', function () { safeDeleteProduct(b.getAttribute('data-p-del'), b); });
    });
    wrap.querySelectorAll('[data-p-dup]').forEach(function (b) {
      b.addEventListener('click', function () { duplicateProduct(b.getAttribute('data-p-dup'), b); });
    });
    wrap.querySelectorAll('[data-p-arch]').forEach(function (b) {
      b.addEventListener('click', function () { toggleArchiveProduct(b.getAttribute('data-p-arch')); });
    });
    wrap.querySelectorAll('[data-toggle-active]').forEach(function (chk) {
      chk.addEventListener('change', async function () {
        var id = chk.getAttribute('data-toggle-active');
        var res = await A.client().from('products').update({ is_active: chk.checked }).eq('id', id);
        if (res.error) { A.toast(res.error.message, 'err'); chk.checked = !chk.checked; return; }
        A.toast(chk.checked ? 'Product activated' : 'Product hidden from storefront', 'ok');
        loadAll();
      });
    });
    wrap.querySelectorAll('[data-move-up]').forEach(function (b) {
      b.addEventListener('click', function () { swapSortOrder(rows, b.getAttribute('data-move-up'), -1, b); });
    });
    wrap.querySelectorAll('[data-move-dn]').forEach(function (b) {
      b.addEventListener('click', function () { swapSortOrder(rows, b.getAttribute('data-move-dn'), 1, b); });
    });
  }

  async function swapSortOrder(rows, id, dir, btn) {
    if (_inFlight.reorder) return;
    var idx = rows.findIndex(function (r) { return r.id === id; });
    var swapIdx = idx + dir;
    if (idx < 0 || swapIdx < 0 || swapIdx >= rows.length) return;
    var a = rows[idx];
    var b = rows[swapIdx];
    var orderA = b.sort_order != null ? Number(b.sort_order) : swapIdx * 10;
    var orderB = Number(a.sort_order || idx * 10);
    if (orderA === orderB) {
      orderA = dir < 0 ? orderB - 1 : orderB + 1;
    }
    _inFlight.reorder = true;
    var orderBtns = document.querySelectorAll('#invProductsTable [data-move-up], #invProductsTable [data-move-dn]');
    var prevDisabled = [];
    orderBtns.forEach(function (el) { prevDisabled.push(el.disabled); el.disabled = true; });
    if (btn) btn.disabled = true;
    try {
      var c = A.client();
      var [r1, r2] = await Promise.all([
        c.from('products').update({ sort_order: orderA }).eq('id', a.id),
        c.from('products').update({ sort_order: orderB }).eq('id', b.id)
      ]);
      if (r1.error || r2.error) { A.toast('Could not reorder: ' + ((r1.error || r2.error).message), 'err'); return; }
      A.toast('Display order updated', 'ok');
      await loadAll();
    } finally {
      _inFlight.reorder = false;
      orderBtns.forEach(function (el, i) { if (el.isConnected) el.disabled = prevDisabled[i]; });
    }
  }

  async function duplicateProduct(id, btn) {
    if (_inFlight.duplicate) return;
    var p = state.products.find(function (x) { return x.id === id; });
    if (!p) return;
    _inFlight.duplicate = true;
    if (btn) btn.disabled = true;
    try {
      var ok = await A.confirm({
        title: 'Duplicate "' + p.name + '"?',
        message: 'Creates a hidden draft copy with its age groups, variations, images, and included items.',
        confirmText: 'Duplicate',
        danger: false
      });
      if (!ok) return;
      var res = await A.client().rpc('admin_duplicate_product', { p_product_id: id });
      if (res.error) { A.toast('Duplicate failed: ' + res.error.message, 'err'); return; }
      A.toast('Created draft copy "' + ((res.data && res.data.name) || p.name + ' (Copy)') + '"', 'ok');
      await loadAll();
    } finally {
      _inFlight.duplicate = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  async function toggleArchiveProduct(id) {
    var p = state.products.find(function (x) { return x.id === id; });
    if (!p) return;
    var nextArchived = !p.is_archived;
    var patch = nextArchived
      ? { is_archived: true, is_active: false, archived_at: new Date().toISOString() }
      : { is_archived: false, is_active: false, archived_at: null };
    var res = await A.client().from('products').update(patch).eq('id', id);
    if (res.error) { A.toast('Archive update failed: ' + res.error.message, 'err'); return; }
    A.toast(nextArchived ? ('Archived "' + p.name + '"') : ('Restored "' + p.name + '" as hidden draft'), 'ok');
    await loadAll();
  }

  function parseCsvRows(text) {
    var rows = [];
    var cur = [];
    var cell = '';
    var inQuotes = false;
    var s = String(text || '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    for (var i = 0; i < s.length; i++) {
      var ch = s[i];
      if (inQuotes) {
        if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
        else if (ch === '"') inQuotes = false;
        else cell += ch;
      } else {
        if (ch === '"') inQuotes = true;
        else if (ch === ',') { cur.push(cell.trim()); cell = ''; }
        else if (ch === '\n') { cur.push(cell.trim()); if (cur.some(function (c) { return c !== ''; })) rows.push(cur); cur = []; cell = ''; }
        else cell += ch;
      }
    }
    cur.push(cell.trim());
    if (cur.some(function (c) { return c !== ''; })) rows.push(cur);
    return rows;
  }

  function openBulkPriceDrawer() {
    var rows = filteredCategoryProducts();
    if (!rows.length) { A.toast('No products in the current view to update.', 'err'); return; }
    A.openDrawer({
      wide: true,
      title: 'Bulk Price Update — ' + TAB_META[state.tab].title,
      subtitle: 'Adjust base prices for ' + rows.length + ' visible product(s) transactionally.',
      bodyHtml:
        '<div class="hba-form-grid" style="margin-bottom:14px;">' +
          '<div class="hba-field"><label>Adjustment Type</label><select id="bpMode" class="hba-select"><option value="percent">Percentage (%)</option><option value="flat">Fixed Amount (₹)</option></select></div>' +
          '<div class="hba-field"><label>Change Value (e.g. 10 or -20)</label><input type="number" step="0.01" id="bpValue" class="hba-input" value="0" /></div>' +
          '<div class="hba-field"><label class="hba-check" style="margin-top:26px;"><input type="checkbox" id="bpRound" checked /> Round to nearest ₹1</label></div>' +
        '</div>' +
        '<div id="bpPreviewWrap" class="hba-table-wrap"></div>',
      footerHtml:
        '<button type="button" class="hba-btn" id="bpCancel">Cancel</button>' +
        '<button type="button" class="hba-btn hba-btn-honey" id="bpApply">Apply Bulk Update</button>'
    });

    function computeNewPrice(base, minFloor) {
      var mode = document.getElementById('bpMode').value;
      var val = Number(document.getElementById('bpValue').value || 0);
      var rnd = document.getElementById('bpRound').checked;
      var floor = minFloor != null ? minFloor : 0;
      var next = mode === 'percent' ? base * (1 + val / 100) : base + val;
      next = Math.max(floor, rnd ? Math.round(next) : Math.round(next * 100) / 100);
      return next;
    }

    function renderPreview() {
      document.getElementById('bpPreviewWrap').innerHTML =
        '<table class="hba-table"><thead><tr><th>Product</th><th>Current Price</th><th>New Price</th><th>Change</th></tr></thead><tbody>' +
        rows.map(function (p) {
          var vars = Array.isArray(p.product_variations) ? p.product_variations : [];
          if (vars.length > 0) {
            var curPrices = vars.map(function (v) { return Number(v.price_inr || 0); });
            var minCur = Math.min.apply(null, curPrices), maxCur = Math.max.apply(null, curPrices);
            var minNext = computeNewPrice(minCur, 1), maxNext = computeNewPrice(maxCur, 1);
            var diffV = Math.round((minNext - minCur) * 100) / 100;
            var curLbl = minCur === maxCur ? A.fmtINR(minCur) : (A.fmtINR(minCur) + '–' + A.fmtINR(maxCur));
            var nextLbl = minNext === maxNext ? A.fmtINR(minNext) : (A.fmtINR(minNext) + '–' + A.fmtINR(maxNext));
            return '<tr><td class="hba-cell-main">' + A.esc(p.name) + ' <span class="hba-muted-sm">(' + vars.length + ' var.)</span></td><td>' + curLbl + '</td><td><strong>' + nextLbl + '</strong></td><td><span class="hba-badge ' + (diffV > 0 ? 'green' : (diffV < 0 ? 'red' : '')) + '">' + (diffV > 0 ? '+' : '') + diffV + '</span></td></tr>';
          }
          var cur = Number(p.base_price || 0);
          var next = computeNewPrice(cur, 0);
          var diff = Math.round((next - cur) * 100) / 100;
          return '<tr><td class="hba-cell-main">' + A.esc(p.name) + '</td><td>' + A.fmtINR(cur) + '</td><td><strong>' + A.fmtINR(next) + '</strong></td><td><span class="hba-badge ' + (diff > 0 ? 'green' : (diff < 0 ? 'red' : '')) + '">' + (diff > 0 ? '+' : '') + diff + '</span></td></tr>';
        }).join('') + '</tbody></table>';
    }
    ['bpMode', 'bpValue', 'bpRound'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderPreview);
      document.getElementById(id).addEventListener('change', renderPreview);
    });
    renderPreview();

    document.getElementById('bpCancel').onclick = A.closeDrawer;
    document.getElementById('bpApply').onclick = async function () {
      if (_inFlight.bulkPrice) return;
      var applyBtn = document.getElementById('bpApply');
      var updates = [];
      rows.forEach(function (p) {
        var vars = Array.isArray(p.product_variations) ? p.product_variations : [];
        if (vars.length > 0) {
          vars.forEach(function (v) {
            var nextVar = computeNewPrice(Number(v.price_inr || 0), 1);
            var vDisc = v.discount_price_inr != null && Number(v.discount_price_inr) <= nextVar ? v.discount_price_inr : null;
            updates.push({ kind: 'variation', id: v.id, price: nextVar, discount_price: vDisc });
          });
        } else {
          var nextBase = computeNewPrice(Number(p.base_price || 0), 0);
          var disc = p.discount_price != null && Number(p.discount_price) <= nextBase ? p.discount_price : null;
          updates.push({ kind: 'product', id: p.id, price: nextBase, discount_price: disc });
        }
      });
      _inFlight.bulkPrice = true;
      if (applyBtn) { applyBtn.disabled = true; applyBtn.textContent = 'Applying…'; }
      try {
        var ok = await A.confirm({ title: 'Update ' + updates.length + ' price record(s)?', message: 'Updates variation prices for variant-backed products (e.g. Theme Books) and base prices for simple products.', confirmText: 'Apply Prices', danger: false });
        if (!ok) return;
        var res = await A.client().rpc('admin_bulk_update_prices', { p_updates: updates });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer();
        A.toast('Updated ' + ((res.data && res.data.updated) || updates.length) + ' prices!', 'ok');
        await loadAll();
      } finally {
        _inFlight.bulkPrice = false;
        if (applyBtn && applyBtn.isConnected) { applyBtn.disabled = false; applyBtn.textContent = 'Apply Bulk Update'; }
      }
    };
  }

  function openCsvImportDrawer() {
    var parsedItems = [];
    A.openDrawer({
      wide: true,
      title: 'Bulk Import Products (CSV)',
      subtitle: 'Columns: name, slug (optional), category_slug, base_price, discount_price, badge, min_order_qty, short_description, stock_qty',
      bodyHtml:
        '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px;">' +
          '<button type="button" class="hba-btn hba-btn-sm" id="impTemplateBtn">Download CSV Template</button>' +
          '<input type="file" accept=".csv,text/csv" id="impFileInput" class="hba-input" style="max-width:300px;" />' +
        '</div>' +
        '<div id="impSummary" class="hba-muted-sm" style="margin-bottom:8px;">Upload a CSV file to validate rows before importing.</div>' +
        '<div id="impPreviewWrap" class="hba-table-wrap"></div>',
      footerHtml:
        '<button type="button" class="hba-btn" id="impCancel">Cancel</button>' +
        '<button type="button" class="hba-btn hba-btn-honey" id="impCommit" disabled>Import Valid Rows</button>'
    });

    document.getElementById('impTemplateBtn').onclick = function () {
      A.csvExport('honeybee-product-import-template.csv',
        ['name', 'slug', 'category_slug', 'base_price', 'discount_price', 'badge', 'min_order_qty', 'short_description', 'stock_qty'],
        [['Sample Ocean Pack', 'sample-ocean-pack', state.tab, '449', '399', 'New', state.tab === 'return_gifts' ? '10' : '1', 'Short description here', '20']]
      );
    };
    document.getElementById('impCancel').onclick = A.closeDrawer;

    document.getElementById('impFileInput').addEventListener('change', function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        if (state.errors.categories || !state.loaded.categories) {
          document.getElementById('impSummary').innerHTML = '<span style="color:var(--accent-red,#b91c1c);">Cannot validate categories because categories failed to load. Please retry loading Categories first.</span>';
          document.getElementById('impPreviewWrap').innerHTML = '';
          document.getElementById('impCommit').disabled = true;
          return;
        }
        var rows = parseCsvRows(String(reader.result || ''));
        if (rows.length < 2) {
          document.getElementById('impSummary').textContent = 'CSV needs a header row and at least 1 data row.';
          document.getElementById('impCommit').disabled = true;
          return;
        }
        var headers = rows[0].map(function (h) { return h.toLowerCase().trim(); });
        var hasBaseCol = headers.indexOf('base_price') !== -1;
        var hasDiscountCol = headers.indexOf('discount_price') !== -1;
        var hasStockCol = headers.indexOf('stock_qty') !== -1;
        var existingSlugs = {};
        state.products.forEach(function (p) { existingSlugs[p.slug] = true; });
        var knownCategories = {};
        state.categories.forEach(function (c) {
          if (c && c.slug) knownCategories[String(c.slug).trim().toLowerCase()] = true;
        });
        parsedItems = [];
        var validCount = 0;

        for (var r = 1; r < rows.length; r++) {
          var obj = {};
          headers.forEach(function (h, idx) { obj[h] = rows[r][idx] != null ? rows[r][idx] : ''; });
          var name = (obj.name || '').trim();
          var slug = slugify(obj.slug || name);
          var cat = (obj.category_slug || state.tab).trim().toLowerCase();
          var rawBase = hasBaseCol ? String(obj.base_price).trim() : '';
          var rawDisc = hasDiscountCol ? String(obj.discount_price).trim() : '';
          var rawStock = hasStockCol ? String(obj.stock_qty).trim() : '';
          var price = rawBase !== '' ? Number(rawBase) : NaN;
          var disc = rawDisc !== '' ? Number(rawDisc) : null;
          var moq = Math.max(1, parseInt(obj.min_order_qty, 10) || (cat === 'return_gifts' ? 10 : 1));
          var stock = null;
          var stockInvalid = false;
          if (rawStock !== '') {
            var parsedStock = Number(rawStock);
            if (!Number.isFinite(parsedStock) || !Number.isInteger(parsedStock) || parsedStock < 0) {
              stockInvalid = true;
            } else {
              stock = parsedStock;
            }
          }
          var err = '';
          if (!name) err = 'Missing name';
          else if (!slug) err = 'Invalid slug';
          else if (existingSlugs[slug]) err = 'Duplicate slug';
          else if (!knownCategories[cat]) err = 'Unknown category "' + cat + '"';
          else if (!Number.isFinite(price) || price < 0) err = 'Invalid base_price';
          else if (disc !== null && (!Number.isFinite(disc) || disc < 0 || disc > price)) err = 'Invalid discount_price';
          else if (stockInvalid) err = 'Invalid stock_qty';
          if (!err) { existingSlugs[slug] = true; validCount++; }
          parsedItems.push({
            valid: !err, error: err,
            payload: {
              name: name, slug: slug, category_slug: cat, base_price: price,
              discount_price: disc, badge: obj.badge || null, min_order_qty: moq,
              short_description: obj.short_description || null, stock_qty: stock,
              is_active: false, is_archived: false
            }
          });
        }
        document.getElementById('impSummary').innerHTML = '<strong>' + validCount + '</strong> valid row(s), <strong>' + (parsedItems.length - validCount) + '</strong> skipped. Imported products start as hidden drafts.';
        document.getElementById('impPreviewWrap').innerHTML =
          '<table class="hba-table"><thead><tr><th>Name</th><th>Slug</th><th>Category</th><th>Price</th><th>Status</th></tr></thead><tbody>' +
          parsedItems.map(function (it) {
            return '<tr><td class="hba-cell-main">' + A.esc(it.payload.name || '—') + '</td><td class="hba-cell-sub">' + A.esc(it.payload.slug || '—') + '</td><td>' + A.esc(it.payload.category_slug) + '</td><td>' + (Number.isFinite(it.payload.base_price) ? A.fmtINR(it.payload.base_price) : '—') + '</td><td>' + (it.valid ? '<span class="hba-badge green">Valid</span>' : '<span class="hba-badge red">' + A.esc(it.error) + '</span>') + '</td></tr>';
          }).join('') + '</tbody></table>';
        document.getElementById('impCommit').disabled = validCount === 0;
      };
      reader.readAsText(file);
    });

    document.getElementById('impCommit').onclick = async function () {
      var toInsert = parsedItems.filter(function (x) { return x.valid; }).map(function (x) { return x.payload; });
      if (!toInsert.length) return;
      var btn = document.getElementById('impCommit');
      btn.disabled = true;
      btn.textContent = 'Importing…';
      var res = await A.client().from('products').insert(toInsert);
      if (res.error) { A.toast('Import failed: ' + res.error.message, 'err'); btn.disabled = false; btn.textContent = 'Import Valid Rows'; return; }
      A.closeDrawer();
      A.toast('Imported ' + toInsert.length + ' draft product(s)!', 'ok');
      loadAll();
    };
  }

  async function sendLowStockTelegramAlert() {
    var alerts = [];
    allVariationsFlat().forEach(function (x) {
      if (x.variation.is_active && x.variation.stock_qty <= x.variation.low_stock_threshold) {
        alerts.push({ label: x.product.name + ' (' + x.variation.sku + ')', stock_qty: x.variation.stock_qty, threshold: x.variation.low_stock_threshold });
      }
    });
    state.products.forEach(function (p) {
      var thr = p.low_stock_threshold != null ? Number(p.low_stock_threshold) : 5;
      if (!p.is_archived && p.is_active && p.category_slug !== 'theme_books' && p.stock_qty != null && p.stock_qty <= thr) {
        alerts.push({ label: p.name, stock_qty: p.stock_qty, threshold: thr });
      }
    });
    if (!alerts.length) { A.toast('All tracked items are above low-stock thresholds!', 'ok'); return; }
    var ok = await A.confirm({ title: 'Send low-stock Telegram alert?', message: 'Send alert for ' + alerts.length + ' low/out-of-stock item(s) to Telegram?', confirmText: 'Send Alert', danger: false });
    if (!ok) return;
    var cfg = global.HBL_CONFIG || {};
    var sess = await global.HBLAuth.getSession();
    if (!sess || !sess.access_token) { A.toast('Session expired.', 'err'); return; }
    try {
      var res = await fetch(cfg.SUPABASE_URL + '/functions/v1/telegram-notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: cfg.SUPABASE_ANON_KEY, Authorization: 'Bearer ' + sess.access_token },
        body: JSON.stringify({ action: 'event', event_type: 'low_stock_alert', metadata: { items: alerts } })
      });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      A.toast(data.status === 'skipped' ? data.reason : 'Low-stock alert sent to Telegram!', 'ok');
    } catch (err) {
      A.toast('Alert failed: ' + err.message, 'err');
    }
  }

  function renderProductStockTable() {
    var wrap = document.getElementById('invProductStockTable');
    if (!wrap) return;
    var q = state.search.toLowerCase().trim();
    var list = state.products.filter(function (p) {
      if (p.category_slug === 'theme_books' || p.is_archived) return false;
      if (state.stockCat !== 'all' && p.category_slug !== state.stockCat) return false;
      if (q && (p.name + ' ' + p.slug).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    if (!list.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No non-variant products match</strong></div>';
      return;
    }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Product</th><th>Category</th><th>Stock Qty</th><th>Min Threshold</th><th>Reason</th><th>Save</th></tr></thead><tbody>' +
      list.map(function (p) {
        var thrRow = p.low_stock_threshold != null ? Number(p.low_stock_threshold) : 5;
        var low = p.stock_qty != null && p.stock_qty <= thrRow;
        return '<tr>' +
          '<td class="hba-cell-main">' + A.esc(p.name) + '</td>' +
          '<td class="hba-cell-sub">' + A.esc(p.category_slug.replace(/_/g, ' ')) + '</td>' +
          '<td><input type="number" min="0" class="hba-input hba-num' + (low ? ' warn' : '') + '" data-ps-qty="' + A.esc(p.id) + '" value="' + (p.stock_qty != null ? Number(p.stock_qty) : '') + '" placeholder="Untracked" /></td>' +
          '<td><input type="number" min="0" class="hba-input hba-num" data-ps-thr="' + A.esc(p.id) + '" value="' + thrRow + '" /></td>' +
          '<td><input type="text" class="hba-input" data-ps-reason="' + A.esc(p.id) + '" placeholder="Restock / count" style="min-width:130px;" /></td>' +
          '<td><button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-ps-save="' + A.esc(p.id) + '">Save</button></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-ps-save]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (b.disabled) return;
        var id = b.getAttribute('data-ps-save');
        var prod = state.products.find(function (p) { return p.id === id; });
        if (!prod) return;
        var qtyInp = document.querySelector('[data-ps-qty="' + id + '"]');
        var thrInp = document.querySelector('[data-ps-thr="' + id + '"]');
        var reasonInp = document.querySelector('[data-ps-reason="' + id + '"]');
        var rawQty = qtyInp.value.trim();
        var rawThr = thrInp.value.trim();
        var parsedThr = parseInt(rawThr, 10);
        var thr = (rawThr !== '' && !isNaN(parsedThr) && parsedThr >= 0) ? parsedThr : 5;
        var curThr = prod.low_stock_threshold != null ? Number(prod.low_stock_threshold) : 5;
        var curQty = prod.stock_qty != null ? Number(prod.stock_qty) : null;
        var newQty = rawQty === '' ? null : Math.max(0, parseInt(rawQty, 10) || 0);
        var thrChanged = thr !== curThr;
        var qtyChanged = newQty !== null && newQty !== curQty;
        if (!thrChanged && !qtyChanged) {
          A.toast('No stock changes to save', 'ok');
          return;
        }
        var reason = reasonInp.value.trim() || 'Manual product stock update';
        b.disabled = true;
        b.textContent = 'Saving…';
        try {
          if (thrChanged) {
            var upd = await A.client().from('products').update({ low_stock_threshold: thr }).eq('id', id);
            if (upd.error) {
              thrInp.value = String(curThr);
              qtyInp.value = curQty != null ? String(curQty) : '';
              A.toast(upd.error.message, 'err');
              return;
            }
          }
          if (qtyChanged) {
            var adj = await A.client().rpc('admin_adjust_product_stock', { p_product_id: id, p_new_qty: newQty, p_reason: reason });
            if (adj.error) {
              qtyInp.value = curQty != null ? String(curQty) : '';
              thrInp.value = String(curThr);
              A.toast(adj.error.message, 'err');
              return;
            }
          }
          A.toast('Product stock saved', 'ok');
          await loadAll();
        } finally {
          if (b.isConnected) {
            b.disabled = false;
            b.textContent = 'Save';
          }
        }
      });
    });
  }

  async function safeDeleteProduct(id, btn) {
    if (_inFlight.delete) return;
    var p = state.products.find(function (x) { return x.id === id; });
    if (!p) return;
    _inFlight.delete = true;
    if (btn) btn.disabled = true;
    try {
      var ok = await A.confirm({
        title: 'Delete "' + p.name + '"?',
        message: 'This permanently deletes the product, its variations, age groups, and any unreferenced images from Supabase Storage. If referenced in past orders, deletion is safely blocked.',
        confirmText: 'Delete Product'
      });
      if (!ok) return;

      var res = await A.client().rpc('admin_delete_product_safe', { p_product_id: id });
      if (res.error) {
        A.toast(res.error.message, 'err');
        return;
      }
      var paths = (res.data && Array.isArray(res.data.unreferenced_storage_paths)) ? res.data.unreferenced_storage_paths : [];
      var storageMsg = '';
      if (paths.length) {
        var rm = await M.safeRemoveStoragePaths(paths, M.PUBLIC_BUCKET);
        storageMsg = ' · Cleaned ' + rm.removed + ' storage file(s).';
      }
      A.toast('Deleted "' + p.name + '"' + storageMsg, 'ok');
      A.refreshNotifications();
      await loadAll();
    } finally {
      _inFlight.delete = false;
      if (btn && btn.isConnected) btn.disabled = false;
    }
  }

  /* ═══════════════════════════════════════════════════════════
     PRODUCT EDITOR (Category-Adaptive Multi-Section Form)
     ═══════════════════════════════════════════════════════════ */
  function makeNewDraft(categorySlug) {
    var nextOrder = (state.products.filter(function (p) { return p.category_slug === categorySlug; }).length + 1) * 10;
    var base = {
      isNew: true,
      id: null,
      category_slug: categorySlug,
      name: '',
      slug: '',
      short_description: '',
      description: '',
      base_price: categorySlug === 'divine_stories' ? 75 : (categorySlug === 'return_gifts' ? 49 : (categorySlug === 'ocean_kits' ? 440 : 299)),
      discount_price: '',
      badge: '',
      fallback_emoji: categorySlug === 'ocean_kits' ? '🌊' : (categorySlug === 'divine_stories' ? '🪔' : (categorySlug === 'return_gifts' ? '🎁' : '📚')),
      is_featured: false,
      is_active: true,
      sort_order: nextOrder,
      min_order_qty: categorySlug === 'return_gifts' ? 10 : 1,
      is_customizable: categorySlug !== 'ocean_kits',
      default_image_url: '',
      default_thumbnail_url: '',
      default_image_path: '',
      attributes: {},
      age_groups: [],
      variations: [],
      images: [],
      included_items: [],
      pendingDeletePaths: [],
      activeStep: 'info'
    };
    if (categorySlug === 'theme_books') {
      base.attributes = { theme_name: '', material_type: 'paper', format_label: 'Activity Book', pages_info: 'A4 · 50 Pages', highlights: [] };
      var ag1 = { id: tempId('ag'), isNew: true, slug: '2-5', label: 'Age 2–5', min_age: 2, max_age: 5, sort_order: 10, is_active: true };
      var ag2 = { id: tempId('ag'), isNew: true, slug: '5-8', label: 'Age 5–8', min_age: 5, max_age: 8, sort_order: 20, is_active: true };
      var ag3 = { id: tempId('ag'), isNew: true, slug: '8-12', label: 'Age 8–12', min_age: 8, max_age: 12, sort_order: 30, is_active: true };
      base.age_groups = [ag1, ag2, ag3];
      base.variations = [
        { id: tempId('v'), isNew: true, age_group_id: ag1.id, material: 'paper', edition_type: 'standard', price_inr: 299, discount_price_inr: '', stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true },
        { id: tempId('v'), isNew: true, age_group_id: ag1.id, material: 'paper', edition_type: 'customized', price_inr: 399, discount_price_inr: '', stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true },
        { id: tempId('v'), isNew: true, age_group_id: ag2.id, material: 'paper', edition_type: 'standard', price_inr: 349, discount_price_inr: '', stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true },
        { id: tempId('v'), isNew: true, age_group_id: ag2.id, material: 'paper', edition_type: 'customized', price_inr: 449, discount_price_inr: '', stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true },
        { id: tempId('v'), isNew: true, age_group_id: ag3.id, material: 'paper', edition_type: 'standard', price_inr: 399, discount_price_inr: '', stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true },
        { id: tempId('v'), isNew: true, age_group_id: ag3.id, material: 'paper', edition_type: 'customized', price_inr: 499, discount_price_inr: '', stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true }
      ];
    } else if (categorySlug === 'ocean_kits') {
      base.attributes = { age_group: 'Ages 3–6 Years', worth_price: '', skills: [], freebies: [] };
      base.included_items = [{ id: tempId('it'), isNew: true, name: 'A5 Reusable Laminated Lesson Book', quantity: 1, image_url: '', thumbnail_url: '', image_path: '' }];
    } else if (categorySlug === 'divine_stories') {
      base.attributes = { series_name: '', deity_emoji: '🪔', series_color: '#7c2d12', learning_value: '', lesson_emoji: '✨', age_group: 'Ages 2–10' };
      base.variations = [
        { id: tempId('v'), isNew: true, age_group_id: null, material: 'standard', edition_type: 'standard', price_inr: 75, discount_price_inr: '', stock_qty: 9999, low_stock_threshold: 0, requires_name: false, requires_photo: false, sku: '', is_active: true },
        { id: tempId('v'), isNew: true, age_group_id: null, material: 'standard', edition_type: 'customized', price_inr: 90, discount_price_inr: '', stock_qty: 9999, low_stock_threshold: 0, requires_name: true, requires_photo: false, sku: '', is_active: true }
      ];
    } else if (categorySlug === 'return_gifts') {
      base.attributes = { price_tier: 'under100', print_type: 'Colour', is_premium: false, custom_tag_available: true, custom_name_options: ['Birthday Child Name', 'Custom Thank-You Card'] };
      base.included_items = [{ id: tempId('it'), isNew: true, name: 'Personalised activity sheets/book', quantity: 1, image_url: '', thumbnail_url: '', image_path: '' }];
    }
    return base;
  }

  function cloneProductToDraft(p) {
    return {
      isNew: false,
      id: p.id,
      category_slug: p.category_slug,
      name: p.name || '',
      slug: p.slug || '',
      short_description: p.short_description || '',
      description: p.description || '',
      base_price: p.base_price,
      discount_price: p.discount_price != null ? p.discount_price : '',
      badge: p.badge || '',
      fallback_emoji: p.fallback_emoji || '📚',
      is_featured: Boolean(p.is_featured),
      is_active: p.is_active !== false,
      sort_order: Number(p.sort_order || 100),
      min_order_qty: Number(p.min_order_qty || 1),
      is_customizable: Boolean(p.is_customizable),
      default_image_url: p.default_image_url || '',
      default_thumbnail_url: p.default_thumbnail_url || '',
      default_image_path: p.default_image_path || '',
      attributes: JSON.parse(JSON.stringify(p.attributes || {})),
      age_groups: (p.product_age_groups || []).map(function (a) { return Object.assign({}, a); }),
      variations: (p.product_variations || []).map(function (v) { return Object.assign({}, v); }),
      images: (p.product_images || []).map(function (i) { return Object.assign({}, i); }),
      included_items: (p.product_included_items || []).map(function (it) { return Object.assign({}, it); }),
      pendingDeletePaths: [],
      activeStep: 'info'
    };
  }

  function openProductEditor(product, categorySlug) {
    state.editor = product ? cloneProductToDraft(product) : makeNewDraft(categorySlug);
    renderEditorDrawer();
  }

  function editorStepsFor(cat) {
    if (cat === 'theme_books') {
      return [
        { id: 'info', label: '1. Product Info' },
        { id: 'images', label: '2. Standard, Customized & Age Images' },
        { id: 'variations', label: '3. Variations & Stock' }
      ];
    }
    if (cat === 'ocean_kits' || cat === 'return_gifts') {
      return [
        { id: 'info', label: '1. Product Info' },
        { id: 'items', label: "2. What's Included" },
        { id: 'images', label: '3. Images & Gallery' }
      ];
    }
    return [
      { id: 'info', label: '1. Story Details' },
      { id: 'images', label: '2. Cover & Preview Images' }
    ];
  }

  function imageGroupHtml(opts) {
    var d = state.editor;
    var imgs = d.images.filter(function (i) {
      return i.image_role === opts.role && (opts.ageGroupId ? i.age_group_id === opts.ageGroupId : true);
    }).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });

    var dzId = 'dz_' + opts.role + (opts.ageGroupId ? '_' + opts.ageGroupId : '');
    var progId = 'pg_' + opts.role + (opts.ageGroupId ? '_' + opts.ageGroupId : '');
    var msgId = 'mg_' + opts.role + (opts.ageGroupId ? '_' + opts.ageGroupId : '');

    var tilesHtml = imgs.length
      ? '<div class="hba-img-grid">' + imgs.map(function (img, idx) {
          var key = img.id;
          return '<div class="hba-img-tile ' + (img.is_primary ? 'is-primary' : '') + '">' +
            '<div class="hba-img-tile-media">' +
              '<img src="' + A.esc(imgSrc(img.thumbnail_url || img.public_url)) + '" alt="' + A.esc(img.alt_text || '') + '" />' +
              (img.is_primary ? '<span class="hba-img-role-chip">Main</span>' : '') +
            '</div>' +
            '<div class="hba-img-tile-meta">' + (img.width ? (img.width + '×' + img.height) : 'Image') + (img.file_size_bytes ? ' · ' + M.fmtBytes(img.file_size_bytes) : '') + '</div>' +
            '<div class="hba-img-tile-actions">' +
              '<div>' +
                '<button type="button" class="hba-mini-btn" data-img-mv="' + A.esc(key) + '" data-dir="-1" ' + (idx === 0 ? 'disabled' : '') + ' title="Move left">◀</button> ' +
                '<button type="button" class="hba-mini-btn" data-img-mv="' + A.esc(key) + '" data-dir="1" ' + (idx === imgs.length - 1 ? 'disabled' : '') + ' title="Move right">▶</button>' +
              '</div>' +
              '<div>' +
                '<button type="button" class="hba-mini-btn danger" data-img-rm="' + A.esc(key) + '" title="Remove">✕</button>' +
              '</div>' +
            '</div>' +
          '</div>';
        }).join('') + '</div>'
      : '<p class="hba-muted-sm" style="margin-top:8px;">No images uploaded yet in this section.</p>';

    return '<div class="hba-section-box">' +
      '<div class="hba-section-box-head">' +
        '<div><h4 class="hba-section-box-title">' + A.esc(opts.title) + '</h4>' +
        (opts.subtitle ? '<p class="hba-section-box-sub">' + A.esc(opts.subtitle) + '</p>' : '') + '</div>' +
      '</div>' +
      '<div class="hba-dropzone" id="' + A.esc(dzId) + '" data-role="' + A.esc(opts.role) + '" data-age-id="' + A.esc(opts.ageGroupId || '') + '">' +
        '<input type="file" accept="image/jpeg,image/png,image/webp" ' + (opts.multiple ? 'multiple' : '') + ' />' +
        '<strong>Drag &amp; drop ' + (opts.multiple ? 'image(s)' : 'an image') + ' here, or click to browse</strong>' +
        '<small>Auto-compressed to WebP + thumbnail · JPG, PNG, WebP (max 20 MB)</small>' +
      '</div>' +
      '<div class="hba-progress" id="' + A.esc(progId) + '" style="display:none;"><div class="hba-progress-fill"></div></div>' +
      '<div class="hba-upload-msg" id="' + A.esc(msgId) + '" style="display:none;"></div>' +
      tilesHtml +
    '</div>';
  }

  function renderInfoStepHtml(d) {
    var attrs = d.attributes || {};
    var catSpecific = '';

    if (d.category_slug === 'theme_books') {
      catSpecific =
        '<div class="hba-field"><label>Theme Name *</label><input id="edThemeName" class="hba-input" value="' + A.esc(attrs.theme_name || '') + '" placeholder="e.g. Ocean Adventure" /></div>' +
        '<div class="hba-field"><label>Default Material / Type</label><select id="edMaterialType" class="hba-select">' +
          '<option value="paper"' + (attrs.material_type !== 'reusable' ? ' selected' : '') + '>Standard Paper (Activity Book)</option>' +
          '<option value="reusable"' + (attrs.material_type === 'reusable' ? ' selected' : '') + '>Reusable Wipe &amp; Clean</option>' +
        '</select></div>' +
        '<div class="hba-field"><label>Pages / Format Info</label><input id="edPagesInfo" class="hba-input" value="' + A.esc(attrs.pages_info || '') + '" placeholder="e.g. A4 · 50 Pages" /></div>' +
        '<div class="hba-field"><label>Format Label</label><input id="edFormatLabel" class="hba-input" value="' + A.esc(attrs.format_label || '') + '" placeholder="Activity Book" /></div>' +
        '<div class="hba-field hba-form-full"><label>Highlights (one per line)</label><textarea id="edHighlights" class="hba-textarea" placeholder="Thick 250 GSM pages&#10;Free pencil & stickers">' + A.esc((attrs.highlights || []).join('\n')) + '</textarea></div>';
    } else if (d.category_slug === 'ocean_kits') {
      catSpecific =
        '<div class="hba-field"><label>Age Group *</label><input id="edAgeGroup" class="hba-input" value="' + A.esc(attrs.age_group || '') + '" placeholder="e.g. Ages 5–7 Years" /></div>' +
        '<div class="hba-field"><label>Worth Price / MRP (₹)</label><input type="number" min="0" id="edWorthPrice" class="hba-input" value="' + A.esc(attrs.worth_price || '') + '" placeholder="e.g. 850" /></div>' +
        '<div class="hba-field hba-form-full"><label>Skills Developed (comma-separated)</label><input id="edSkills" class="hba-input" value="' + A.esc((attrs.skills || []).join(', ')) + '" placeholder="Vocabulary, Logic, Focus" /></div>' +
        '<div class="hba-field hba-form-full"><label>Freebies (one per line)</label><textarea id="edFreebies" class="hba-textarea" placeholder="Free Pencil + Eraser + Crayon">' + A.esc((attrs.freebies || []).join('\n')) + '</textarea></div>';
    } else if (d.category_slug === 'divine_stories') {
      catSpecific =
        '<div class="hba-field"><label>Deity / Character / Series Name *</label><input id="edSeriesName" class="hba-input" value="' + A.esc(attrs.series_name || '') + '" placeholder="e.g. Krishna, Ganesha, Rama" /></div>' +
        '<div class="hba-field"><label>Learning Value / Theme *</label><input id="edLearningValue" class="hba-input" value="' + A.esc(attrs.learning_value || '') + '" placeholder="e.g. Courage & Kindness" /></div>' +
        '<div class="hba-field"><label>Age Group (optional)</label><input id="edAgeGroup" class="hba-input" value="' + A.esc(attrs.age_group || '') + '" placeholder="e.g. Ages 2–10" /></div>' +
        '<div class="hba-field"><label>Series Accent Color</label><input type="color" id="edSeriesColor" class="hba-input" style="height:38px;padding:3px;" value="' + A.esc(attrs.series_color || '#7c2d12') + '" /></div>';
    } else if (d.category_slug === 'return_gifts') {
      catSpecific =
        '<div class="hba-field"><label>Minimum Order Quantity (MOQ)</label><input type="number" min="1" id="edMinQty" class="hba-input" value="' + Number(d.min_order_qty || 10) + '" /></div>' +
        '<div class="hba-field"><label>Budget Tier</label><select id="edPriceTier" class="hba-select">' +
          '<option value="under50"' + (attrs.price_tier === 'under50' ? ' selected' : '') + '>Under ₹50</option>' +
          '<option value="under100"' + (attrs.price_tier === 'under100' ? ' selected' : '') + '>Under ₹100</option>' +
          '<option value="under200"' + (attrs.price_tier === 'under200' ? ' selected' : '') + '>Under ₹200</option>' +
          '<option value="premium"' + (attrs.price_tier === 'premium' ? ' selected' : '') + '>Premium</option>' +
        '</select></div>' +
        '<div class="hba-field"><label>Print Type</label><select id="edPrintType" class="hba-select">' +
          '<option value="Colour"' + (attrs.print_type === 'Colour' ? ' selected' : '') + '>Colour</option>' +
          '<option value="B/W"' + (attrs.print_type === 'B/W' ? ' selected' : '') + '>B/W</option>' +
        '</select></div>' +
        '<div class="hba-field"><label>Highlight Pack</label><label class="hba-check" style="margin-top:8px;"><input type="checkbox" id="edIsPremium" ' + (attrs.is_premium ? 'checked' : '') + ' /> Mark as Premium Pack</label></div>' +
        '<div class="hba-field hba-form-full"><label>Custom Name / Tag Options (one per line)</label><textarea id="edCustomOpts" class="hba-textarea" placeholder="Birthday Child Name&#10;Guest Name List&#10;Custom Thank-You Card">' + A.esc((attrs.custom_name_options || []).join('\n')) + '</textarea></div>';
    }

    var isDivBook = d.category_slug === 'divine_stories' && attrs.sub_type !== 'devotional_special' && attrs.sub_type !== 'devotional_combo';
    var priceFieldsHtml;
    if (isDivBook) {
      var divStdVar = (d.variations || []).find(function (v) { return v.edition_type === 'standard'; });
      var divCustVar = (d.variations || []).find(function (v) { return v.edition_type === 'customized'; });
      var divStdPrice = divStdVar ? divStdVar.price_inr : (d.base_price || 75);
      var divCustPrice = divCustVar ? divCustVar.price_inr : 90;
      priceFieldsHtml =
        '<div class="hba-field"><label>Standard Edition Price (₹) *</label><input type="number" min="1" step="1" id="edDivStdPrice" class="hba-input" value="' + A.esc(divStdPrice) + '" required /><div class="hba-cell-sub">Without personalisation (default ₹75).</div></div>' +
        '<div class="hba-field"><label>Customized Edition Price (₹) *</label><input type="number" min="1" step="1" id="edDivCustPrice" class="hba-input" value="' + A.esc(divCustPrice) + '" required /><div class="hba-cell-sub">Child name required · Photo upload optional (default ₹90).</div></div>';
    } else {
      priceFieldsHtml =
        '<div class="hba-field"><label>Price (₹) *</label><input type="number" min="0" step="1" id="edPrice" class="hba-input" value="' + A.esc(d.base_price) + '" required /></div>' +
        '<div class="hba-field"><label>Discounted Price (₹ optional)</label><input type="number" min="0" step="1" id="edDiscPrice" class="hba-input" value="' + A.esc(d.discount_price) + '" placeholder="Leave blank if no discount" /></div>';
    }

    return '<div class="hba-form-grid">' +
      '<div class="hba-field"><label>Product Name *</label><input id="edName" class="hba-input" value="' + A.esc(d.name) + '" placeholder="Enter product name" required /></div>' +
      '<div class="hba-field"><label>URL Slug *</label><input id="edSlug" class="hba-input" value="' + A.esc(d.slug) + '" placeholder="auto-generated-slug" ' + (!d.isNew ? 'readonly' : '') + ' /></div>' +
      priceFieldsHtml +
      '<div class="hba-field"><label>Badge / Label</label><input id="edBadge" class="hba-input" value="' + A.esc(d.badge || '') + '" placeholder="Popular, New, Best Value…" /></div>' +
      '<div class="hba-field"><label>Display Order</label><input type="number" id="edSort" class="hba-input" value="' + Number(d.sort_order || 100) + '" /></div>' +
      '<div class="hba-field"><label>Fallback Emoji</label><input id="edEmoji" class="hba-input" value="' + A.esc(d.fallback_emoji || '') + '" maxlength="6" /></div>' +
      '<div class="hba-field"><label>Visibility &amp; Options</label>' +
        '<div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:6px;">' +
          '<label class="hba-check"><input type="checkbox" id="edActive" ' + (d.is_active ? 'checked' : '') + ' /> Active</label>' +
          '<label class="hba-check"><input type="checkbox" id="edFeatured" ' + (d.is_featured ? 'checked' : '') + ' /> Featured</label>' +
          '<label class="hba-check"><input type="checkbox" id="edCustom" ' + (d.is_customizable ? 'checked' : '') + ' /> Customisable</label>' +
        '</div></div>' +
      catSpecific +
      '<div class="hba-field hba-form-full"><label>Short Description</label><textarea id="edShortDesc" class="hba-textarea" style="min-height:56px;" placeholder="Concise summary for cards & SEO">' + A.esc(d.short_description || '') + '</textarea></div>' +
      '<div class="hba-field hba-form-full"><label>Full Description</label><textarea id="edDesc" class="hba-textarea" placeholder="Detailed description shown on the product page">' + A.esc(d.description || '') + '</textarea></div>' +
    '</div>';
  }

  function renderImagesStepHtml(d) {
    if (d.category_slug === 'theme_books') {
      var ageBlocks = d.age_groups.map(function (ag) {
        return '<div class="hba-repeater-card">' +
          '<div class="hba-section-box-head">' +
            '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">' +
              '<input type="text" class="hba-input" style="width:150px;" data-ag-label="' + A.esc(ag.id) + '" value="' + A.esc(ag.label) + '" placeholder="e.g. Age 2–5" />' +
              '<input type="text" class="hba-input" style="width:96px;" data-ag-slug="' + A.esc(ag.id) + '" value="' + A.esc(ag.slug) + '" placeholder="2-5" ' + (!ag.isNew ? 'readonly' : '') + ' />' +
            '</div>' +
            '<button type="button" class="hba-btn hba-btn-sm hba-btn-danger" data-ag-rm="' + A.esc(ag.id) + '">Remove Age Group</button>' +
          '</div>' +
          imageGroupHtml({ title: ag.label + ' — Main Cover Image', role: 'age_main', ageGroupId: ag.id, multiple: false }) +
          imageGroupHtml({ title: ag.label + ' — Preview Gallery Images', role: 'age_gallery', ageGroupId: ag.id, multiple: true }) +
        '</div>';
      }).join('');

      return '' +
        imageGroupHtml({ title: 'Default Product Cover (Fallback)', subtitle: 'Shown initially and whenever a selected variation has no separate image.', role: 'default', multiple: false }) +
        '<h3 style="margin:16px 0 8px;font-size:0.95rem;">A. Standard Version Images</h3>' +
        imageGroupHtml({ title: 'Standard — Main Cover Image', role: 'standard_main', multiple: false }) +
        imageGroupHtml({ title: 'Standard — Gallery / Preview Images', subtitle: 'Allow multiple images. Reorder with arrows.', role: 'standard_gallery', multiple: true }) +
        '<h3 style="margin:16px 0 8px;font-size:0.95rem;">B. Customized Version Images</h3>' +
        imageGroupHtml({ title: 'Customized — Main Cover Image', subtitle: 'Represents the personalised version of the book.', role: 'customized_main', multiple: false }) +
        imageGroupHtml({ title: 'Customized — Gallery / Preview Images', role: 'customized_gallery', multiple: true }) +
        '<div class="hba-section-box-head" style="margin-top:18px;">' +
          '<div><h3 style="margin:0;font-size:0.95rem;">C. Age-wise Versions (Fully Configurable)</h3><p class="hba-section-box-sub">Add or remove age groups and upload dedicated images for each.</p></div>' +
          '<button type="button" class="hba-btn hba-btn-sm hba-btn-honey" id="edAddAgeGroupBtn">+ Add Age Group</button>' +
        '</div>' +
        (ageBlocks || '<div class="hba-empty">No age groups yet. Click "+ Add Age Group" above.</div>');
    }

    return '' +
      imageGroupHtml({ title: 'Main Product Cover Image', subtitle: 'Displayed on product listings, homepage cards, and as default detail cover.', role: 'default', multiple: false }) +
      imageGroupHtml({ title: 'Additional Gallery / Preview Images', subtitle: 'Upload multiple preview pages or lifestyle shots. Use arrows to reorder.', role: 'gallery', multiple: true });
  }

  function renderIncludedItemsStepHtml(d) {
    var rows = d.included_items.map(function (it, idx) {
      var thumb = it.thumbnail_url || it.image_url;
      return '<div class="hba-item-row" data-item-id="' + A.esc(it.id) + '">' +
        '<div class="hba-item-thumb" title="Click to upload optional item image">' +
          (thumb ? '<img src="' + A.esc(imgSrc(thumb)) + '" alt="" />' : '📷') +
          '<input type="file" accept="image/jpeg,image/png,image/webp" data-item-img="' + A.esc(it.id) + '" style="position:absolute;inset:0;opacity:0;cursor:pointer;" />' +
        '</div>' +
        '<div>' +
          '<input type="text" class="hba-input" style="width:100%;margin-bottom:4px;" data-item-name="' + A.esc(it.id) + '" value="' + A.esc(it.name) + '" placeholder="Item name (e.g. A4 Maze Book)" />' +
          '<input type="text" class="hba-input" style="width:100%;font-size:0.78rem;padding:5px 8px;" data-item-desc="' + A.esc(it.id) + '" value="' + A.esc(it.description || '') + '" placeholder="Optional short description" />' +
        '</div>' +
        '<input type="number" min="1" class="hba-input" data-item-qty="' + A.esc(it.id) + '" value="' + Number(it.quantity || 1) + '" title="Quantity" />' +
        '<div class="hba-order-btns">' +
          '<button type="button" class="hba-mini-btn" data-item-mv="' + A.esc(it.id) + '" data-dir="-1" ' + (idx === 0 ? 'disabled' : '') + '>▲</button>' +
          '<button type="button" class="hba-mini-btn" data-item-mv="' + A.esc(it.id) + '" data-dir="1" ' + (idx === d.included_items.length - 1 ? 'disabled' : '') + '>▼</button>' +
          '<button type="button" class="hba-mini-btn danger" data-item-rm="' + A.esc(it.id) + '">✕</button>' +
        '</div>' +
      '</div>';
    }).join('');

    return '<div class="hba-section-box">' +
      '<div class="hba-section-box-head">' +
        '<div><h4 class="hba-section-box-title">What\'s Included</h4><p class="hba-section-box-sub">Add multiple items and click the camera square to optionally upload an individual image.</p></div>' +
        '<button type="button" class="hba-btn hba-btn-sm hba-btn-honey" id="edAddIncludedBtn">+ Add Item</button>' +
      '</div>' +
      (rows || '<div class="hba-empty">No included items added yet.</div>') +
      '<div id="edItemUploadStatus" class="hba-upload-msg" style="display:none;"></div>' +
    '</div>';
  }

  function renderVariationsStepHtml(d) {
    var agOpts = function (selId) {
      return d.age_groups.map(function (ag) {
        return '<option value="' + A.esc(ag.id) + '"' + (ag.id === selId ? ' selected' : '') + '>' + A.esc(ag.label) + '</option>';
      }).join('');
    };

    var rows = d.variations.map(function (v) {
      return '<tr>' +
        '<td><select class="hba-select" data-var-ag="' + A.esc(v.id) + '">' + agOpts(v.age_group_id) + '</select></td>' +
        '<td><select class="hba-select" data-var-mat="' + A.esc(v.id) + '">' +
          '<option value="paper"' + (v.material === 'paper' ? ' selected' : '') + '>Paper</option>' +
          '<option value="reusable"' + (v.material === 'reusable' ? ' selected' : '') + '>Reusable</option>' +
        '</select></td>' +
        '<td><select class="hba-select" data-var-ed="' + A.esc(v.id) + '">' +
          '<option value="standard"' + (v.edition_type === 'standard' ? ' selected' : '') + '>Standard</option>' +
          '<option value="customized"' + (v.edition_type === 'customized' ? ' selected' : '') + '>Customized</option>' +
        '</select></td>' +
        '<td><input type="number" min="1" class="hba-input hba-num" data-var-price="' + A.esc(v.id) + '" value="' + Number(v.price_inr || 299) + '" /></td>' +
        '<td><input type="number" min="0" class="hba-input hba-num" data-var-disc="' + A.esc(v.id) + '" value="' + A.esc(v.discount_price_inr != null ? v.discount_price_inr : '') + '" placeholder="—" /></td>' +
        '<td><input type="number" min="0" class="hba-input hba-num" data-var-stock="' + A.esc(v.id) + '" value="' + Number(v.stock_qty || 0) + '" /></td>' +
        '<td><input type="checkbox" data-var-active="' + A.esc(v.id) + '" ' + (v.is_active !== false ? 'checked' : '') + ' /></td>' +
        '<td><button type="button" class="hba-mini-btn danger" data-var-rm="' + A.esc(v.id) + '">✕</button></td>' +
      '</tr>';
    }).join('');

    return '<div class="hba-section-box">' +
      '<div class="hba-section-box-head">' +
        '<div><h4 class="hba-section-box-title">Pricing &amp; Stock Variations</h4><p class="hba-section-box-sub">Prices are enforced server-side during checkout. Customers never override pricing.</p></div>' +
        '<div class="hba-toolbar-group">' +
          '<button type="button" class="hba-btn hba-btn-sm" id="edAutoGenVarsBtn">Auto-fill Age × Edition</button>' +
          '<button type="button" class="hba-btn hba-btn-sm hba-btn-honey" id="edAddVarBtn">+ Add Variation</button>' +
        '</div>' +
      '</div>' +
      '<div class="hba-table-wrap"><table class="hba-table"><thead><tr>' +
        '<th>Age Group</th><th>Material</th><th>Edition</th><th>Price ₹</th><th>Discount ₹</th><th>Stock</th><th>On</th><th></th>' +
      '</tr></thead><tbody>' + (rows || '<tr><td colspan="8" style="text-align:center;color:var(--text-muted);">No variations yet.</td></tr>') + '</tbody></table></div>' +
    '</div>';
  }

  function syncDraftFromDom() {
    var d = state.editor;
    if (!d) return;
    var val = function (id) { var el = document.getElementById(id); return el ? el.value : undefined; };
    var chk = function (id) { var el = document.getElementById(id); return el ? el.checked : undefined; };

    if (val('edName') !== undefined) d.name = val('edName').trim();
    if (val('edSlug') !== undefined && d.isNew) d.slug = slugify(val('edSlug'));
    if (val('edPrice') !== undefined) d.base_price = Number(val('edPrice') || 0);
    if (val('edDiscPrice') !== undefined) d.discount_price = val('edDiscPrice') === '' ? '' : Number(val('edDiscPrice'));
    if (val('edBadge') !== undefined) d.badge = val('edBadge').trim();
    if (val('edSort') !== undefined) d.sort_order = parseInt(val('edSort'), 10) || 100;
    if (val('edEmoji') !== undefined) d.fallback_emoji = val('edEmoji').trim();
    if (chk('edActive') !== undefined) d.is_active = chk('edActive');
    if (chk('edFeatured') !== undefined) d.is_featured = chk('edFeatured');
    if (chk('edCustom') !== undefined) d.is_customizable = chk('edCustom');
    if (val('edShortDesc') !== undefined) d.short_description = val('edShortDesc').trim();
    if (val('edDesc') !== undefined) d.description = val('edDesc').trim();

    d.attributes = d.attributes || {};
    if (val('edThemeName') !== undefined) d.attributes.theme_name = val('edThemeName').trim();
    if (val('edMaterialType') !== undefined) d.attributes.material_type = val('edMaterialType');
    if (val('edPagesInfo') !== undefined) d.attributes.pages_info = val('edPagesInfo').trim();
    if (val('edFormatLabel') !== undefined) d.attributes.format_label = val('edFormatLabel').trim();
    if (val('edHighlights') !== undefined) d.attributes.highlights = parseList(val('edHighlights'));
    if (val('edAgeGroup') !== undefined) d.attributes.age_group = val('edAgeGroup').trim();
    if (val('edWorthPrice') !== undefined) d.attributes.worth_price = val('edWorthPrice') === '' ? null : Number(val('edWorthPrice'));
    if (val('edSkills') !== undefined) d.attributes.skills = parseList(val('edSkills'));
    if (val('edFreebies') !== undefined) d.attributes.freebies = parseList(val('edFreebies'));
    if (val('edSeriesName') !== undefined) d.attributes.series_name = val('edSeriesName').trim();
    if (val('edLearningValue') !== undefined) d.attributes.learning_value = val('edLearningValue').trim();
    if (val('edSeriesColor') !== undefined) d.attributes.series_color = val('edSeriesColor');
    if (val('edDivStdPrice') !== undefined || val('edDivCustPrice') !== undefined) {
      d.variations = d.variations || [];
      var spVal = Math.max(1, Number(val('edDivStdPrice') || d.base_price || 75));
      var cpVal = Math.max(1, Number(val('edDivCustPrice') || 90));
      d.base_price = spVal;
      var sVar = d.variations.find(function (v) { return v.edition_type === 'standard'; });
      if (sVar) sVar.price_inr = spVal;
      else d.variations.push({ id: tempId('v'), isNew: true, age_group_id: null, material: 'standard', edition_type: 'standard', price_inr: spVal, discount_price_inr: '', stock_qty: 9999, low_stock_threshold: 0, requires_name: false, requires_photo: false, sku: '', is_active: true });
      var cVar = d.variations.find(function (v) { return v.edition_type === 'customized'; });
      if (cVar) cVar.price_inr = cpVal;
      else d.variations.push({ id: tempId('v'), isNew: true, age_group_id: null, material: 'standard', edition_type: 'customized', price_inr: cpVal, discount_price_inr: '', stock_qty: 9999, low_stock_threshold: 0, requires_name: true, requires_photo: false, sku: '', is_active: true });
    }
    if (val('edMinQty') !== undefined) d.min_order_qty = Math.max(1, parseInt(val('edMinQty'), 10) || 10);
    if (val('edPriceTier') !== undefined) d.attributes.price_tier = val('edPriceTier');
    if (val('edPrintType') !== undefined) d.attributes.print_type = val('edPrintType');
    if (chk('edIsPremium') !== undefined) d.attributes.is_premium = chk('edIsPremium');
    if (val('edCustomOpts') !== undefined) d.attributes.custom_name_options = parseList(val('edCustomOpts'));

    // Sync age group edits
    document.querySelectorAll('[data-ag-label]').forEach(function (el) {
      var ag = d.age_groups.find(function (x) { return x.id === el.getAttribute('data-ag-label'); });
      if (ag) ag.label = el.value.trim();
    });
    document.querySelectorAll('[data-ag-slug]').forEach(function (el) {
      var ag = d.age_groups.find(function (x) { return x.id === el.getAttribute('data-ag-slug'); });
      if (ag && ag.isNew) ag.slug = slugify(el.value);
    });

    // Sync included items edits
    document.querySelectorAll('[data-item-name]').forEach(function (el) {
      var it = d.included_items.find(function (x) { return x.id === el.getAttribute('data-item-name'); });
      if (it) it.name = el.value.trim();
    });
    document.querySelectorAll('[data-item-desc]').forEach(function (el) {
      var it = d.included_items.find(function (x) { return x.id === el.getAttribute('data-item-desc'); });
      if (it) it.description = el.value.trim();
    });
    document.querySelectorAll('[data-item-qty]').forEach(function (el) {
      var it = d.included_items.find(function (x) { return x.id === el.getAttribute('data-item-qty'); });
      if (it) it.quantity = Math.max(1, parseInt(el.value, 10) || 1);
    });

    // Sync variations edits
    document.querySelectorAll('[data-var-ag]').forEach(function (el) {
      var v = d.variations.find(function (x) { return x.id === el.getAttribute('data-var-ag'); });
      if (v) v.age_group_id = el.value;
    });
    document.querySelectorAll('[data-var-mat]').forEach(function (el) {
      var v = d.variations.find(function (x) { return x.id === el.getAttribute('data-var-mat'); });
      if (v) v.material = el.value;
    });
    document.querySelectorAll('[data-var-ed]').forEach(function (el) {
      var v = d.variations.find(function (x) { return x.id === el.getAttribute('data-var-ed'); });
      if (v) v.edition_type = el.value;
    });
    document.querySelectorAll('[data-var-price]').forEach(function (el) {
      var v = d.variations.find(function (x) { return x.id === el.getAttribute('data-var-price'); });
      if (v) v.price_inr = Math.max(0, Number(el.value || 0));
    });
    document.querySelectorAll('[data-var-disc]').forEach(function (el) {
      var v = d.variations.find(function (x) { return x.id === el.getAttribute('data-var-disc'); });
      if (v) v.discount_price_inr = el.value === '' ? '' : Math.max(0, Number(el.value));
    });
    document.querySelectorAll('[data-var-stock]').forEach(function (el) {
      var v = d.variations.find(function (x) { return x.id === el.getAttribute('data-var-stock'); });
      if (v) v.stock_qty = Math.max(0, parseInt(el.value, 10) || 0);
    });
    document.querySelectorAll('[data-var-active]').forEach(function (el) {
      var v = d.variations.find(function (x) { return x.id === el.getAttribute('data-var-active'); });
      if (v) v.is_active = el.checked;
    });
  }

  function renderEditorDrawer() {
    var d = state.editor;
    if (!d) return;
    var steps = editorStepsFor(d.category_slug);
    var catMeta = TAB_META[d.category_slug] || { title: d.category_slug };

    var stepHtml = '';
    if (d.activeStep === 'info') stepHtml = renderInfoStepHtml(d);
    else if (d.activeStep === 'images') stepHtml = renderImagesStepHtml(d);
    else if (d.activeStep === 'items') stepHtml = renderIncludedItemsStepHtml(d);
    else if (d.activeStep === 'variations') stepHtml = renderVariationsStepHtml(d);

    A.openDrawer({
      wide: true,
      title: (d.isNew ? 'Add New ' : 'Edit ') + (d.name || catMeta.title),
      subtitle: 'Category: ' + catMeta.title + ' · Images upload to Supabase Storage as optimized WebP',
      bodyHtml:
        '<div id="edError" class="hba-alert err" style="display:none;"></div>' +
        '<div class="hba-editor-steps">' +
          steps.map(function (s) {
            return '<button type="button" class="hba-step-pill ' + (d.activeStep === s.id ? 'active' : '') + '" data-ed-step="' + s.id + '">' + A.esc(s.label) + '</button>';
          }).join('') +
        '</div>' +
        stepHtml,
      footerHtml:
        '<button type="button" class="hba-btn" id="edPreviewBtn">Preview on Website</button>' +
        '<div style="flex:1;"></div>' +
        '<button type="button" class="hba-btn" id="edCancelBtn">Cancel</button>' +
        '<button type="button" class="hba-btn hba-btn-honey" id="edSaveBtn">' + (d.isNew ? 'Create Product' : 'Save Changes') + '</button>'
    });

    bindEditorEvents();
  }

  function bindEditorEvents() {
    var d = state.editor;
    var body = document.getElementById('hbaDrawerBody');

    // Step switch
    body.querySelectorAll('[data-ed-step]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        syncDraftFromDom();
        d.activeStep = btn.getAttribute('data-ed-step');
        renderEditorDrawer();
      });
    });

    // Auto-slug from name on new product
    var nameInp = document.getElementById('edName');
    var slugInp = document.getElementById('edSlug');
    if (nameInp && slugInp && d.isNew) {
      nameInp.addEventListener('input', function () {
        if (!slugInp.dataset.manual) {
          slugInp.value = slugify(nameInp.value);
        }
      });
      slugInp.addEventListener('input', function () { slugInp.dataset.manual = '1'; });
    }

    // Bind dropzones
    body.querySelectorAll('.hba-dropzone').forEach(function (dz) {
      var role = dz.getAttribute('data-role');
      var ageId = dz.getAttribute('data-age-id') || null;
      var multiple = Boolean(dz.querySelector('input[multiple]'));
      var prog = document.getElementById('pg_' + role + (ageId ? '_' + ageId : ''));
      var progFill = prog ? prog.querySelector('.hba-progress-fill') : null;
      var msg = document.getElementById('mg_' + role + (ageId ? '_' + ageId : ''));

      M.bindDropzone(dz, {
        multiple: multiple,
        onFiles: async function (files) {
          syncDraftFromDom();
          var slugForPath = d.slug || slugify(d.name) || 'new-product';
          var ag = ageId ? d.age_groups.find(function (x) { return x.id === ageId; }) : null;

          if (prog) prog.style.display = 'block';
          if (msg) { msg.style.display = 'block'; msg.className = 'hba-upload-msg'; }

          for (var i = 0; i < files.length; i++) {
            try {
              var up = await M.uploadProductImage(files[i], {
                categorySlug: d.category_slug,
                productSlug: slugForPath,
                imageRole: role,
                ageGroupSlug: ag ? (ag.slug || slugify(ag.label)) : '',
                preset: 'product',
                altText: d.name || slugForPath,
                onProgress: function (pct, text) {
                  if (progFill) progFill.style.width = pct + '%';
                  if (msg) msg.textContent = (files.length > 1 ? '[' + (i + 1) + '/' + files.length + '] ' : '') + text;
                }
              });

              var isSingle = !multiple;
              if (isSingle) {
                d.images.filter(function (im) {
                  return im.image_role === role && (ageId ? im.age_group_id === ageId : true);
                }).forEach(function (old) {
                  if (old.storage_path) d.pendingDeletePaths.push(old.storage_path);
                  if (old.thumbnail_path) d.pendingDeletePaths.push(old.thumbnail_path);
                });
                d.images = d.images.filter(function (im) {
                  return !(im.image_role === role && (ageId ? im.age_group_id === ageId : true));
                });
              }

              d.images.push({
                id: tempId('img'),
                isNew: true,
                image_role: role,
                age_group_id: ageId,
                storage_bucket: up.bucket,
                storage_path: up.storage_path,
                thumbnail_path: up.thumbnail_path,
                public_url: up.public_url,
                thumbnail_url: up.thumbnail_url,
                alt_text: up.alt_text,
                width: up.width,
                height: up.height,
                file_size_bytes: up.file_size_bytes,
                mime_type: up.mime_type,
                sort_order: (d.images.length + 1) * 10,
                is_primary: isSingle
              });

              if (role === 'default') {
                d.default_image_url = up.public_url;
                d.default_thumbnail_url = up.thumbnail_url;
                d.default_image_path = up.storage_path;
              }
              if (msg) { msg.className = 'hba-upload-msg ok'; }
            } catch (err) {
              if (msg) { msg.className = 'hba-upload-msg err'; msg.textContent = err.message; }
              A.toast(err.message, 'err');
            }
          }
          renderEditorDrawer();
        }
      });
    });

    // Image remove / reorder
    body.querySelectorAll('[data-img-rm]').forEach(function (b) {
      b.addEventListener('click', function () {
        syncDraftFromDom();
        var id = b.getAttribute('data-img-rm');
        var im = d.images.find(function (x) { return x.id === id; });
        if (im) {
          if (im.storage_path) d.pendingDeletePaths.push(im.storage_path);
          if (im.thumbnail_path) d.pendingDeletePaths.push(im.thumbnail_path);
          if (im.image_role === 'default' && d.default_image_path === im.storage_path) {
            d.default_image_url = ''; d.default_thumbnail_url = ''; d.default_image_path = '';
          }
        }
        d.images = d.images.filter(function (x) { return x.id !== id; });
        renderEditorDrawer();
      });
    });
    body.querySelectorAll('[data-img-mv]').forEach(function (b) {
      b.addEventListener('click', function () {
        syncDraftFromDom();
        var id = b.getAttribute('data-img-mv');
        var dir = parseInt(b.getAttribute('data-dir'), 10);
        var target = d.images.find(function (x) { return x.id === id; });
        if (!target) return;
        var group = d.images.filter(function (x) {
          return x.image_role === target.image_role && (x.age_group_id || null) === (target.age_group_id || null);
        }).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
        var idx = group.findIndex(function (x) { return x.id === id; });
        var swap = idx + dir;
        if (swap < 0 || swap >= group.length) return;
        var tmp = group[idx].sort_order;
        group[idx].sort_order = group[swap].sort_order;
        group[swap].sort_order = tmp;
        renderEditorDrawer();
      });
    });

    // Age groups add / remove
    var addAgBtn = document.getElementById('edAddAgeGroupBtn');
    if (addAgBtn) {
      addAgBtn.addEventListener('click', function () {
        syncDraftFromDom();
        var idx = d.age_groups.length + 1;
        d.age_groups.push({
          id: tempId('ag'), isNew: true, slug: 'age-' + idx, label: 'Age Group ' + idx,
          min_age: null, max_age: null, sort_order: idx * 10, is_active: true
        });
        renderEditorDrawer();
      });
    }
    body.querySelectorAll('[data-ag-rm]').forEach(function (b) {
      b.addEventListener('click', function () {
        syncDraftFromDom();
        var agId = b.getAttribute('data-ag-rm');
        d.images.filter(function (im) { return im.age_group_id === agId; }).forEach(function (old) {
          if (old.storage_path) d.pendingDeletePaths.push(old.storage_path);
          if (old.thumbnail_path) d.pendingDeletePaths.push(old.thumbnail_path);
        });
        d.images = d.images.filter(function (im) { return im.age_group_id !== agId; });
        d.variations = d.variations.filter(function (v) { return v.age_group_id !== agId; });
        d.age_groups = d.age_groups.filter(function (ag) { return ag.id !== agId; });
        renderEditorDrawer();
      });
    });

    // Included items add / remove / move / image upload
    var addItBtn = document.getElementById('edAddIncludedBtn');
    if (addItBtn) {
      addItBtn.addEventListener('click', function () {
        syncDraftFromDom();
        d.included_items.push({ id: tempId('it'), isNew: true, name: '', description: '', quantity: 1, image_url: '', thumbnail_url: '', image_path: '' });
        renderEditorDrawer();
      });
    }
    body.querySelectorAll('[data-item-rm]').forEach(function (b) {
      b.addEventListener('click', function () {
        syncDraftFromDom();
        var id = b.getAttribute('data-item-rm');
        var it = d.included_items.find(function (x) { return x.id === id; });
        if (it && it.image_path) d.pendingDeletePaths.push(it.image_path);
        d.included_items = d.included_items.filter(function (x) { return x.id !== id; });
        renderEditorDrawer();
      });
    });
    body.querySelectorAll('[data-item-mv]').forEach(function (b) {
      b.addEventListener('click', function () {
        syncDraftFromDom();
        var id = b.getAttribute('data-item-mv');
        var dir = parseInt(b.getAttribute('data-dir'), 10);
        var idx = d.included_items.findIndex(function (x) { return x.id === id; });
        var swap = idx + dir;
        if (swap < 0 || swap >= d.included_items.length) return;
        var tmp = d.included_items[idx];
        d.included_items[idx] = d.included_items[swap];
        d.included_items[swap] = tmp;
        renderEditorDrawer();
      });
    });
    body.querySelectorAll('[data-item-img]').forEach(function (inp) {
      inp.addEventListener('change', async function () {
        var file = inp.files && inp.files[0];
        if (!file) return;
        syncDraftFromDom();
        var id = inp.getAttribute('data-item-img');
        var it = d.included_items.find(function (x) { return x.id === id; });
        if (!it) return;
        var msg = document.getElementById('edItemUploadStatus');
        if (msg) { msg.style.display = 'block'; msg.className = 'hba-upload-msg'; msg.textContent = 'Compressing & uploading item image…'; }
        try {
          var up = await M.uploadProductImage(file, {
            categorySlug: d.category_slug,
            productSlug: d.slug || slugify(d.name) || 'product',
            imageRole: 'included_item',
            preset: 'item',
            altText: it.name || 'Included item'
          });
          if (it.image_path) d.pendingDeletePaths.push(it.image_path);
          it.image_url = up.public_url;
          it.thumbnail_url = up.thumbnail_url;
          it.image_path = up.storage_path;
          A.toast('Item image uploaded', 'ok');
          renderEditorDrawer();
        } catch (err) {
          if (msg) { msg.className = 'hba-upload-msg err'; msg.textContent = err.message; }
          A.toast(err.message, 'err');
        }
      });
    });

    // Variations add / remove / auto-generate
    var addVarBtn = document.getElementById('edAddVarBtn');
    if (addVarBtn) {
      addVarBtn.addEventListener('click', function () {
        syncDraftFromDom();
        var firstAg = d.age_groups[0];
        d.variations.push({
          id: tempId('v'), isNew: true, age_group_id: firstAg ? firstAg.id : null,
          material: (d.attributes && d.attributes.material_type) || 'paper',
          edition_type: 'standard', price_inr: Number(d.base_price || 299), discount_price_inr: '',
          stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true
        });
        renderEditorDrawer();
      });
    }
    var autoVarBtn = document.getElementById('edAutoGenVarsBtn');
    if (autoVarBtn) {
      autoVarBtn.addEventListener('click', function () {
        syncDraftFromDom();
        var mat = (d.attributes && d.attributes.material_type) || 'paper';
        var base = Number(d.base_price || 299);
        d.age_groups.forEach(function (ag, idx) {
          ['standard', 'customized'].forEach(function (ed) {
            var exists = d.variations.some(function (v) {
              return v.age_group_id === ag.id && v.material === mat && v.edition_type === ed;
            });
            if (!exists) {
              d.variations.push({
                id: tempId('v'), isNew: true, age_group_id: ag.id, material: mat, edition_type: ed,
                price_inr: base + idx * 50 + (ed === 'customized' ? 100 : 0),
                discount_price_inr: '', stock_qty: 15, low_stock_threshold: 5, sku: '', is_active: true
              });
            }
          });
        });
        renderEditorDrawer();
      });
    }
    body.querySelectorAll('[data-var-rm]').forEach(function (b) {
      b.addEventListener('click', function () {
        syncDraftFromDom();
        d.variations = d.variations.filter(function (v) { return v.id !== b.getAttribute('data-var-rm'); });
        renderEditorDrawer();
      });
    });

    // Footer actions
    document.getElementById('edCancelBtn').addEventListener('click', function () { state.editor = null; A.closeDrawer(); });
    document.getElementById('edPreviewBtn').addEventListener('click', function () {
      syncDraftFromDom();
      openPreviewModal({
        name: d.name || 'Untitled Product',
        slug: d.slug,
        category_slug: d.category_slug,
        short_description: d.short_description,
        description: d.description,
        base_price: d.base_price,
        discount_price: d.discount_price === '' ? null : d.discount_price,
        badge: d.badge,
        fallback_emoji: d.fallback_emoji,
        min_order_qty: d.min_order_qty,
        default_image_url: d.default_image_url,
        default_thumbnail_url: d.default_thumbnail_url,
        attributes: d.attributes,
        product_age_groups: d.age_groups,
        product_variations: d.variations,
        product_images: d.images,
        product_included_items: d.included_items
      });
    });
    document.getElementById('edSaveBtn').addEventListener('click', saveEditorProduct);
  }

  async function saveEditorProduct() {
    syncDraftFromDom();
    var d = state.editor;
    var errEl = document.getElementById('edError');
    errEl.style.display = 'none';
    var fail = function (msg) { errEl.textContent = msg; errEl.style.display = 'block'; A.toast(msg, 'err'); };

    if (!d.name) return fail('Product name is required.');
    var slug = slugify(d.slug || d.name);
    if (!slug) return fail('A valid URL slug is required.');
    if (!Number.isFinite(Number(d.base_price)) || Number(d.base_price) < 0) return fail('Price must be 0 or greater.');
    if (d.discount_price !== '' && Number(d.discount_price) > Number(d.base_price)) {
      return fail('Discounted price cannot exceed the regular price.');
    }

    // Duplicate slug check on create
    if (d.isNew) {
      var dup = state.products.some(function (p) { return p.slug === slug; });
      if (dup) return fail('A product with slug "' + slug + '" already exists. Please use a unique name or slug.');
    }

    var saveBtn = document.getElementById('edSaveBtn');
    saveBtn.disabled = true;
    saveBtn.textContent = 'Saving…';

    var c = A.client();
    try {
      // 1. Upsert product row
      var defaultImgRow = d.images.find(function (i) { return i.image_role === 'default'; });
      var prodPayload = {
        slug: slug,
        category_slug: d.category_slug,
        name: d.name,
        short_description: d.short_description || null,
        description: d.description || null,
        base_price: Number(d.base_price),
        discount_price: d.discount_price === '' ? null : Number(d.discount_price),
        badge: d.badge || null,
        fallback_emoji: d.fallback_emoji || '📚',
        is_featured: Boolean(d.is_featured),
        is_active: Boolean(d.is_active),
        sort_order: (d.sort_order != null && d.sort_order !== '' && Number.isFinite(Number(d.sort_order))) ? Number(d.sort_order) : 100,
        min_order_qty: Math.max(1, Number(d.min_order_qty || 1)),
        is_customizable: Boolean(d.is_customizable),
        default_image_url: defaultImgRow ? defaultImgRow.public_url : (d.default_image_url || null),
        default_thumbnail_url: defaultImgRow ? defaultImgRow.thumbnail_url : (d.default_thumbnail_url || null),
        default_image_path: defaultImgRow ? defaultImgRow.storage_path : (d.default_image_path || null),
        attributes: d.attributes || {}
      };

      var prodId = d.id;
      if (d.isNew) {
        var ins = await c.from('products').insert(prodPayload).select('id').single();
        if (ins.error) throw ins.error;
        prodId = ins.data.id;
        // QA-Audit V2 BUG-016: Mark product persisted immediately so retry after a child-row error won't hit duplicate slug
        d.isNew = false;
        d.id = prodId;
      } else {
        var upd = await c.from('products').update(prodPayload).eq('id', prodId);
        if (upd.error) throw upd.error;
      }

      // 2. Sync Age Groups (Theme books)
      var agIdMap = {}; // tempId/realId -> realUUID
      if (d.category_slug === 'theme_books') {
        var existingAgIds = d.age_groups.filter(function (a) { return isRealUuid(a.id); }).map(function (a) { return a.id; });
        var curAgRes = await c.from('product_age_groups').select('id').eq('product_id', prodId);
        if (curAgRes.error) throw curAgRes.error;
        var toDelAg = (curAgRes.data || []).map(function (r) { return r.id; }).filter(function (id) { return existingAgIds.indexOf(id) === -1; });
        if (toDelAg.length) {
          var delAg = await c.from('product_age_groups').delete().in('id', toDelAg);
          if (delAg.error) throw delAg.error;
        }

        for (var i = 0; i < d.age_groups.length; i++) {
          var ag = d.age_groups[i];
          var agPayload = {
            product_id: prodId,
            slug: slugify(ag.slug || ag.label || ('age-' + (i + 1))),
            label: ag.label || ('Age ' + (i + 1)),
            sort_order: (i + 1) * 10,
            is_active: true
          };
          if (isRealUuid(ag.id)) {
            var uAg = await c.from('product_age_groups').update(agPayload).eq('id', ag.id);
            if (uAg.error) throw uAg.error;
            agIdMap[ag.id] = ag.id;
          } else {
            var iAg = await c.from('product_age_groups').insert(agPayload).select('id').single();
            if (iAg.error) throw iAg.error;
            agIdMap[ag.id] = iAg.data.id;
          }
        }
      }

      // 3. Sync Variations (Theme Books + Divine Stories Standard/Customized)
      if (d.category_slug === 'divine_stories' && d.attributes.sub_type !== 'devotional_special' && d.attributes.sub_type !== 'devotional_combo' && d.variations.length) {
        var keepDivVarIds = d.variations.filter(function (v) { return isRealUuid(v.id); }).map(function (v) { return v.id; });
        var curDivVarRes = await c.from('product_variations').select('id').eq('product_id', prodId);
        if (curDivVarRes.error) throw curDivVarRes.error;
        var toDelDivVar = (curDivVarRes.data || []).map(function (r) { return r.id; }).filter(function (id) { return keepDivVarIds.indexOf(id) === -1; });
        if (toDelDivVar.length) {
          var delDivVar = await c.from('product_variations').delete().in('id', toDelDivVar);
          if (delDivVar.error) throw delDivVar.error;
        }
        for (var dj = 0; dj < d.variations.length; dj++) {
          var dv = d.variations[dj];
          var dEd = dv.edition_type === 'customized' ? 'customized' : 'standard';
          var dSku = (dv.sku && dv.sku.trim())
            ? dv.sku.trim().toUpperCase()
            : (slug + '-' + (dEd === 'customized' ? 'CST' : 'STD')).toUpperCase();
          var dvPayload = {
            product_id: prodId,
            age_group_id: null,
            sku: dSku,
            material: dv.material || 'standard',
            edition_type: dEd,
            age_label: d.attributes.age_group || 'Ages 2–10',
            label: dEd === 'customized' ? 'Customized Edition' : 'Standard Edition',
            price_inr: Math.max(1, Number(dv.price_inr || (dEd === 'customized' ? 90 : d.base_price || 75))),
            discount_price_inr: dv.discount_price_inr === '' || dv.discount_price_inr == null ? null : Number(dv.discount_price_inr),
            stock_qty: dv.stock_qty != null ? Math.max(0, parseInt(dv.stock_qty, 10) || 0) : 9999,
            low_stock_threshold: dv.low_stock_threshold != null ? Math.max(0, parseInt(dv.low_stock_threshold, 10) || 0) : 0,
            requires_name: dEd === 'customized',
            requires_photo: false,
            is_active: dv.is_active !== false,
            sort_order: dEd === 'customized' ? 20 : 10
          };
          if (isRealUuid(dv.id)) {
            var uDv = await c.from('product_variations').update(dvPayload).eq('id', dv.id);
            if (uDv.error) throw uDv.error;
          } else {
            var iDv = await c.from('product_variations').insert(dvPayload);
            if (iDv.error) throw iDv.error;
          }
        }
      } else if (d.category_slug === 'theme_books') {
        var keepVarIds = d.variations.filter(function (v) { return isRealUuid(v.id); }).map(function (v) { return v.id; });
        var curVarRes = await c.from('product_variations').select('id').eq('product_id', prodId);
        if (curVarRes.error) throw curVarRes.error;
        var toDelVar = (curVarRes.data || []).map(function (r) { return r.id; }).filter(function (id) { return keepVarIds.indexOf(id) === -1; });
        if (toDelVar.length) {
          var delVar = await c.from('product_variations').delete().in('id', toDelVar);
          if (delVar.error) throw delVar.error;
        }

        for (var j = 0; j < d.variations.length; j++) {
          var v = d.variations[j];
          var realAgId = v.age_group_id ? (agIdMap[v.age_group_id] || (isRealUuid(v.age_group_id) ? v.age_group_id : null)) : null;
          var agObj = d.age_groups.find(function (a) { return a.id === v.age_group_id; });
          var agSlug = agObj ? slugify(agObj.slug || agObj.label) : 'gen';
          var sku = v.sku && v.sku.trim()
            ? v.sku.trim().toUpperCase()
            : (slug + '-' + (v.material === 'reusable' ? 'REU' : 'PAP') + '-' + agSlug.replace(/-/g, '') + '-' + (v.edition_type === 'customized' ? 'CST' : 'STD')).toUpperCase();
          var vPayload = {
            product_id: prodId,
            age_group_id: realAgId,
            sku: sku,
            material: v.material || 'paper',
            edition_type: v.edition_type || 'standard',
            age_label: agObj ? agObj.label : null,
            label: (agObj ? agObj.label + ' · ' : '') + (v.edition_type === 'customized' ? 'Customized' : 'Standard'),
            price_inr: Math.max(1, Number(v.price_inr || d.base_price || 299)),
            discount_price_inr: v.discount_price_inr === '' || v.discount_price_inr == null ? null : Number(v.discount_price_inr),
            stock_qty: Math.max(0, parseInt(v.stock_qty, 10) || 0),
            low_stock_threshold: (v.low_stock_threshold !== '' && v.low_stock_threshold != null && !isNaN(parseInt(v.low_stock_threshold, 10))) ? Math.max(0, parseInt(v.low_stock_threshold, 10)) : 5,
            requires_name: v.edition_type === 'customized',
            requires_photo: v.edition_type === 'customized',
            is_active: v.is_active !== false,
            sort_order: (j + 1) * 10
          };
          if (isRealUuid(v.id)) {
            var uV = await c.from('product_variations').update(vPayload).eq('id', v.id);
            if (uV.error) throw uV.error;
          } else {
            var iV = await c.from('product_variations').insert(vPayload);
            if (iV.error) throw iV.error;
          }
        }
      }

      // 4. Sync Images
      var keepImgIds = d.images.filter(function (im) { return isRealUuid(im.id); }).map(function (im) { return im.id; });
      var curImgRes = await c.from('product_images').select('id').eq('product_id', prodId);
      if (curImgRes.error) throw curImgRes.error;
      var toDelImg = (curImgRes.data || []).map(function (r) { return r.id; }).filter(function (id) { return keepImgIds.indexOf(id) === -1; });
      if (toDelImg.length) {
        var delImg = await c.from('product_images').delete().in('id', toDelImg);
        if (delImg.error) throw delImg.error;
      }

      for (var k = 0; k < d.images.length; k++) {
        var im = d.images[k];
        var realImgAgId = im.age_group_id ? (agIdMap[im.age_group_id] || (isRealUuid(im.age_group_id) ? im.age_group_id : null)) : null;
        var imPayload = {
          product_id: prodId,
          age_group_id: realImgAgId,
          image_role: im.image_role,
          storage_bucket: im.storage_bucket || M.PUBLIC_BUCKET,
          storage_path: im.storage_path || '',
          thumbnail_path: im.thumbnail_path || null,
          public_url: im.public_url,
          thumbnail_url: im.thumbnail_url || null,
          alt_text: im.alt_text || d.name,
          width: im.width || null,
          height: im.height || null,
          file_size_bytes: im.file_size_bytes || null,
          mime_type: im.mime_type || 'image/webp',
          sort_order: Number(im.sort_order || (k + 1) * 10),
          is_primary: Boolean(im.is_primary)
        };
        if (isRealUuid(im.id)) {
          var uI = await c.from('product_images').update({ sort_order: imPayload.sort_order, is_primary: imPayload.is_primary, age_group_id: realImgAgId }).eq('id', im.id);
          if (uI.error) throw uI.error;
        } else {
          var iI = await c.from('product_images').insert(imPayload);
          if (iI.error) throw iI.error;
        }
      }

      // 5. Sync Included Items (Ocean Kits / Return Gifts)
      if (d.category_slug === 'ocean_kits' || d.category_slug === 'return_gifts') {
        var validItems = d.included_items.filter(function (it) { return it.name && it.name.trim(); });
        var keepItIds = validItems.filter(function (it) { return isRealUuid(it.id); }).map(function (it) { return it.id; });
        var curItRes = await c.from('product_included_items').select('id').eq('product_id', prodId);
        if (curItRes.error) throw curItRes.error;
        var toDelIt = (curItRes.data || []).map(function (r) { return r.id; }).filter(function (id) { return keepItIds.indexOf(id) === -1; });
        if (toDelIt.length) {
          var delIt = await c.from('product_included_items').delete().in('id', toDelIt);
          if (delIt.error) throw delIt.error;
        }

        for (var m = 0; m < validItems.length; m++) {
          var it = validItems[m];
          var itPayload = {
            product_id: prodId,
            name: it.name.trim(),
            description: it.description || null,
            quantity: Math.max(1, Number(it.quantity || 1)),
            image_url: it.image_url || null,
            thumbnail_url: it.thumbnail_url || null,
            image_path: it.image_path || null,
            sort_order: (m + 1) * 10
          };
          if (isRealUuid(it.id)) {
            var uIt = await c.from('product_included_items').update(itPayload).eq('id', it.id);
            if (uIt.error) throw uIt.error;
          } else {
            var iIt = await c.from('product_included_items').insert(itPayload);
            if (iIt.error) throw iIt.error;
          }
        }
      }

      // 6. Clean up replaced/removed unreferenced storage objects safely
      if (d.pendingDeletePaths && d.pendingDeletePaths.length) {
        await M.safeRemoveStoragePaths(d.pendingDeletePaths, M.PUBLIC_BUCKET);
      }

      state.editor = null;
      A.closeDrawer();
      A.toast(d.isNew ? 'Product created & published!' : 'Product updated!', 'ok');
      A.refreshNotifications();
      loadAll();
    } catch (err) {
      fail('Save failed: ' + (err.message || err));
      saveBtn.disabled = false;
      saveBtn.textContent = d.isNew ? 'Create Product' : 'Save Changes';
    }
  }

  /* ═══════════════════════════════════════════════════════════
     LIVE STOREFRONT PREVIEW MODAL (With Dynamic Variation Gallery)
     ═══════════════════════════════════════════════════════════ */
  function openPreviewModal(p) {
    var selEdition = null;
    var selAgeId = null;
    var ageGroups = p.product_age_groups || [];
    var items = p.product_included_items || [];

    function renderPreview() {
      var gallery = C.resolveGalleryForSelection(p, p.product_images || [], {
        editionType: selEdition,
        ageGroupId: selAgeId,
        priority: selAgeId ? 'age' : 'edition'
      });
      var main = gallery[0] || { url: A.url('/images/logo/logo.png'), alt: p.name };
      var priceVal = C.effectivePrice(p.base_price, p.discount_price);

      var controls = '';
      if (p.category_slug === 'theme_books') {
        controls =
          '<div style="margin:12px 0;">' +
            '<div style="font-size:0.75rem;font-weight:700;color:var(--text-muted);margin-bottom:6px;">Edition Preview:</div>' +
            '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">' +
              '<button type="button" class="hba-chip-btn ' + (!selEdition && !selAgeId ? 'active' : '') + '" data-pv-reset="1">Default</button>' +
              '<button type="button" class="hba-chip-btn ' + (selEdition === 'standard' && !selAgeId ? 'active' : '') + '" data-pv-ed="standard">Standard</button>' +
              '<button type="button" class="hba-chip-btn ' + (selEdition === 'customized' && !selAgeId ? 'active' : '') + '" data-pv-ed="customized">Customized</button>' +
            '</div>' +
            (ageGroups.length
              ? '<div style="font-size:0.75rem;font-weight:700;color:var(--text-muted);margin-bottom:6px;">Age Group Preview:</div>' +
                '<div style="display:flex;gap:6px;flex-wrap:wrap;">' + ageGroups.map(function (ag) {
                  return '<button type="button" class="hba-chip-btn ' + (selAgeId === ag.id ? 'active' : '') + '" data-pv-ag="' + A.esc(ag.id) + '">' + A.esc(ag.label) + '</button>';
                }).join('') + '</div>'
              : '') +
          '</div>';
      }

      var includedHtml = items.length
        ? '<div style="margin-top:12px;"><div style="font-size:0.78rem;font-weight:700;margin-bottom:6px;">What\'s Included:</div>' +
          items.map(function (it) {
            return '<div style="display:flex;align-items:center;gap:8px;padding:4px 0;font-size:0.82rem;">' +
              (it.thumbnail_url || it.image_url ? '<img src="' + A.esc(imgSrc(it.thumbnail_url || it.image_url)) + '" style="width:28px;height:28px;border-radius:6px;object-fit:cover;" />' : '<span>✔</span>') +
              '<span>' + A.esc(it.name) + (it.quantity > 1 ? ' × ' + it.quantity : '') + '</span></div>';
          }).join('') + '</div>'
        : '';

      var liveLink = isRealUuid(p.id) && p.slug
        ? '<a href="' + A.url('/products/' + encodeURIComponent(p.slug)) + '" target="_blank" rel="noopener" class="hba-btn hba-btn-sm">Open Live Page ↗</a>'
        : '';

      A.openDrawer({
        wide: true,
        title: 'Storefront Preview: ' + p.name,
        subtitle: 'Click edition or age options to verify dynamic image switching',
        bodyHtml:
          '<div class="hba-preview-grid">' +
            '<div>' +
              '<div class="hba-preview-main"><img id="pvMainImg" src="' + A.esc(main.url) + '" alt="' + A.esc(main.alt) + '" /></div>' +
              (gallery.length > 1
                ? '<div class="hba-preview-thumbs">' + gallery.map(function (g, i) {
                    return '<img src="' + A.esc(g.thumbUrl) + '" data-pv-thumb="' + A.esc(g.url) + '" class="' + (i === 0 ? 'active' : '') + '" />';
                  }).join('') + '</div>'
                : '') +
            '</div>' +
            '<div>' +
              (p.badge ? '<span class="hba-badge amber">' + A.esc(p.badge) + '</span>' : '') +
              '<h2 style="margin:8px 0 6px;font-size:1.35rem;">' + A.esc(p.name) + '</h2>' +
              '<div style="font-size:1.25rem;font-weight:800;color:var(--accent-green);margin-bottom:8px;">' + A.fmtINR(priceVal) +
                (p.discount_price != null && Number(p.discount_price) < Number(p.base_price) ? ' <small style="text-decoration:line-through;color:var(--text-muted);font-size:0.85rem;">' + A.fmtINR(p.base_price) + '</small>' : '') +
              '</div>' +
              '<p style="color:var(--text-secondary);font-size:0.86rem;line-height:1.55;">' + A.esc(p.description || p.short_description || 'No description added yet.') + '</p>' +
              controls + includedHtml +
            '</div>' +
          '</div>',
        footerHtml:
          (state.editor ? '<button type="button" class="hba-btn hba-btn-primary" id="pvBackBtn">← Back to Editor</button>' : '') +
          liveLink +
          '<button type="button" class="hba-btn" id="pvCloseBtn">Close</button>'
      });

      var body = document.getElementById('hbaDrawerBody');
      body.querySelectorAll('[data-pv-thumb]').forEach(function (th) {
        th.addEventListener('click', function () {
          document.getElementById('pvMainImg').src = th.getAttribute('data-pv-thumb');
          body.querySelectorAll('[data-pv-thumb]').forEach(function (x) { x.classList.toggle('active', x === th); });
        });
      });
      body.querySelectorAll('[data-pv-reset]').forEach(function (b) { b.onclick = function () { selEdition = null; selAgeId = null; renderPreview(); }; });
      body.querySelectorAll('[data-pv-ed]').forEach(function (b) { b.onclick = function () { selEdition = b.getAttribute('data-pv-ed'); selAgeId = null; renderPreview(); }; });
      body.querySelectorAll('[data-pv-ag]').forEach(function (b) { b.onclick = function () { selAgeId = b.getAttribute('data-pv-ag'); renderPreview(); }; });
      var back = document.getElementById('pvBackBtn');
      if (back) back.onclick = function () { renderEditorDrawer(); };
      document.getElementById('pvCloseBtn').onclick = function () { A.closeDrawer(); };
    }
    renderPreview();
  }

  /* ═══════════════════════════════════════════════════════════
     STOCK & VARIATIONS MATRIX TAB
     ═══════════════════════════════════════════════════════════ */
  function filteredVars() {
    var q = state.search.toLowerCase().trim();
    return allVariationsFlat().filter(function (x) {
      var p = x.product;
      var v = x.variation;
      if (state.stockCat !== 'all' && p.category_slug !== state.stockCat) return false;
      if (state.stockMat !== 'all' && v.material !== state.stockMat) return false;
      if (state.stockEd !== 'all' && v.edition_type !== state.stockEd) return false;
      if (state.stockLvl === 'low' && !(v.stock_qty > 0 && v.stock_qty <= v.low_stock_threshold)) return false;
      if (state.stockLvl === 'out' && v.stock_qty !== 0) return false;
      if (state.stockLvl === 'inactive' && v.is_active) return false;
      if (q && (p.name + ' ' + v.sku + ' ' + (v.age_label || '')).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderStockTable() {
    var rows = filteredVars();
    var wrap = document.getElementById('invStockTable');
    var pager = document.getElementById('invStockPager');
    renderProductStockTable();
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No matching variations</strong>Adjust filters or add variations inside a product.</div>';
      pager.style.display = 'none';
      return;
    }
    var slice = rows.slice((state.stockPage - 1) * PAGE_SIZE, state.stockPage * PAGE_SIZE);
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Product / SKU</th><th>Age Group</th><th>Material</th><th>Edition</th><th>Price ₹</th><th>Stock</th><th>On</th><th>Save</th></tr></thead><tbody>' +
      slice.map(function (x) {
        var p = x.product; var v = x.variation;
        var sc = v.stock_qty === 0 ? 'bad' : (v.stock_qty <= v.low_stock_threshold ? 'warn' : '');
        return '<tr>' +
          '<td><div class="hba-cell-main">' + A.esc(p.name) + '</div><div class="hba-cell-sub">' + A.esc(v.sku) + '</div></td>' +
          '<td>' + A.esc(v.age_label || '—') + '</td>' +
          '<td>' + A.esc(v.material) + '</td>' +
          '<td><span class="hba-badge ' + (v.edition_type === 'customized' ? 'purple' : 'blue') + '">' + A.esc(v.edition_type) + '</span></td>' +
          '<td><input type="number" min="1" class="hba-input hba-num" data-sv-price="' + A.esc(v.id) + '" value="' + Number(v.price_inr) + '" /></td>' +
          '<td><input type="number" min="0" class="hba-input hba-num ' + sc + '" data-sv-stock="' + A.esc(v.id) + '" value="' + Number(v.stock_qty) + '" /></td>' +
          '<td><input type="checkbox" data-sv-on="' + A.esc(v.id) + '" ' + (v.is_active ? 'checked' : '') + ' /></td>' +
          '<td><button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-sv-save="' + A.esc(v.id) + '">Save</button></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-sv-save]').forEach(function (b) {
      b.addEventListener('click', async function () {
        if (b.disabled) return;
        var id = b.getAttribute('data-sv-save');
        var item = allVariationsFlat().find(function (x) { return x.variation.id === id; });
        if (!item) return;
        var price = Number(document.querySelector('[data-sv-price="' + id + '"]').value);
        var rawStock = String(document.querySelector('[data-sv-stock="' + id + '"]').value || '').trim();
        var stock = parseInt(rawStock, 10);
        var active = document.querySelector('[data-sv-on="' + id + '"]').checked;
        if (!Number.isFinite(price) || price <= 0) { A.toast('Price must be > 0', 'err'); return; }
        if (rawStock === '' || !Number.isInteger(stock) || stock < 0) { A.toast('Stock must be a whole number >= 0', 'err'); return; }
        b.disabled = true;
        b.textContent = 'Saving…';
        try {
          var u = await A.client().from('product_variations').update({ price_inr: price, is_active: active }).eq('id', id);
          if (u.error) { A.toast(u.error.message, 'err'); return; }
          if (stock !== item.variation.stock_qty) {
            var s = await A.client().rpc('admin_adjust_variation_stock', { p_variation_id: id, p_new_qty: stock, p_reason: 'Admin Inventory update' });
            if (s.error) { A.toast(s.error.message, 'err'); return; }
          }
          A.toast('Saved ' + item.variation.sku, 'ok');
          await loadAll();
        } finally {
          if (b.isConnected) {
            b.disabled = false;
            b.textContent = 'Save';
          }
        }
      });
    });

    var totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (rows.length <= PAGE_SIZE) { pager.style.display = 'none'; return; }
    pager.style.display = 'flex';
    pager.innerHTML = '<span>Showing ' + ((state.stockPage - 1) * PAGE_SIZE + 1) + '–' + Math.min(state.stockPage * PAGE_SIZE, rows.length) + ' of ' + rows.length + '</span>' +
      '<div class="hba-pagination-btns"><button type="button" class="hba-btn hba-btn-sm" id="svPrev" ' + (state.stockPage <= 1 ? 'disabled' : '') + '>Prev</button><button type="button" class="hba-btn hba-btn-sm" id="svNext" ' + (state.stockPage >= totalPages ? 'disabled' : '') + '>Next</button></div>';
    document.getElementById('svPrev').onclick = function () { if (state.stockPage > 1) { state.stockPage--; renderStockTable(); } };
    document.getElementById('svNext').onclick = function () { if (state.stockPage < totalPages) { state.stockPage++; renderStockTable(); } };
  }

  /* ═══════════════════════════════════════════════════════════
     CATEGORIES & AUDIT LOG TABS
     ═══════════════════════════════════════════════════════════ */
  function renderCategoriesTable() {
    var wrap = document.getElementById('invCategoriesTable');
    if (state.errors.categories) {
      wrap.innerHTML = '<div class="hba-alert err" style="margin:12px 18px;">Could not load categories: ' + A.esc(state.errors.categories) + ' <button type="button" class="hba-btn hba-btn-sm" data-inv-retry="1" style="margin-left:8px;">Retry</button></div>';
      wrap.querySelector('[data-inv-retry]').addEventListener('click', loadAll);
      return;
    }
    wrap.innerHTML = state.categories.length
      ? '<table class="hba-table"><thead><tr><th>Category</th><th>Slug</th><th>Description</th><th>Order</th><th>Status</th><th>Edit</th></tr></thead><tbody>' +
        state.categories.map(function (c) {
          return '<tr>' +
            '<td class="hba-cell-main">' + A.esc((c.icon ? c.icon + ' ' : '') + c.label) + '</td>' +
            '<td class="hba-cell-sub">' + A.esc(c.slug) + '</td>' +
            '<td class="hba-cell-sub">' + A.esc(c.description || '—') + '</td>' +
            '<td>' + (c.sort_order || 0) + '</td>' +
            '<td>' + (c.is_active ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Hidden</span>') + '</td>' +
            '<td><button type="button" class="hba-btn hba-btn-sm" data-cat-edit="' + A.esc(c.slug) + '">Edit</button></td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No categories found</strong></div>';
    wrap.querySelectorAll('[data-cat-edit]').forEach(function (b) {
      b.addEventListener('click', function () {
        var cat = state.categories.find(function (x) { return x.slug === b.getAttribute('data-cat-edit'); });
        if (cat) openCategoryDrawer(cat);
      });
    });
  }

  function openCategoryDrawer(cat) {
    var isEdit = Boolean(cat);
    var cObj = cat || { slug: '', label: '', description: '', icon: '📦', sort_order: 100, is_active: true };
    A.openDrawer({
      title: isEdit ? 'Edit Category: ' + cObj.label : 'Add Category',
      subtitle: 'Supports future product categories without schema changes.',
      bodyHtml:
        '<form id="catDrawerForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Label *</label><input id="cdLabel" class="hba-input" value="' + A.esc(cObj.label) + '" required /></div>' +
          '<div class="hba-field"><label>Slug *</label><input id="cdSlug" class="hba-input" value="' + A.esc(cObj.slug) + '" ' + (isEdit ? 'readonly' : 'required') + ' /></div>' +
          '<div class="hba-field"><label>Icon Emoji</label><input id="cdIcon" class="hba-input" value="' + A.esc(cObj.icon || '') + '" /></div>' +
          '<div class="hba-field"><label>Sort Order</label><input type="number" id="cdSort" class="hba-input" value="' + Number(cObj.sort_order || 100) + '" /></div>' +
          '<div class="hba-field hba-form-full"><label>Description</label><textarea id="cdDesc" class="hba-textarea">' + A.esc(cObj.description || '') + '</textarea></div>' +
          '<div class="hba-field hba-form-full"><label class="hba-check"><input type="checkbox" id="cdActive" ' + (cObj.is_active !== false ? 'checked' : '') + ' /> Active on storefront</label></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">' + (isEdit ? 'Save Category' : 'Create Category') + '</button></div>' +
        '</form>'
    });
    document.getElementById('catDrawerForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (_inFlight.categorySave) return;
      var submitBtn = ev.target.querySelector('button[type="submit"]');
      var origText = submitBtn ? submitBtn.textContent : '';
      var payload = {
        label: document.getElementById('cdLabel').value.trim(),
        icon: document.getElementById('cdIcon').value.trim() || null,
        sort_order: parseInt(document.getElementById('cdSort').value, 10) || 100,
        description: document.getElementById('cdDesc').value.trim() || null,
        is_active: document.getElementById('cdActive').checked,
        kind: 'unified'
      };
      _inFlight.categorySave = true;
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Saving…'; }
      try {
        var res;
        if (isEdit) {
          res = await A.client().from('product_categories').update(payload).eq('slug', cObj.slug);
        } else {
          payload.slug = document.getElementById('cdSlug').value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
          res = await A.client().from('product_categories').insert(payload);
        }
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer();
        A.toast(isEdit ? 'Category updated' : 'Category created', 'ok');
        await loadAll();
      } finally {
        _inFlight.categorySave = false;
        if (submitBtn && submitBtn.isConnected) {
          submitBtn.disabled = false;
          submitBtn.textContent = origText;
        }
      }
    });
  }

  function renderAuditTable() {
    var wrap = document.getElementById('invAuditTable');
    if (state.errors.adjustments) {
      wrap.innerHTML = '<div class="hba-alert err" style="margin:12px 18px;">Could not load stock audit log: ' + A.esc(state.errors.adjustments) + ' <button type="button" class="hba-btn hba-btn-sm" data-inv-retry="1" style="margin-left:8px;">Retry</button></div>';
      wrap.querySelector('[data-inv-retry]').addEventListener('click', loadAll);
      return;
    }
    var allV = allVariationsFlat();
    wrap.innerHTML = state.adjustments.length
      ? '<table class="hba-table"><thead><tr><th>Variation SKU</th><th>Reason</th><th>Change</th><th>New Qty</th><th>By</th><th>Date</th></tr></thead><tbody>' +
        state.adjustments.map(function (a) {
          var hit = a.product_variation_id ? allV.find(function (x) { return x.variation.id === a.product_variation_id; }) : null;
          var pHit = (!hit && a.product_id) ? state.products.find(function (p) { return p.id === a.product_id; }) : null;
          var label = hit ? hit.variation.sku : (pHit ? pHit.name : 'Item');
          return '<tr>' +
            '<td class="hba-cell-main">' + A.esc(label) + '</td>' +
            '<td>' + A.esc(a.reason) + (a.order_ref ? ' <span class="hba-cell-sub">(' + A.esc(a.order_ref) + ')</span>' : '') + '</td>' +
            '<td><span class="hba-badge ' + (a.delta < 0 ? 'red' : 'green') + '">' + (a.delta > 0 ? '+' : '') + a.delta + '</span></td>' +
            '<td><strong>' + a.new_qty + '</strong></td>' +
            '<td class="hba-cell-sub">' + A.esc(a.changed_by || '') + '</td>' +
            '<td class="hba-cell-sub">' + A.fmtDateTime(a.created_at) + '</td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No stock adjustments yet</strong></div>';
  }

  A.onReady(function () {
    document.querySelectorAll('[data-inv-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-inv-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; state.stockPage = 1; render(); }, 180));

    document.getElementById('invProdStatusFilter').addEventListener('change', function (e) { state.statusFilter = e.target.value; renderCategoryTable(); });
    document.getElementById('invAddProductBtn').addEventListener('click', function () { openProductEditor(null, state.tab); });
    document.getElementById('invBulkPriceBtn').addEventListener('click', openBulkPriceDrawer);
    document.getElementById('invImportCsvBtn').addEventListener('click', openCsvImportDrawer);
    document.getElementById('invSendLowStockAlertBtn').addEventListener('click', sendLowStockTelegramAlert);
    document.getElementById('invAddCatBtn').addEventListener('click', function () { openCategoryDrawer(null); });

    ['invStockCatFilter', 'invStockMatFilter', 'invStockEdFilter', 'invStockLvlFilter'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function () {
        state.stockCat = document.getElementById('invStockCatFilter').value;
        state.stockMat = document.getElementById('invStockMatFilter').value;
        state.stockEd = document.getElementById('invStockEdFilter').value;
        state.stockLvl = document.getElementById('invStockLvlFilter').value;
        state.stockPage = 1;
        renderStockTable();
      });
    });

    document.getElementById('invExportProdBtn').addEventListener('click', function () {
      var rows = filteredCategoryProducts();
      A.csvExport('honeybee-' + state.tab + '.csv',
        ['Slug', 'Name', 'Category', 'Base Price', 'Discount Price', 'Badge', 'MOQ', 'Active', 'Featured', 'Sort Order'],
        rows.map(function (p) { return [p.slug, p.name, p.category_slug, p.base_price, p.discount_price || '', p.badge || '', p.min_order_qty, p.is_active, p.is_featured, p.sort_order]; })
      );
    });
    document.getElementById('invExportVarBtn').addEventListener('click', function () {
      var rows = filteredVars();
      A.csvExport('honeybee-variations.csv',
        ['SKU', 'Product', 'Category', 'Age Group', 'Material', 'Edition', 'Price', 'Discount', 'Stock', 'Active'],
        rows.map(function (x) { return [x.variation.sku, x.product.name, x.product.category_slug, x.variation.age_label || '', x.variation.material, x.variation.edition_type, x.variation.price_inr, x.variation.discount_price_inr || '', x.variation.stock_qty, x.variation.is_active]; })
      );
    });

    loadAll();
  });
})(window);
