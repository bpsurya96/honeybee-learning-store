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

  var state = { books: [], specials: [], combos: [], series: 'all', loading: false };

  function isNetworkError(err) {
    if (!err) return false;
    var msg = String(err.message || err.details || err || '');
    return /failed to fetch|networkerror|load failed|fetch failed|network request failed|timed out|err_network|err_internet/i.test(msg);
  }

  function renderLoadError(grid, title, message) {
    state.books = [];
    state.specials = [];
    state.combos = [];
    var sGrid = document.getElementById('dsSpecialsGrid');
    var cGrid = document.getElementById('dsCombosGrid');
    var filters = document.getElementById('dsSeriesFilters');
    if (sGrid) sGrid.innerHTML = '';
    if (cGrid) cGrid.innerHTML = '';
    if (filters) filters.innerHTML = '';

    grid.innerHTML =
      '<div style="grid-column:1/-1;text-align:center;padding:56px 20px;background:#fff;border:1.5px solid var(--sf-border,#e5e7eb);border-radius:16px;" role="alert">' +
        '<h2 style="margin:0 0 8px;">' + esc(title) + '</h2>' +
        '<p style="color:var(--sf-muted,#6b7280);margin:0 0 18px;">' + esc(message) + '</p>' +
        '<button type="button" id="dsRetryBtn" class="sf-btn sf-btn-primary">Retry</button>' +
      '</div>';

    var btn = document.getElementById('dsRetryBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        if (state.loading) return;
        btn.disabled = true;
        btn.textContent = 'Retrying…';
        loadDivineCatalog();
      });
    }
  }

  function renderEmptyDivine(grid) {
    state.books = [];
    state.specials = [];
    state.combos = [];
    var sGrid = document.getElementById('dsSpecialsGrid');
    var cGrid = document.getElementById('dsCombosGrid');
    var filters = document.getElementById('dsSeriesFilters');
    if (sGrid) sGrid.innerHTML = '';
    if (cGrid) cGrid.innerHTML = '';
    if (filters) filters.innerHTML = '<button type="button" class="ds-chip is-active" data-series="all">All Stories (0)</button>';
    grid.innerHTML =
      '<div style="grid-column:1/-1;text-align:center;padding:56px 20px;background:#fff;border:1.5px dashed var(--sf-border-strong,#d1d5db);border-radius:16px;">' +
        '<p style="font-weight:700;color:var(--sf-muted,#6b7280);margin:0;">No divine stories are currently available.</p>' +
      '</div>';
  }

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

  function renderSpecialsAndCombos() {
    var sGrid = document.getElementById('dsSpecialsGrid');
    var cGrid = document.getElementById('dsCombosGrid');

    function cardFor(p, isCombo) {
      var attrs = p.attributes || {};
      var eff = C.effectivePrice(p.base_price, p.discount_price);
      var orig = Number(p.base_price || 0);
      var hasDisc = eff < orig;
      var href = C.productHref(p.slug);
      var img = p.default_thumbnail_url || p.default_image_url;
      var inc = (p.product_included_items || []).slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
      var payload = esc(JSON.stringify({
        item_kind: 'divine_stories',
        product_id: p.id,
        product_slug: p.slug,
        sub_type: attrs.sub_type || null,
        product_type: 'standard',
        title: p.name,
        unit_price: eff,
        quantity: 1,
        min_qty: 1,
        image_url: img || '',
        emoji: p.fallback_emoji || '🎁',
        selected_image_url: p.default_image_url || img || ''
      }));

      return '<article class="ds-special-card' + (isCombo ? ' is-combo' : '') + '">' +
        (!isCombo && img
          ? '<a href="' + esc(href) + '" class="ds-special-media"><img src="' + esc(C.resolveAssetUrl(img)) + '" alt="' + esc(p.name) + '" loading="lazy" />' +
              (p.badge ? '<span class="ds-series-badge" style="background:' + esc(attrs.series_color || '#b45309') + ';">' + esc(p.badge) + '</span>' : '') +
            '</a>'
          : '') +
        '<div class="ds-special-body">' +
          (isCombo && p.badge ? '<span class="ds-combo-pill">' + esc(p.badge) + '</span>' : '') +
          '<h3 class="ds-special-title">' + esc(p.name) + '</h3>' +
          '<p class="ds-special-desc">' + esc(p.short_description || '') + '</p>' +
          (inc.length
            ? '<ul class="ds-special-inc">' + inc.map(function (it) {
                return '<li><span style="color:var(--sf-green);">✔</span><span>' + esc(it.name) + '</span></li>';
              }).join('') + '</ul>'
            : '') +
          '<div class="ds-special-price-row">' +
            '<strong class="ds-special-price">' + fmtINR(eff) + '</strong>' +
            (hasDisc ? '<s class="ds-special-mrp">MRP ' + fmtINR(orig) + '</s>' : '') +
            (attrs.bulk_moq ? '<span class="ds-moq-note">Bulk MOQ ' + Number(attrs.bulk_moq) + '</span>' : '') +
          '</div>' +
          '<div class="ds-card-actions">' +
            '<a href="' + esc(href) + '" class="sf-btn sf-btn-outline sf-btn-xs">View Details</a>' +
            '<button type="button" class="sf-btn sf-btn-primary sf-btn-xs" data-ds-add="' + payload + '">Add to Cart</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }

    function bindAdds(root) {
      root.querySelectorAll('[data-ds-add]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          try { if (global.HBLCart) global.HBLCart.addItem(JSON.parse(btn.getAttribute('data-ds-add'))); } catch (_) {}
        });
      });
    }

    if (sGrid && state.specials.length) {
      sGrid.innerHTML = state.specials.map(function (p) { return cardFor(p, false); }).join('');
      bindAdds(sGrid);
    }
    if (cGrid && state.combos.length) {
      cGrid.innerHTML = state.combos.map(function (p) { return cardFor(p, true); }).join('');
      bindAdds(cGrid);
    }
  }

  function bindComboTabs() {
    var tabs = document.querySelectorAll('[data-combo-tab]');
    var stdTbl = document.getElementById('dsComboTableStd');
    var custTbl = document.getElementById('dsComboTableCust');
    if (!tabs.length || !stdTbl || !custTbl) return;
    tabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mode = btn.getAttribute('data-combo-tab');
        tabs.forEach(function (t) {
          var active = t === btn;
          t.classList.toggle('is-active', active);
          t.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        stdTbl.style.display = mode === 'std' ? 'block' : 'none';
        custTbl.style.display = mode === 'cust' ? 'block' : 'none';
      });
    });
  }

  async function renderDynamicComboTables() {
    var stdWrap = document.getElementById('dsComboTableStd');
    var custWrap = document.getElementById('dsComboTableCust');
    var c = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (!c) {
      var offMsg = '<div style="padding:20px;text-align:center;color:var(--sf-muted,#6b7280);font-weight:700;">Combo pricing is temporarily unavailable.</div>';
      if (stdWrap) stdWrap.innerHTML = offMsg;
      if (custWrap) custWrap.innerHTML = offMsg;
      return;
    }
    try {
      var res = await c.from('bundle_pricing_rules')
        .select('*')
        .eq('category_slug', 'divine_stories')
        .eq('is_active', true)
        .order('min_qty', { ascending: true });
      if (res.error) {
        var errMsg = '<div style="padding:20px;text-align:center;color:var(--sf-muted,#6b7280);font-weight:700;">Could not load live combo pricing right now.</div>';
        if (stdWrap) stdWrap.innerHTML = errMsg;
        if (custWrap) custWrap.innerHTML = errMsg;
        return;
      }
      if (!Array.isArray(res.data) || !res.data.length) return;

      function buildTable(rules, unitFallback) {
        if (!rules.length) return '';
        var rows = rules.map(function (r, idx) {
          var q = Number(r.min_qty);
          var cp = Number(r.combo_price);
          var save = r.savings_hint != null ? Number(r.savings_hint) : Math.max(0, Math.round(unitFallback * q - cp));
          var hl = idx === rules.length - 1 ? ' class="is-highlight"' : '';
          return '<tr' + hl + '><td><strong>' + q + ' Books</strong></td><td><strong>' + fmtINR(cp) + '</strong></td>' +
            '<td><span class="ds-save-pill">Save ' + fmtINR(save) + '</span></td>' +
            '<td>' + fmtINR(cp + 60) + '</td><td>' + fmtINR(cp + 99) + '</td><td>' + fmtINR(cp + 120) + '</td></tr>';
        }).join('');
        return '<table class="ds-combo-table"><thead><tr>' +
          '<th>Pack Size</th><th>Combo Price</th><th>Savings</th>' +
          '<th>Chennai (+₹60)</th><th>Rest of TN (+₹99)</th><th>Other States (+₹120)</th>' +
          '</tr></thead><tbody>' + rows + '</tbody></table>';
      }

      var stdRules = res.data.filter(function (r) { return r.edition_type === 'standard'; });
      var custRules = res.data.filter(function (r) { return r.edition_type === 'customized'; });
      if (stdWrap && stdRules.length) stdWrap.innerHTML = buildTable(stdRules, 75);
      if (custWrap && custRules.length) custWrap.innerHTML = buildTable(custRules, 90);
    } catch (_) {
      var netMsg = '<div style="padding:20px;text-align:center;color:var(--sf-muted,#6b7280);font-weight:700;">Could not load live combo pricing right now.</div>';
      if (stdWrap) stdWrap.innerHTML = netMsg;
      if (custWrap) custWrap.innerHTML = netMsg;
    }
  }

  async function loadDivineCatalog() {
    var grid = document.getElementById('divineGrid');
    if (!grid || state.loading) return;
    state.loading = true;

    renderDynamicComboTables();

    if (!global.HBLAuth || !global.HBLAuth.getClient()) {
      state.loading = false;
      renderLoadError(
        grid,
        'Could not load divine stories',
        'Unable to connect to our store service right now. Please try again.'
      );
      return;
    }

    var res;
    try {
      res = await C.fetchProducts({ categorySlug: 'divine_stories' });
    } catch (err) {
      state.loading = false;
      renderLoadError(
        grid,
        isNetworkError(err) ? 'Connection error' : 'Could not load divine stories',
        isNetworkError(err)
          ? 'Could not connect to load divine stories. Please check your internet connection and try again.'
          : 'We encountered a temporary server error while loading divine stories. Please try again.'
      );
      return;
    }
    state.loading = false;

    if (!res || res.error) {
      var errObj = res && res.error ? res.error : null;
      renderLoadError(
        grid,
        isNetworkError(errObj) ? 'Connection error' : 'Could not load divine stories',
        isNetworkError(errObj)
          ? 'Could not connect to load divine stories. Please check your internet connection and try again.'
          : 'We encountered a temporary server error while loading divine stories. Please try again.'
      );
      return;
    }

    if (!Array.isArray(res.data)) {
      renderLoadError(
        grid,
        'Could not load divine stories',
        'Received invalid divine stories data from the server. Please try again.'
      );
      return;
    }

    if (!res.data.length) {
      renderEmptyDivine(grid);
      return;
    }

    state.books = res.data.filter(function (p) {
      var st = (p.attributes || {}).sub_type || '';
      return st !== 'devotional_special' && st !== 'devotional_combo';
    });
    state.specials = res.data.filter(function (p) { return (p.attributes || {}).sub_type === 'devotional_special'; });
    state.combos = res.data.filter(function (p) { return (p.attributes || {}).sub_type === 'devotional_combo'; });
    renderFilters();
    renderGrid();
    renderSpecialsAndCombos();
    renderGallery();
  }

  async function init() {
    bindComboTabs();
    if (!document.getElementById('divineGrid')) return;
    await loadDivineCatalog();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
