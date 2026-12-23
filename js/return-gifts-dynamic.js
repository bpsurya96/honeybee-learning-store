/* HoneyBee Learning — Dynamic Return Gifts Loader */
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

  var state = { gifts: [], filter: 'all' };

  function renderGrid() {
    var grid = document.getElementById('rgGrid');
    if (!grid || !state.gifts.length) return;
    var filtered = state.filter === 'all'
      ? state.gifts
      : state.gifts.filter(function (g) { return (g.attributes || {}).price_tier === state.filter; });

    if (!filtered.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:40px;"><p style="font-weight:700;color:var(--text-soft);">No packs in this tier.</p></div>';
      return;
    }

    grid.innerHTML = filtered.map(function (g) {
      var attrs = g.attributes || {};
      var eff = C.effectivePrice(g.base_price, g.discount_price);
      var isPremium = Boolean(attrs.is_premium);
      var items = (g.product_included_items || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
      var thumb = g.default_thumbnail_url || g.default_image_url;
      var href = C.productHref(g.slug);

      var headerStyle = isPremium ? ' style="background:linear-gradient(135deg,#fff8e1,#ffe082); border-bottom-color: rgba(255,160,0,0.3);"' : '';
      return '<div class="product-card reveal visible" data-category="' + esc(attrs.price_tier || 'all') + '">' +
        '<div class="card-header"' + headerStyle + '>' +
          (thumb
            ? '<img src="' + esc(C.resolveAssetUrl(thumb)) + '" alt="' + esc(g.name) + '" style="width:100%;height:140px;object-fit:cover;border-radius:12px;margin-bottom:8px;" loading="lazy" />'
            : '<span class="card-emoji">' + esc(g.fallback_emoji || '🎁') + '</span>') +
          '<div class="card-name">' + esc(g.name) + '</div>' +
          '<div class="price-badge">' +
            (g.badge ? '<span class="price-mrp">' + esc(g.badge) + '</span>' : '') +
            '<span class="price-actual">' + fmtINR(eff) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="card-body">' +
          '<ul class="card-items">' +
            items.map(function (it) { return '<li><span class="check">✓</span>' + esc(it.name) + (it.quantity > 1 ? ' × ' + it.quantity : '') + '</li>'; }).join('') +
          '</ul>' +
          '<a class="card-btn" href="' + esc(href) + '" style="display:block;text-align:center;text-decoration:none;">Customise &amp; Order ' + (isPremium ? '👑' : '🎁') + '</a>' +
        '</div>' +
      '</div>';
    }).join('');
  }

  function renderTables() {
    var tbody = document.getElementById('rgTableBody');
    if (tbody) {
      tbody.innerHTML = state.gifts.map(function (g) {
        var attrs = g.attributes || {};
        var eff = C.effectivePrice(g.base_price, g.discount_price);
        var items = g.product_included_items || [];
        var first = items[0] ? items[0].name : '—';
        var hasCrayon = items.some(function (i) { return /crayon/i.test(i.name); });
        var hasCard = items.some(function (i) { return /thank/i.test(i.name); });
        return '<tr class="' + (attrs.print_type === 'Colour' ? 'rg-table-col' : 'rg-table-bw') + '">' +
          '<td><a href="' + esc(C.productHref(g.slug)) + '" style="color:inherit;text-decoration:none;"><strong>' + esc((g.fallback_emoji || '🎁') + ' ' + g.name) + '</strong></a></td>' +
          '<td>' + esc(first) + '</td>' +
          '<td>' + esc(attrs.print_type || 'Colour') + '</td>' +
          '<td>MOQ ' + Number(g.min_order_qty || 10) + '</td>' +
          '<td class="' + (hasCrayon ? 'rg-table-check' : 'rg-table-cross') + '">' + (hasCrayon ? '✓' : '✗') + '</td>' +
          '<td class="' + (hasCard ? 'rg-table-check' : 'rg-table-cross') + '">' + (hasCard ? '✓' : '✗') + '</td>' +
          '<td class="rg-price-cell">' + fmtINR(eff) + '</td>' +
        '</tr>';
      }).join('');
    }
    var mBody = document.getElementById('rgMobileMatrixBody');
    if (mBody) {
      mBody.innerHTML = state.gifts.map(function (g) {
        var attrs = g.attributes || {};
        var eff = C.effectivePrice(g.base_price, g.discount_price);
        return '<tr class="rg-m-row-col">' +
          '<td><span class="rg-m-pack-name">' + esc((g.fallback_emoji || '🎁') + ' ' + g.name) + '</span><span class="rg-m-type-pill col">' + esc(attrs.print_type || 'Colour') + '</span></td>' +
          '<td><div class="rg-m-format">MOQ ' + Number(g.min_order_qty || 10) + '</div></td>' +
          '<td><div class="rg-m-goodies">' + (g.product_included_items || []).length + ' items</div></td>' +
          '<td style="text-align:center;"><a href="' + esc(C.productHref(g.slug)) + '" class="rg-m-price-btn">' + fmtINR(eff) + '</a></td>' +
        '</tr>';
      }).join('');
    }
  }

  async function init() {
    if (!document.getElementById('rgGrid')) return;
    try {
      var res = await C.fetchProducts({ categorySlug: 'return_gifts' });
      if (res.error || !Array.isArray(res.data) || !res.data.length) return;
      state.gifts = res.data;
      renderGrid();
      renderTables();

      document.querySelectorAll('#rgFilterBar .filter-btn').forEach(function (b) {
        b.addEventListener('click', function () {
          document.querySelectorAll('#rgFilterBar .filter-btn').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          state.filter = b.getAttribute('data-filter') || 'all';
          renderGrid();
        });
      });
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
