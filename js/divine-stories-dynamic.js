/* HoneyBee Learning — Dynamic Divine Stories Loader (Modern Responsive UI) */
(function (global) {
  'use strict';

  var C = global.HBLCatalog;
  if (!C) return;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  var state = { books: [], series: 'all' };

  function renderFilters() {
    var wrap = document.getElementById('dsSeriesFilters');
    if (!wrap) return;
    var seen = {};
    var seriesList = [];
    state.books.forEach(function (b) {
      var s = (b.attributes || {}).series_name || '';
      if (s && !seen[s]) { seen[s] = true; seriesList.push(s); }
    });
    wrap.innerHTML = '<button type="button" class="ds-chip' + (state.series === 'all' ? ' is-active' : '') + '" data-series="all">All Stories (' + state.books.length + ')</button>' +
      seriesList.map(function (s) {
        return '<button type="button" class="ds-chip' + (state.series === s ? ' is-active' : '') + '" data-series="' + esc(s) + '">' + esc(s) + '</button>';
      }).join('');
    wrap.querySelectorAll('[data-series]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.series = btn.getAttribute('data-series');
        renderFilters();
        renderGrid();
      });
    });
  }

  function renderGrid() {
    var grid = document.getElementById('divineGrid');
    if (!grid) return;
    var list = state.series === 'all'
      ? state.books
      : state.books.filter(function (b) { return ((b.attributes || {}).series_name || '') === state.series; });

    grid.innerHTML = list.map(function (b) {
      var attrs = b.attributes || {};
      var color = attrs.series_color || '#5b21b6';
      var ge = attrs.deity_emoji || b.fallback_emoji || '🪔';
      var series = attrs.series_name || 'Divine';
      var vars = (b.product_variations || []).filter(function (v) { return v.is_active !== false; });
      var vStd = vars.find(function (v) { return v.edition_type === 'standard'; });
      var vCust = vars.find(function (v) { return v.edition_type === 'customized'; });
      var stdPrice = vStd ? C.effectivePrice(vStd.price_inr, vStd.discount_price_inr) : C.effectivePrice(b.base_price, b.discount_price);
      var custPrice = vCust ? C.effectivePrice(vCust.price_inr, vCust.discount_price_inr) : null;
      var hasRange = custPrice != null && custPrice !== stdPrice;
      var href = C.productHref(b.slug);
      var img = b.default_thumbnail_url || b.default_image_url;
      var payload = esc(JSON.stringify({
        item_kind: 'divine_stories',
        product_id: b.id,
        product_slug: b.slug,
        variation_id: vStd ? vStd.id : null,
        product_type: 'standard',
        title: b.name,
        unit_price: stdPrice,
        quantity: 1,
        min_qty: 1,
        image_url: img || '',
        emoji: ge,
        selected_image_url: b.default_image_url || img || ''
      }));

      return '<article class="ds-card" data-series="' + esc(series) + '">' +
        '<a href="' + esc(href) + '" class="ds-card-media">' +
          (img
            ? '<img src="' + esc(C.resolveAssetUrl(img)) + '" alt="' + esc(b.name) + '" loading="lazy" />'
            : '<div class="ds-card-placeholder">' + esc(ge) + '</div>') +
          '<span class="ds-series-badge" style="background:' + esc(color) + ';">' + esc(ge + ' ' + series) + '</span>' +
          '<span class="ds-price-chip">' + (hasRange ? ('From ' + fmtINR(Math.min(stdPrice, custPrice))) : fmtINR(stdPrice)) + '</span>' +
        '</a>' +
        '<div class="ds-card-body">' +
          '<h3 class="ds-card-title">' + esc(b.name) + '</h3>' +
          '<p class="ds-card-desc">' + esc(b.short_description || b.description || '') + '</p>' +
          (attrs.learning_value ? '<div class="ds-lesson">' + esc((attrs.lesson_emoji || '✨') + ' Teaches: ' + attrs.learning_value) + '</div>' : '') +
          '<div class="ds-edition-meta" style="font-size:0.74rem;font-weight:700;color:var(--sf-muted);">Std ' + fmtINR(stdPrice) + (hasRange ? (' · Cust ' + fmtINR(custPrice)) : '') + '</div>' +
          '<div class="ds-card-actions">' +
            '<a href="' + esc(href) + '" class="sf-btn sf-btn-primary sf-btn-xs">' + (hasRange ? 'Choose Edition' : 'Details') + '</a>' +
            '<button type="button" class="sf-btn sf-btn-outline sf-btn-xs" data-ds-add="' + payload + '">+ Std ' + fmtINR(stdPrice) + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    grid.querySelectorAll('[data-ds-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        try {
          var item = JSON.parse(btn.getAttribute('data-ds-add'));
          if (global.HBLCart) global.HBLCart.addItem(item);
        } catch (_) {}
      });
    });
  }

  function renderGallery() {
    var track = document.getElementById('divineGallery');
    if (!track) return;
    var imgs = [];
    state.books.forEach(function (b) {
      var pImgs = b.product_images || [];
      if (pImgs.length) {
        pImgs.forEach(function (im) { imgs.push({ src: im.thumbnail_url || im.public_url, title: b.name }); });
      } else if (b.default_image_url) {
        imgs.push({ src: b.default_thumbnail_url || b.default_image_url, title: b.name });
      }
    });
    if (imgs.length) {
      track.innerHTML = imgs.slice(0, 14).map(function (im) {
        return '<div class="ds-gallery-item"><img src="' + esc(C.resolveAssetUrl(im.src)) + '" alt="' + esc(im.title) + '" loading="lazy" /></div>';
      }).join('');
    }
  }

  async function init() {
    var grid = document.getElementById('divineGrid');
    if (!grid) return;

    try {
      var res = await C.fetchProducts({ categorySlug: 'divine_stories' });
      if (res.error || !Array.isArray(res.data) || !res.data.length) return;
      state.books = res.data;
      renderFilters();
      renderGrid();
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
