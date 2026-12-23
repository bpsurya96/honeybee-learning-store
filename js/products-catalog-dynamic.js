/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Dynamic Catalog Page Loader (/products.html)
   Hydrates product grid dynamically from Supabase public.products
   across ALL 4 categories + future categories. Zero hardcoded paths.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var C = global.HBLCatalog;
  if (!C) return;

  var CAT_META = {
    theme_books:    { label: 'Theme Books', icon: '📚', cls: 'badge-custom' },
    ocean_kits:     { label: 'Ocean Kits', icon: '🌊', cls: 'badge-reusable' },
    divine_stories: { label: 'Divine Stories', icon: '🪔', cls: 'badge-divine' },
    return_gifts:   { label: 'Return Gifts', icon: '🎁', cls: 'badge-gift' }
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  var state = { products: [], categories: [] };

  function renderCard(p) {
    var meta = CAT_META[p.category_slug] || { label: p.category_slug, icon: '📦', cls: 'badge-standard' };
    var eff = p.category_slug === 'theme_books' ? C.themeMinPrice(p) : C.effectivePrice(p.base_price, p.discount_price);
    var orig = Number(p.base_price || 0);
    var thumb = p.default_thumbnail_url || p.default_image_url;
    var href = C.productHref(p.slug);
    var attrs = p.attributes || {};
    var desc = p.short_description || p.description || '';
    var hasDisc = p.category_slug !== 'theme_books' && eff < orig;

    return '<article class="product-card" data-category="' + esc(p.category_slug) + '" data-price="' + eff + '" data-title="' + esc(p.name.toLowerCase()) + '" data-desc="' + esc(desc.toLowerCase()) + '">' +
      '<div class="card-media-box">' +
        '<span class="cat-badge ' + meta.cls + '">' + esc(meta.icon + ' ' + meta.label) + '</span>' +
        (hasDisc ? '<span class="discount-badge">' + Math.round(((orig - eff) / orig) * 100) + '% OFF</span>' : '') +
        (thumb
          ? '<div class="product-img-wrap"><img src="' + esc(C.resolveAssetUrl(thumb)) + '" alt="' + esc(p.name) + '" loading="lazy" class="product-thumbnail" onerror="this.style.display=\'none\';" /></div>'
          : '<div class="gift-art-cover"><span class="gift-art-emoji">' + esc(p.fallback_emoji || meta.icon) + '</span><span class="gift-art-text">' + esc(meta.label) + '</span></div>') +
      '</div>' +
      '<div class="card-details">' +
        '<span class="card-sub-label">' + esc(p.badge || attrs.series_name || attrs.age_group || meta.label) + '</span>' +
        '<h2 class="card-title" title="' + esc(p.name) + '">' + esc(p.name) + '</h2>' +
        '<p class="card-desc">' + esc(desc) + '</p>' +
        '<div class="card-price-row">' +
          '<div class="price-stack">' +
            '<span class="price-current">' + (p.category_slug === 'theme_books' ? 'From ' : '') + fmtINR(eff) + '</span>' +
            (hasDisc ? '<span class="price-mrp">' + fmtINR(orig) + '</span>' : '') +
          '</div>' +
          (p.min_order_qty > 1 ? '<span class="pack-note">MOQ ' + p.min_order_qty + '</span>' : '') +
        '</div>' +
        '<div class="card-actions-row">' +
          '<a href="' + esc(href) + '" class="btn-details" style="width:100%;"><span>View &amp; Order →</span></a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function applyFilters() {
    var grid = document.getElementById('productsGrid');
    var empty = document.getElementById('catalogEmptyState');
    var countEl = document.getElementById('gridResultCount');
    var liveBadge = document.getElementById('catalogLiveCount');
    var searchEl = document.getElementById('productSearchInput');
    var catEl = document.getElementById('categoryFilter');
    var priceEl = document.getElementById('priceFilter');
    var sortEl = document.getElementById('sortFilter');

    var q = (searchEl ? searchEl.value : '').toLowerCase().trim();
    var cat = catEl ? catEl.value : 'all';
    var pr = priceEl ? priceEl.value : 'all';
    var sort = sortEl ? sortEl.value : 'featured';

    var list = state.products.filter(function (p) {
      if (cat !== 'all' && p.category_slug !== cat) return false;
      var eff = p.category_slug === 'theme_books' ? C.themeMinPrice(p) : C.effectivePrice(p.base_price, p.discount_price);
      if (pr === 'under-100' && eff >= 100) return false;
      if (pr === '100-300' && (eff < 100 || eff > 300)) return false;
      if (pr === '300-500' && (eff < 300 || eff > 500)) return false;
      if (pr === 'above-500' && eff <= 500) return false;
      if (q) {
        var hay = (p.name + ' ' + (p.short_description || '') + ' ' + (p.badge || '') + ' ' + JSON.stringify(p.attributes || {})).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    if (sort === 'price-asc') list.sort(function (a, b) { return C.themeMinPrice(a) - C.themeMinPrice(b); });
    else if (sort === 'price-desc') list.sort(function (a, b) { return C.themeMinPrice(b) - C.themeMinPrice(a); });
    else if (sort === 'name-asc') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    else list.sort(function (a, b) { return (a.sort_order || 100) - (b.sort_order || 100); });

    if (grid) grid.innerHTML = list.map(renderCard).join('');
    if (empty) empty.style.display = list.length ? 'none' : 'block';
    if (countEl) countEl.innerHTML = 'Showing <strong>' + list.length + '</strong> products';
    if (liveBadge) liveBadge.textContent = state.products.length + ' Items';
  }

  async function init() {
    var grid = document.getElementById('productsGrid');
    if (!grid) return;

    var [pRes, cRes] = await Promise.all([C.fetchProducts(), C.fetchCategories()]);
    if (pRes.error || !Array.isArray(pRes.data) || !pRes.data.length) return;

    state.products = pRes.data;
    state.categories = cRes.data || [];

    var catEl = document.getElementById('categoryFilter');
    if (catEl) {
      var opts = '<option value="all">All Products (' + state.products.length + ')</option>';
      state.categories.forEach(function (c) {
        var cnt = state.products.filter(function (p) { return p.category_slug === c.slug; }).length;
        opts += '<option value="' + esc(c.slug) + '">' + esc(c.label) + ' (' + cnt + ')</option>';
      });
      catEl.innerHTML = opts;

      var urlCat = new URLSearchParams(global.location.search).get('category');
      if (urlCat) {
        var mapped = urlCat === 'customized' ? 'theme_books' : urlCat;
        if (state.categories.some(function (c) { return c.slug === mapped; })) catEl.value = mapped;
      }
    }

    ['productSearchInput', 'categoryFilter', 'priceFilter', 'sortFilter'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'productSearchInput' ? 'input' : 'change', applyFilters);
    });
    var resetBtn = document.getElementById('resetFiltersBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (document.getElementById('productSearchInput')) document.getElementById('productSearchInput').value = '';
        if (catEl) catEl.value = 'all';
        if (document.getElementById('priceFilter')) document.getElementById('priceFilter').value = 'all';
        if (document.getElementById('sortFilter')) document.getElementById('sortFilter').value = 'featured';
        applyFilters();
      });
    }

    applyFilters();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
