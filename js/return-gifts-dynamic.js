/* HoneyBee Learning — Dynamic Return Gifts Loader + Interactive Budget Calculator */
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

  var state = { gifts: [], tier: 'all', loading: false, status: 'loading' };

  function isNetworkError(err) {
    if (!err) return false;
    var msg = String(err.message || err.details || err || '');
    return /failed to fetch|networkerror|load failed|fetch failed|network request failed|timed out|err_network|err_internet/i.test(msg);
  }

  function renderLoadError(grid, title, message) {
    state.gifts = [];
    state.status = 'error';
    global.__hblReturnGiftsPromise = null;
    var tbody = document.getElementById('rgTableBody');
    if (tbody) tbody.innerHTML = '';

    grid.innerHTML =
      '<div style="grid-column:1/-1;text-align:center;padding:56px 20px;background:#fff;border:1.5px solid var(--sf-border,#e5e7eb);border-radius:16px;" role="alert">' +
        '<h2 style="margin:0 0 8px;">' + esc(title) + '</h2>' +
        '<p style="color:var(--sf-muted,#6b7280);margin:0 0 18px;">' + esc(message) + '</p>' +
        '<button type="button" id="rgRetryBtn" class="sf-btn sf-btn-primary">Retry</button>' +
      '</div>';

    var btn = document.getElementById('rgRetryBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        if (state.loading) return;
        btn.disabled = true;
        btn.textContent = 'Retrying…';
        loadReturnGifts(true);
      });
    }
  }

  function renderEmptyGifts(grid) {
    state.gifts = [];
    state.status = 'empty';
    var tbody = document.getElementById('rgTableBody');
    var allBtn = document.querySelector('#rgFilters [data-tier="all"]');
    if (tbody) tbody.innerHTML = '';
    if (allBtn) allBtn.textContent = 'All Packs (0)';
    grid.innerHTML =
      '<div style="grid-column:1/-1;text-align:center;padding:56px 20px;background:#fff;border:1.5px dashed var(--sf-border-strong,#d1d5db);border-radius:16px;">' +
        '<p style="font-weight:700;color:var(--sf-muted,#6b7280);margin:0;">No return gift packs are currently available.</p>' +
      '</div>';
  }

  function buildPayload(g, qty) {
    var eff = C.effectivePrice(g.base_price, g.discount_price);
    var moq = Math.max(10, Number(g.min_order_qty || 10));
    var thumb = g.default_thumbnail_url || g.default_image_url;
    return esc(JSON.stringify({
      item_kind: 'return_gifts',
      product_id: g.id,
      product_slug: g.slug,
      title: g.name,
      unit_price: eff,
      quantity: Math.max(moq, qty || moq),
      min_qty: moq,
      image_url: thumb || '',
      emoji: g.fallback_emoji || '🎁',
      selected_image_url: g.default_image_url || thumb || ''
    }));
  }

  function bindAddButtons(root) {
    if (!root) return;
    root.querySelectorAll('[data-rg-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        try {
          var item = JSON.parse(btn.getAttribute('data-rg-add'));
          if (global.HBLCart) global.HBLCart.addItem(item);
        } catch (_) {}
      });
    });
  }

  function priceTier(price) {
    var eff = Number(price || 0);
    if (eff < 50) return 'under50';
    if (eff < 100) return 'under100';
    if (eff < 200) return 'under200';
    return 'premium';
  }

  function filterFallbackCards() {
    var grid = document.getElementById('rgGrid');
    if (!grid) return;
    grid.querySelectorAll('.rg-card').forEach(function (card) {
      var p = Number(card.getAttribute('data-price') || 0);
      var cardTier = p > 0 ? priceTier(p) : (card.getAttribute('data-tier') || 'all');
      var show = state.tier === 'all' || cardTier === state.tier;
      card.style.display = show ? '' : 'none';
    });
  }

  function bindFilters() {
    var wrap = document.getElementById('rgFilters');
    if (!wrap) return;
    wrap.querySelectorAll('[data-tier]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.tier = btn.getAttribute('data-tier');
        wrap.querySelectorAll('[data-tier]').forEach(function (b) {
          var active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
        });
        if (state.status === 'ready') renderGrid();
        else if (state.status === 'loading') filterFallbackCards();
      });
    });
  }

  function renderGrid() {
    var grid = document.getElementById('rgGrid');
    if (!grid) return;
    var filtered = state.tier === 'all'
      ? state.gifts
      : state.gifts.filter(function (g) {
          var eff = C.effectivePrice(g.base_price, g.discount_price);
          return priceTier(eff) === state.tier;
        });

    if (!filtered.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:36px 16px;background:#fff;border:1.5px dashed var(--sf-border-strong);border-radius:16px;"><p style="font-weight:700;color:var(--sf-muted);margin:0;">No packs in this price range.</p></div>';
      return;
    }

    grid.innerHTML = filtered.map(function (g) {
      var attrs = g.attributes || {};
      var eff = C.effectivePrice(g.base_price, g.discount_price);
      var tier = priceTier(eff);
      var moq = Math.max(10, Number(g.min_order_qty || 10));
      var isPremium = Boolean(attrs.is_premium || eff >= 200);
      var printType = attrs.print_type || 'Colour';
      var items = (g.product_included_items || []).slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
      var thumb = g.default_thumbnail_url || g.default_image_url;
      var href = C.productHref(g.slug);

      return '<article class="rg-card' + (isPremium ? ' is-premium' : '') + '" data-tier="' + esc(tier) + '" data-price="' + esc(eff) + '" data-rg-tilt>' +
        '<a href="' + esc(href) + '" class="rg-card-media' + (isPremium ? ' is-gold' : '') + '" style="text-decoration:none;">' +
          '<span class="rg-3d-lid" aria-hidden="true"><span class="rg-3d-ribbon"></span></span>' +
          '<span class="rg-3d-glare" aria-hidden="true"></span>' +
          (g.badge ? '<span class="rg-tier-badge">' + esc(g.badge) + '</span>' : '') +
          '<span class="rg-print-badge' + (printType === 'Colour' ? ' is-col' : '') + '">' + esc(printType) + '</span>' +
          (thumb
            ? '<img src="' + esc(C.resolveAssetUrl(thumb)) + '" alt="' + esc(g.name) + '" loading="lazy" />'
            : '<span class="rg-emoji">' + esc(g.fallback_emoji || '🎁') + '</span>') +
        '</a>' +
        '<div class="rg-card-body">' +
          '<h3 class="rg-card-title">' + esc(g.name) + '</h3>' +
          '<div class="rg-price-row"><strong>' + fmtINR(eff) + '</strong><span class="rg-moq">MOQ ' + moq + '</span></div>' +
          (items.length
            ? '<ul class="rg-items">' + items.slice(0, 3).map(function (it) { return '<li><span>✓</span> ' + esc(it.name) + '</li>'; }).join('') + '</ul>'
            : '') +
          '<div class="rg-actions">' +
            '<a href="' + esc(href) + '" class="sf-btn sf-btn-outline sf-btn-xs">Details</a>' +
            '<button type="button" class="sf-btn sf-btn-primary sf-btn-xs" data-rg-add="' + buildPayload(g, moq) + '">Add ' + moq + '</button>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    bindAddButtons(grid);
  }

  function renderTable() {
    var tbody = document.getElementById('rgTableBody');
    if (!tbody) return;
    tbody.innerHTML = state.gifts.map(function (g) {
      var attrs = g.attributes || {};
      var eff = C.effectivePrice(g.base_price, g.discount_price);
      var moq = Math.max(10, Number(g.min_order_qty || 10));
      var printType = attrs.print_type || 'Colour';
      var isPremium = Boolean(attrs.is_premium || eff >= 200);
      var items = (g.product_included_items || []).slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
      var first = items[0] ? items[0].name : '—';
      var hasCrayon = items.some(function (i) { return /crayon/i.test(i.name); });
      var hasCard = items.some(function (i) { return /thank/i.test(i.name); });
      return '<tr' + (isPremium ? ' class="is-premium"' : '') + '>' +
        '<td><a href="' + esc(C.productHref(g.slug)) + '" class="rg-t-link"><strong>' + esc((g.fallback_emoji || '🎁') + ' ' + g.name) + '</strong></a></td>' +
        '<td>' + esc(first) + '</td>' +
        '<td><span class="rg-pill-sm' + (printType === 'Colour' ? ' is-col' : '') + '">' + esc(printType) + '</span></td>' +
        '<td>' + moq + ' sets</td>' +
        '<td class="' + (hasCrayon ? 'rg-yes' : 'rg-no') + '">' + (hasCrayon ? '✓' : '—') + '</td>' +
        '<td class="' + (hasCard ? 'rg-yes' : 'rg-no') + '">' + (hasCard ? '✓' : '—') + '</td>' +
        '<td><strong class="rg-t-price">' + fmtINR(eff) + '</strong></td>' +
      '</tr>';
    }).join('');
  }

  /* Lightweight 3D Hero Gift Box + Delegated Card Tilt */
  function bind3DInteractions() {
    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var canHover = global.matchMedia && global.matchMedia('(hover: hover) and (pointer: fine)').matches;

    var boxBtn = document.getElementById('rgHeroBoxBtn');
    var box3d = document.getElementById('rgHeroBox3d');
    var hint = document.getElementById('rgHeroBoxHint');

    if (boxBtn && box3d) {
      boxBtn.addEventListener('click', function () {
        var open = boxBtn.classList.toggle('is-open');
        boxBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
        if (hint) hint.textContent = open ? '✨ Tap again to close box' : '👆 Tap box to peek inside';
      });

      if (canHover && !reduced) {
        boxBtn.addEventListener('pointermove', function (e) {
          var r = boxBtn.getBoundingClientRect();
          var nx = (e.clientX - r.left) / r.width - 0.5;
          var ny = (e.clientY - r.top) / r.height - 0.5;
          box3d.style.transform = 'rotateX(' + (-20 - ny * 16).toFixed(1) + 'deg) rotateY(' + (-30 + nx * 28).toFixed(1) + 'deg)';
        });
        boxBtn.addEventListener('pointerleave', function () {
          box3d.style.transform = '';
        });
      }
    }

    var grid = document.getElementById('rgGrid');
    if (grid && canHover && !reduced) {
      var activeCard = null;
      grid.addEventListener('pointermove', function (e) {
        var card = e.target.closest('[data-rg-tilt]');
        if (!card) {
          if (activeCard) {
            activeCard.style.removeProperty('--rx');
            activeCard.style.removeProperty('--ry');
            activeCard.classList.remove('is-tilting');
            activeCard = null;
          }
          return;
        }
        if (activeCard && activeCard !== card) {
          activeCard.style.removeProperty('--rx');
          activeCard.style.removeProperty('--ry');
          activeCard.classList.remove('is-tilting');
        }
        activeCard = card;
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        card.classList.add('is-tilting');
        card.style.setProperty('--rx', ((0.5 - py) * 10).toFixed(2) + 'deg');
        card.style.setProperty('--ry', ((px - 0.5) * 12).toFixed(2) + 'deg');
        card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
      grid.addEventListener('pointerleave', function () {
        if (!activeCard) return;
        activeCard.style.removeProperty('--rx');
        activeCard.style.removeProperty('--ry');
        activeCard.classList.remove('is-tilting');
        activeCard = null;
      });
    }
  }

  async function loadReturnGifts(forceFresh) {
    var grid = document.getElementById('rgGrid');
    if (!grid || state.loading) return;
    state.loading = true;

    if (!global.HBLAuth || !global.HBLAuth.getClient()) {
      state.loading = false;
      renderLoadError(
        grid,
        'Could not load return gifts',
        'Unable to connect to our store service right now. Please try again.'
      );
      return;
    }

    var res;
    try {
      if (forceFresh) global.__hblReturnGiftsPromise = null;
      var fetchP = global.__hblReturnGiftsPromise || (global.__hblReturnGiftsPromise = C.fetchProducts({ categorySlug: 'return_gifts' }));
      res = await fetchP;
    } catch (err) {
      state.loading = false;
      renderLoadError(
        grid,
        isNetworkError(err) ? 'Connection error' : 'Could not load return gifts',
        isNetworkError(err)
          ? 'Could not connect to load return gift packs. Please check your internet connection and try again.'
          : 'We encountered a temporary server error while loading return gift packs. Please try again.'
      );
      return;
    }
    state.loading = false;

    if (!res || res.error) {
      var errObj = res && res.error ? res.error : null;
      renderLoadError(
        grid,
        isNetworkError(errObj) ? 'Connection error' : 'Could not load return gifts',
        isNetworkError(errObj)
          ? 'Could not connect to load return gift packs. Please check your internet connection and try again.'
          : 'We encountered a temporary server error while loading return gift packs. Please try again.'
      );
      return;
    }

    if (!Array.isArray(res.data)) {
      renderLoadError(
        grid,
        'Could not load return gifts',
        'Received invalid return gifts data from the server. Please try again.'
      );
      return;
    }

    if (!res.data.length) {
      renderEmptyGifts(grid);
      return;
    }

    state.gifts = res.data;
    state.status = 'ready';
    var allBtn = document.querySelector('#rgFilters [data-tier="all"]');
    if (allBtn) allBtn.textContent = 'All Packs (' + state.gifts.length + ')';
    renderGrid();
    renderTable();
  }

  async function init() {
    if (!document.getElementById('rgGrid')) return;
    bindFilters();
    bind3DInteractions();
    await loadReturnGifts(false);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
