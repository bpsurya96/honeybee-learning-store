/* HoneyBee Learning — Dynamic Reusable Charts Loader (/charts.html) */
(function (global) {
  'use strict';
  var C = global.HBLCatalog;
  if (!C) return;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function fmtINR(v) { return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 }); }

  var state = { charts: [], subject: 'all' };

  function renderFilters() {
    var wrap = document.getElementById('chSubjectFilters');
    if (!wrap) return;
    var counts = { all: state.charts.length };
    var subjects = [];
    state.charts.forEach(function (ch) {
      var s = (ch.attributes || {}).subject || 'General';
      if (!counts[s]) { counts[s] = 0; subjects.push(s); }
      counts[s] += 1;
    });
    var list = ['all'].concat(subjects);
    wrap.innerHTML = list.map(function (s) {
      var label = s === 'all' ? ('All Charts (' + counts.all + ')') : (s + ' (' + counts[s] + ')');
      return '<button type="button" class="ch-chip' + (state.subject === s ? ' is-active' : '') + '" data-subject="' + esc(s) + '">' + esc(label) + '</button>';
    }).join('');
    wrap.querySelectorAll('[data-subject]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.subject = btn.getAttribute('data-subject');
        renderFilters();
        renderGrid();
      });
    });
  }

  function renderGrid() {
    var grid = document.getElementById('chGrid');
    if (!grid) return;
    var list = state.subject === 'all'
      ? state.charts
      : state.charts.filter(function (c) { return ((c.attributes || {}).subject || 'General') === state.subject; });

    if (!list.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:36px 20px;color:var(--sf-muted);font-weight:700;">No charts in this subject yet.</div>';
      return;
    }

    grid.innerHTML = list.map(function (ch) {
      var attrs = ch.attributes || {};
      var eff = C.effectivePrice(ch.base_price, ch.discount_price);
      var href = C.productHref(ch.slug);
      var img = ch.default_thumbnail_url || ch.default_image_url;
      var payload = esc(JSON.stringify({
        item_kind: 'charts',
        product_id: ch.id,
        product_slug: ch.slug,
        product_type: 'standard',
        title: ch.name,
        unit_price: eff,
        quantity: 1,
        min_qty: 1,
        image_url: img || '',
        emoji: ch.fallback_emoji || '📋',
        selected_image_url: ch.default_image_url || img || ''
      }));

      return '<article class="ch-card" data-subject="' + esc(attrs.subject || 'General') + '">' +
        '<a href="' + esc(href) + '" class="ch-card-media">' +
          (img
            ? '<img src="' + esc(C.resolveAssetUrl(img)) + '" alt="' + esc(ch.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'/images/logo/logo.png\';" />'
            : '<div style="font-size:3rem;">' + esc(ch.fallback_emoji || '📋') + '</div>') +
          '<span class="ch-subj-badge" style="background:' + esc(attrs.series_color || '#0369a1') + ';">' + esc((ch.fallback_emoji || '📋') + ' ' + (attrs.subject || 'Chart')) + '</span>' +
          '<span class="ch-price-chip">' + fmtINR(eff) + '</span>' +
        '</a>' +
        '<div class="ch-card-body">' +
          '<h3 class="ch-card-title">' + esc(ch.name) + '</h3>' +
          (attrs.topic ? '<div class="ch-card-topic">' + esc(attrs.topic) + '</div>' : '') +
          '<p class="ch-card-desc">' + esc(ch.short_description || '') + '</p>' +
          '<div class="ch-card-actions">' +
            '<a href="' + esc(href) + '" class="sf-btn sf-btn-outline sf-btn-xs">Details</a>' +
            '<button type="button" class="sf-btn sf-btn-primary sf-btn-xs" data-ch-add="' + payload + '">Add ' + fmtINR(eff) + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    grid.querySelectorAll('[data-ch-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        try { if (global.HBLCart) global.HBLCart.addItem(JSON.parse(btn.getAttribute('data-ch-add'))); } catch (_) {}
      });
    });
  }

  async function init() {
    var grid = document.getElementById('chGrid');
    if (!grid) return;
    try {
      var res = await C.fetchProducts({ categorySlug: 'charts' });
      if (res.error || !Array.isArray(res.data) || !res.data.length) {
        if (!grid.querySelector('.ch-card')) {
          grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:36px 20px;color:var(--sf-muted);font-weight:700;">Charts are temporarily unavailable. <button type="button" class="sf-btn sf-btn-outline sf-btn-xs" style="margin-left:8px;" onclick="location.reload()">Retry</button></div>';
        }
        return;
      }
      state.charts = res.data;
      renderFilters();
      renderGrid();
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
