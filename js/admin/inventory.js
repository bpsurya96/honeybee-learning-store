/* HoneyBee Learning Admin — Inventory (/admin/inventory) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var PAGE_SIZE = 20;
  var state = {
    tab: 'variants',
    themes: [],
    variants: [],
    categories: [],
    legacy: [],
    adjustments: [],
    search: '',
    catFilter: 'all',
    ageFilter: 'all',
    typeFilter: 'all',
    stockFilter: 'all',
    legacyFilter: 'all',
    page: 1
  };

  function imgSrc(p) {
    if (!p) return A.url('/images/logo/logo.png');
    if (/^https?:\/\//i.test(p)) return p;
    return A.url('/' + String(p).replace(/^\/+/, ''));
  }

  function themeById(id) {
    return state.themes.find(function (t) { return t.id === id; }) || null;
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['variants', 'themes', 'categories', 'legacy', 'audit'].indexOf(h) !== -1 ? h : 'variants';
    document.querySelectorAll('[data-inv-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-inv-tab') === state.tab);
    });
    var map = {
      variants: 'invViewVariants',
      themes: 'invViewThemes',
      categories: 'invViewCategories',
      legacy: 'invViewLegacy',
      audit: 'invViewAudit'
    };
    Object.keys(map).forEach(function (k) {
      document.getElementById(map[k]).style.display = k === state.tab ? 'block' : 'none';
    });
    render();
  }

  async function loadAll() {
    var c = A.client();
    var [tRes, vRes, cRes, lRes, aRes] = await Promise.all([
      c.from('themes').select('*').order('sort_order', { ascending: true }),
      c.from('product_variants').select('*').order('sku', { ascending: true }),
      c.from('product_categories').select('*').order('sort_order', { ascending: true }),
      c.from('legacy_catalog_items').select('*').order('item_kind', { ascending: true }).order('title', { ascending: true }),
      c.from('inventory_adjustments').select('*').order('created_at', { ascending: false }).limit(80)
    ]);
    if (tRes.error || vRes.error) {
      A.toast('Failed to load inventory: ' + (tRes.error || vRes.error).message, 'err');
      return;
    }
    state.themes = tRes.data || [];
    state.variants = vRes.data || [];
    state.categories = cRes.data || [];
    state.legacy = lRes.data || [];
    state.adjustments = aRes.data || [];
    renderStats();
    render();
  }

  function renderStats() {
    var low = state.variants.filter(function (v) { return v.is_active && v.stock_qty > 0 && v.stock_qty <= v.low_stock_threshold; }).length;
    var out = state.variants.filter(function (v) { return v.is_active && v.stock_qty === 0; }).length;
    var sample = state.variants.filter(function (v) { return v.is_sample_price; }).length;
    document.getElementById('invStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Themes</div><div class="hba-kpi-val">' + state.themes.length + '</div><div class="hba-kpi-sub">' + state.themes.filter(function (t) { return t.is_active; }).length + ' visible</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Variants</div><div class="hba-kpi-val">' + state.variants.length + '</div><div class="hba-kpi-sub">Per-age &amp; type SKUs</div></div>' +
      '<div class="hba-kpi ' + (low ? 'is-warn' : '') + '"><div class="hba-kpi-label">Low Stock</div><div class="hba-kpi-val">' + low + '</div></div>' +
      '<div class="hba-kpi ' + (out ? 'is-warn' : '') + '"><div class="hba-kpi-label">Out of Stock</div><div class="hba-kpi-val">' + out + '</div></div>' +
      '<div class="hba-kpi ' + (sample ? 'is-warn' : '') + '"><div class="hba-kpi-label">Sample Prices</div><div class="hba-kpi-val">' + sample + '</div><div class="hba-kpi-sub">Save clears flag</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Collections</div><div class="hba-kpi-val">' + state.legacy.length + '</div><div class="hba-kpi-sub">Divine / Ocean / Gifts</div></div>';
  }

  function filteredVariants() {
    var q = state.search.toLowerCase().trim();
    return state.variants.filter(function (v) {
      var t = themeById(v.theme_id);
      if (state.catFilter !== 'all' && (!t || t.category !== state.catFilter)) return false;
      if (state.ageFilter !== 'all' && v.age_band !== state.ageFilter) return false;
      if (state.typeFilter !== 'all' && v.book_type !== state.typeFilter) return false;
      if (state.stockFilter === 'low' && !(v.stock_qty > 0 && v.stock_qty <= v.low_stock_threshold)) return false;
      if (state.stockFilter === 'out' && v.stock_qty !== 0) return false;
      if (state.stockFilter === 'sample' && !v.is_sample_price) return false;
      if (state.stockFilter === 'inactive' && v.is_active) return false;
      if (q) {
        var hay = ((t ? t.name : '') + ' ' + v.sku + ' ' + v.age_band + ' ' + v.book_type).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function render() {
    if (state.tab === 'variants') renderVariants();
    else if (state.tab === 'themes') renderThemes();
    else if (state.tab === 'categories') renderCategories();
    else if (state.tab === 'legacy') renderLegacy();
    else if (state.tab === 'audit') renderAudit();
  }

  function renderVariants() {
    var rows = filteredVariants();
    var wrap = document.getElementById('invVariantsTable');
    var pager = document.getElementById('invVariantsPager');
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No matching variants</strong>Adjust your filters or add a new variant.</div>';
      pager.style.display = 'none';
      return;
    }
    var slice = rows.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Theme / SKU</th><th>Age</th><th>Type</th><th>Price (₹)</th><th>Stock</th><th>Visible</th><th>Actions</th>' +
    '</tr></thead><tbody>' +
    slice.map(function (v) {
      var t = themeById(v.theme_id);
      var sc = v.stock_qty === 0 ? 'bad' : (v.stock_qty <= v.low_stock_threshold ? 'warn' : '');
      return '<tr>' +
        '<td><div style="display:flex;align-items:center;gap:10px;"><img class="hba-thumb" src="' + A.esc(imgSrc(t && t.image_url)) + '" alt="" onerror="this.src=\'' + A.url('/images/logo/logo.png') + '\'" /><div><div class="hba-cell-main">' + A.esc(t ? t.name : 'Unknown') + '</div><div class="hba-cell-sub">' + A.esc(v.sku) + '</div></div></div></td>' +
        '<td>' + A.esc(v.age_band.replace('-', '–')) + ' yrs</td>' +
        '<td><span class="hba-badge ' + (v.book_type === 'customized' ? 'purple' : 'blue') + '">' + A.esc(v.book_type) + '</span></td>' +
        '<td><input type="number" min="1" step="1" class="hba-input hba-num" data-v-price="' + A.esc(v.id) + '" value="' + Number(v.price_inr) + '" />' + (v.is_sample_price ? ' <span class="hba-badge amber">Sample</span>' : '') + '</td>' +
        '<td><input type="number" min="0" step="1" class="hba-input hba-num ' + sc + '" data-v-stock="' + A.esc(v.id) + '" value="' + Number(v.stock_qty) + '" /></td>' +
        '<td><label class="hba-check"><input type="checkbox" data-v-active="' + A.esc(v.id) + '" ' + (v.is_active ? 'checked' : '') + ' /> Active</label></td>' +
        '<td class="hba-td-actions"><button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-v-save="' + A.esc(v.id) + '">Save</button></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-v-save]').forEach(function (b) {
      b.addEventListener('click', function () { saveVariant(b.getAttribute('data-v-save')); });
    });

    var totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    if (rows.length <= PAGE_SIZE) { pager.style.display = 'none'; return; }
    pager.style.display = 'flex';
    pager.innerHTML = '<span>Showing ' + ((state.page - 1) * PAGE_SIZE + 1) + '–' + Math.min(state.page * PAGE_SIZE, rows.length) + ' of ' + rows.length + '</span>' +
      '<div class="hba-pagination-btns"><button type="button" class="hba-btn hba-btn-sm" id="ivPrev" ' + (state.page <= 1 ? 'disabled' : '') + '>Prev</button><button type="button" class="hba-btn hba-btn-sm" id="ivNext" ' + (state.page >= totalPages ? 'disabled' : '') + '>Next</button></div>';
    document.getElementById('ivPrev').onclick = function () { if (state.page > 1) { state.page--; renderVariants(); } };
    document.getElementById('ivNext').onclick = function () { if (state.page < totalPages) { state.page++; renderVariants(); } };
  }

  async function saveVariant(id) {
    var v = state.variants.find(function (x) { return x.id === id; });
    if (!v) return;
    var price = Number(document.querySelector('[data-v-price="' + id + '"]').value);
    var stock = parseInt(document.querySelector('[data-v-stock="' + id + '"]').value, 10);
    var active = document.querySelector('[data-v-active="' + id + '"]').checked;
    if (!Number.isFinite(price) || price <= 0) { A.toast('Price must be greater than 0.', 'err'); return; }
    if (!Number.isInteger(stock) || stock < 0) { A.toast('Stock must be 0 or higher.', 'err'); return; }

    var upd = await A.client().from('product_variants').update({ price_inr: price, is_active: active, is_sample_price: false }).eq('id', id);
    if (upd.error) { A.toast(upd.error.message, 'err'); return; }
    if (stock !== v.stock_qty) {
      var st = await A.client().rpc('admin_adjust_stock', { p_variant_id: id, p_new_qty: stock, p_reason: 'Admin Inventory update' });
      if (st.error) { A.toast(st.error.message, 'err'); return; }
    }
    A.toast('Saved ' + v.sku, 'ok');
    A.refreshNotifications();
    loadAll();
  }

  function renderThemes() {
    var q = state.search.toLowerCase().trim();
    var rows = state.themes.filter(function (t) {
      return !q || (t.name + ' ' + t.slug + ' ' + t.category).toLowerCase().indexOf(q) !== -1;
    });
    var wrap = document.getElementById('invThemesTable');
    wrap.innerHTML = rows.length
      ? '<table class="hba-table"><thead><tr><th>Theme</th><th>Category</th><th>Variants</th><th>Order</th><th>Storefront</th><th>Actions</th></tr></thead><tbody>' +
        rows.map(function (t) {
          var vCount = state.variants.filter(function (v) { return v.theme_id === t.id; }).length;
          return '<tr>' +
            '<td><div style="display:flex;align-items:center;gap:10px;"><img class="hba-thumb" src="' + A.esc(imgSrc(t.image_url)) + '" alt="" onerror="this.src=\'' + A.url('/images/logo/logo.png') + '\'" /><div><div class="hba-cell-main">' + A.esc(t.name) + '</div><div class="hba-cell-sub">' + A.esc(t.slug) + '</div></div></div></td>' +
            '<td>' + A.statusBadge(t.category) + '</td>' +
            '<td>' + vCount + '</td>' +
            '<td>' + t.sort_order + '</td>' +
            '<td>' + (t.is_active ? '<span class="hba-badge green">Visible</span>' : '<span class="hba-badge red">Hidden</span>') + '</td>' +
            '<td class="hba-td-actions">' +
              '<button type="button" class="hba-btn hba-btn-sm" data-t-edit="' + A.esc(t.id) + '">Edit</button>' +
              '<button type="button" class="hba-btn hba-btn-sm hba-btn-danger" data-t-del="' + A.esc(t.id) + '">Delete</button>' +
            '</td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No themes found</strong></div>';

    wrap.querySelectorAll('[data-t-edit]').forEach(function (b) {
      b.addEventListener('click', function () { openThemeDrawer(state.themes.find(function (x) { return x.id === b.getAttribute('data-t-edit'); })); });
    });
    wrap.querySelectorAll('[data-t-del]').forEach(function (b) {
      b.addEventListener('click', function () { safeDeleteTheme(b.getAttribute('data-t-del')); });
    });
  }

  function openThemeDrawer(theme) {
    var isEdit = Boolean(theme);
    var t = theme || { name: '', slug: '', category: 'activity', badge: '', image_url: 'images/logo/logo.png', short_desc: '', sort_order: 100, is_active: true };
    A.openDrawer({
      title: isEdit ? 'Edit Theme: ' + t.name : 'Add New Theme',
      subtitle: 'Changes immediately reflect on the storefront guided selector.',
      bodyHtml:
        '<form id="themeDrawerForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Theme Name *</label><input id="tdName" class="hba-input" value="' + A.esc(t.name) + '" required /></div>' +
          '<div class="hba-field"><label>Slug *</label><input id="tdSlug" class="hba-input" value="' + A.esc(t.slug) + '" ' + (isEdit ? 'readonly' : 'required') + ' /></div>' +
          '<div class="hba-field"><label>Category</label><select id="tdCat" class="hba-select">' +
            '<option value="activity"' + (t.category === 'activity' ? ' selected' : '') + '>Activity Books</option>' +
            '<option value="reusable"' + (t.category === 'reusable' ? ' selected' : '') + '>Reusable Wipe &amp; Learn</option>' +
            '<option value="learning"' + (t.category === 'learning' ? ' selected' : '') + '>Learning Workbooks</option>' +
          '</select></div>' +
          '<div class="hba-field"><label>Display Order</label><input type="number" id="tdSort" class="hba-input" value="' + Number(t.sort_order || 100) + '" /></div>' +
          '<div class="hba-field"><label>Badge</label><input id="tdBadge" class="hba-input" value="' + A.esc(t.badge || '') + '" placeholder="Popular, New, STEM" /></div>' +
          '<div class="hba-field"><label>Storefront Visibility</label><label class="hba-check" style="margin-top:8px;"><input type="checkbox" id="tdActive" ' + (t.is_active ? 'checked' : '') + ' /> Visible on storefront</label><label class="hba-check" style="margin-top:6px;"><input type="checkbox" id="tdFeatured" ' + (t.is_featured ? 'checked' : '') + ' /> Featured on homepage</label></div>' +
          '<div class="hba-field hba-form-full"><label>Image URL / Repo Path *</label><input id="tdImg" class="hba-input" value="' + A.esc(t.image_url || '') + '" required /></div>' +
          '<div class="hba-field hba-form-full"><label>Short Description</label><textarea id="tdDesc" class="hba-textarea">' + A.esc(t.short_desc || '') + '</textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">' + (isEdit ? 'Save Theme' : 'Create Theme') + '</button></div>' +
        '</form>'
    });
    document.getElementById('themeDrawerForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var payload = {
        name: document.getElementById('tdName').value.trim(),
        category: document.getElementById('tdCat').value,
        sort_order: parseInt(document.getElementById('tdSort').value, 10) || 100,
        badge: document.getElementById('tdBadge').value.trim() || null,
        image_url: document.getElementById('tdImg').value.trim() || 'images/logo/logo.png',
        short_desc: document.getElementById('tdDesc').value.trim() || null,
        is_active: document.getElementById('tdActive').checked,
        is_featured: document.getElementById('tdFeatured').checked
      };
      var res;
      if (isEdit) {
        res = await A.client().from('themes').update(payload).eq('id', t.id);
      } else {
        payload.slug = document.getElementById('tdSlug').value.trim().toLowerCase().replace(/[^a-z0-9-]+/g, '-');
        res = await A.client().from('themes').insert(payload);
      }
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast(isEdit ? 'Theme updated' : 'Theme created', 'ok');
      loadAll();
    });
  }

  async function safeDeleteTheme(id) {
    var t = themeById(id);
    if (!t) return;
    var vars = state.variants.filter(function (v) { return v.theme_id === id; });
    if (vars.length > 0) {
      // Check if any variant is referenced in order_items
      var ids = vars.map(function (v) { return v.id; });
      var used = await A.client().from('order_items').select('id').in('variant_id', ids).limit(1);
      if (!used.error && used.data && used.data.length > 0) {
        A.toast('Cannot delete "' + t.name + '" — referenced by existing orders. Hide it instead.', 'err');
        return;
      }
    }
    var ok = await A.confirm({ title: 'Delete theme "' + t.name + '"?', message: 'This will remove the theme and its ' + vars.length + ' unused variant(s). Prefer hiding if you may reuse it.', confirmText: 'Delete Theme' });
    if (!ok) return;
    var del = await A.client().from('themes').delete().eq('id', id);
    if (del.error) { A.toast(del.error.message, 'err'); return; }
    A.toast('Theme deleted', 'ok');
    loadAll();
  }

  function openNewVariantDrawer() {
    var opts = state.themes.map(function (t) {
      return '<option value="' + A.esc(t.id) + '">' + A.esc(t.name) + ' (' + A.esc(t.category) + ')</option>';
    }).join('');
    A.openDrawer({
      title: 'Add Variant',
      subtitle: 'Create a Theme × Age Group × Book Type SKU',
      bodyHtml:
        '<form id="nvForm" class="hba-form-grid">' +
          '<div class="hba-field hba-form-full"><label>Theme *</label><select id="nvTheme" class="hba-select">' + opts + '</select></div>' +
          '<div class="hba-field"><label>Age Group</label><select id="nvAge" class="hba-select"><option value="2-5">2–5 years</option><option value="5-8">5–8 years</option><option value="8-12">8–12 years</option></select></div>' +
          '<div class="hba-field"><label>Book Type</label><select id="nvType" class="hba-select"><option value="standard">Standard</option><option value="customized">Customized (Name + Photo)</option></select></div>' +
          '<div class="hba-field"><label>Price (₹) *</label><input type="number" min="1" id="nvPrice" class="hba-input" required /></div>' +
          '<div class="hba-field"><label>Starting Stock</label><input type="number" min="0" value="10" id="nvStock" class="hba-input" required /></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Create Variant</button></div>' +
        '</form>'
    });
    document.getElementById('nvForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var tid = document.getElementById('nvTheme').value;
      var age = document.getElementById('nvAge').value;
      var bt = document.getElementById('nvType').value;
      var price = Number(document.getElementById('nvPrice').value);
      var stock = Math.max(0, parseInt(document.getElementById('nvStock').value, 10) || 0);
      var t = themeById(tid);
      if (!t || !price) return;
      var sku = (t.slug + '-' + age.replace('-', '') + '-' + (bt === 'customized' ? 'CST' : 'STD')).toUpperCase();
      var res = await A.client().from('product_variants').insert({
        theme_id: tid, sku: sku, age_band: age, book_type: bt,
        format_label: t.category === 'reusable' ? 'Reusable Wipe & Learn' : 'Activity Book',
        price_inr: price, stock_qty: stock,
        requires_name: bt === 'customized', requires_photo: bt === 'customized',
        is_sample_price: false, is_active: true
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast('Variant added: ' + sku, 'ok');
      loadAll();
    });
  }

  function renderCategories() {
    var wrap = document.getElementById('invCategoriesTable');
    wrap.innerHTML = state.categories.length
      ? '<table class="hba-table"><thead><tr><th>Label</th><th>Slug</th><th>Kind</th><th>Description</th><th>Order</th><th>Status</th></tr></thead><tbody>' +
        state.categories.map(function (c) {
          return '<tr><td class="hba-cell-main">' + A.esc(c.label) + '</td><td class="hba-cell-sub">' + A.esc(c.slug) + '</td><td>' + A.statusBadge(c.kind) + '</td><td class="hba-cell-sub">' + A.esc(c.description || '—') + '</td><td>' + c.sort_order + '</td><td>' + (c.is_active ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Hidden</span>') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No categories found</strong></div>';
  }

  function openNewCategoryDrawer() {
    A.openDrawer({
      title: 'Add Category',
      subtitle: 'Storefront category metadata',
      bodyHtml:
        '<form id="catForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Label *</label><input id="cfLabel" class="hba-input" required /></div>' +
          '<div class="hba-field"><label>Slug *</label><input id="cfSlug" class="hba-input" required /></div>' +
          '<div class="hba-field"><label>Kind</label><select id="cfKind" class="hba-select"><option value="builder">Builder</option><option value="legacy">Collection / Legacy</option></select></div>' +
          '<div class="hba-field"><label>Sort Order</label><input type="number" id="cfSort" class="hba-input" value="100" /></div>' +
          '<div class="hba-field hba-form-full"><label>Description</label><textarea id="cfDesc" class="hba-textarea"></textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Category</button></div>' +
        '</form>'
    });
    document.getElementById('catForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var res = await A.client().from('product_categories').insert({
        slug: document.getElementById('cfSlug').value.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_'),
        label: document.getElementById('cfLabel').value.trim(),
        kind: document.getElementById('cfKind').value,
        sort_order: parseInt(document.getElementById('cfSort').value, 10) || 100,
        description: document.getElementById('cfDesc').value.trim() || null
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast('Category added', 'ok');
      loadAll();
    });
  }

  function renderLegacy() {
    var q = state.search.toLowerCase().trim();
    var rows = state.legacy.filter(function (l) {
      if (state.legacyFilter !== 'all' && l.item_kind !== state.legacyFilter) return false;
      if (q && (l.title + ' ' + l.id).toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
    var wrap = document.getElementById('invLegacyTable');
    wrap.innerHTML = rows.length
      ? '<table class="hba-table"><thead><tr><th>Product</th><th>Collection</th><th>Price (₹)</th><th>Active</th><th>Action</th></tr></thead><tbody>' +
        rows.map(function (l) {
          return '<tr>' +
            '<td><div class="hba-cell-main">' + A.esc(l.title) + '</div><div class="hba-cell-sub">' + A.esc(l.id) + '</div></td>' +
            '<td>' + A.statusBadge(l.item_kind) + '</td>' +
            '<td><input type="number" min="1" class="hba-input hba-num" data-l-price="' + A.esc(l.id) + '" value="' + Number(l.price_inr) + '" /></td>' +
            '<td><label class="hba-check"><input type="checkbox" data-l-active="' + A.esc(l.id) + '" ' + (l.is_active ? 'checked' : '') + ' /> Active</label></td>' +
            '<td><button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-l-save="' + A.esc(l.id) + '">Save</button></td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No matching collection items</strong></div>';

    wrap.querySelectorAll('[data-l-save]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var id = b.getAttribute('data-l-save');
        var price = Number(document.querySelector('[data-l-price="' + id + '"]').value);
        var active = document.querySelector('[data-l-active="' + id + '"]').checked;
        if (!Number.isFinite(price) || price <= 0) { A.toast('Price must be greater than 0.', 'err'); return; }
        var upd = await A.client().from('legacy_catalog_items').update({ price_inr: price, is_active: active }).eq('id', id);
        if (upd.error) { A.toast(upd.error.message, 'err'); return; }
        A.toast('Saved ' + id, 'ok');
        loadAll();
      });
    });
  }

  function renderAudit() {
    var wrap = document.getElementById('invAuditTable');
    wrap.innerHTML = state.adjustments.length
      ? '<table class="hba-table"><thead><tr><th>SKU</th><th>Reason</th><th>Change</th><th>New Qty</th><th>By</th><th>Date</th></tr></thead><tbody>' +
        state.adjustments.map(function (a) {
          var v = state.variants.find(function (x) { return x.id === a.variant_id; });
          return '<tr>' +
            '<td class="hba-cell-main">' + A.esc(v ? v.sku : 'Variant') + '</td>' +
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
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; state.page = 1; render(); }, 180));

    ['invCatFilter', 'invAgeFilter', 'invTypeFilter', 'invStockFilter'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function () {
        state.catFilter = document.getElementById('invCatFilter').value;
        state.ageFilter = document.getElementById('invAgeFilter').value;
        state.typeFilter = document.getElementById('invTypeFilter').value;
        state.stockFilter = document.getElementById('invStockFilter').value;
        state.page = 1;
        renderVariants();
      });
    });
    document.getElementById('invLegacyFilter').addEventListener('change', function (e) { state.legacyFilter = e.target.value; renderLegacy(); });
    document.getElementById('invAddThemeBtn').addEventListener('click', function () { openThemeDrawer(null); });
    document.getElementById('invAddVariantBtn').addEventListener('click', openNewVariantDrawer);
    document.getElementById('invAddCatBtn').addEventListener('click', openNewCategoryDrawer);
    document.getElementById('invExportBtn').addEventListener('click', function () {
      var rows = filteredVariants();
      A.csvExport('honeybee-inventory.csv',
        ['SKU', 'Theme', 'Category', 'Age Band', 'Book Type', 'Price INR', 'Stock Qty', 'Sample Price', 'Active'],
        rows.map(function (v) { var t = themeById(v.theme_id); return [v.sku, t ? t.name : '', t ? t.category : '', v.age_band, v.book_type, v.price_inr, v.stock_qty, v.is_sample_price, v.is_active]; })
      );
    });

    loadAll();
  });
})(window);
