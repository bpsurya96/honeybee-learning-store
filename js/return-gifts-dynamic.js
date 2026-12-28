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

  var state = { gifts: [], tier: 'all' };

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
        if (state.gifts.length) renderGrid();
        else filterFallbackCards();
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

  /* Interactive Party Budget Calculator */
  function updateCalculator() {
    var bInp = document.getElementById('rgCalcBudget');
    var rInp = document.getElementById('rgCalcRange');
    var qInp = document.getElementById('rgCalcQty');
    var lbl = document.getElementById('rgCalcBudgetLabel');
    var out = document.getElementById('rgCalcResult');
    if (!bInp || !qInp || !out) return;

    var budget = Math.max(1, Number(bInp.value) || 100);
    var qty = Math.max(10, Math.min(500, parseInt(qInp.value, 10) || 10));
    if (lbl) lbl.textContent = fmtINR(budget);
    if (rInp) rInp.value = String(Math.max(39, Math.min(250, budget)));

    document.querySelectorAll('[data-rg-preset]').forEach(function (c) {
      c.classList.toggle('is-active', Number(c.getAttribute('data-rg-preset')) === budget);
    });

    if (!state.gifts.length) return;
    var sorted = state.gifts.slice().sort(function (a, b) {
      return C.effectivePrice(a.base_price, a.discount_price) - C.effectivePrice(b.base_price, b.discount_price);
    });
    var affordable = sorted.filter(function (g) { return C.effectivePrice(g.base_price, g.discount_price) <= budget; });
    var nextPack = sorted.find(function (g) { return C.effectivePrice(g.base_price, g.discount_price) > budget; });

    var statusHtml = '';
    var picks = [];
    if (!affordable.length) {
      var minG = sorted[0];
      statusHtml = '<div class="rgc-status warn">Packs start at ' + fmtINR(C.effectivePrice(minG.base_price, minG.discount_price)) + '/child — closest match:</div>';
      picks = [minG];
    } else {
      picks = affordable.slice(-2).reverse();
      var bestP = C.effectivePrice(picks[0].base_price, picks[0].discount_price);
      var save = Math.round(budget - bestP);
      statusHtml = '<div class="rgc-status">✅ Best match' + (picks.length > 1 ? 'es' : '') + ' within ' + fmtINR(budget) + '/child' + (save > 0 ? ' (save ' + fmtINR(save * qty) + ' total!)' : '') + '</div>';
    }

    var picksHtml = picks.map(function (g) {
      var eff = C.effectivePrice(g.base_price, g.discount_price);
      var isPrem = Boolean((g.attributes || {}).is_premium || eff >= 200);
      var firstItem = ((g.product_included_items || [])[0] || {}).name || 'Personalised gift set';
      return '<div class="rgc-pick' + (isPrem ? ' is-premium' : '') + '">' +
        '<div class="rgc-pick-info">' +
          '<div class="rgc-pick-name">' + esc((g.fallback_emoji || '🎁') + ' ' + g.name) + ' — ' + fmtINR(eff) + '</div>' +
          '<div class="rgc-pick-meta">' + esc(firstItem) + '</div>' +
          '<div class="rgc-pick-total">Total for ' + qty + ' kids: ' + fmtINR(eff * qty) + '</div>' +
        '</div>' +
        '<button type="button" class="sf-btn sf-btn-primary sf-btn-xs" data-rg-add="' + buildPayload(g, qty) + '">Add ' + qty + ' Sets</button>' +
      '</div>';
    }).join('');

    var noteHtml = nextPack
      ? '<div class="rgc-note">💡 Upgrade tip: Add just <strong>' + fmtINR(C.effectivePrice(nextPack.base_price, nextPack.discount_price) - budget) + '/child</strong> to unlock <strong>' + esc(nextPack.name) + '</strong> (' + fmtINR(C.effectivePrice(nextPack.base_price, nextPack.discount_price)) + '/set).</div>'
      : '<div class="rgc-note">🎉 Your budget unlocks our top premium celebration pack!</div>';

    out.innerHTML = statusHtml + picksHtml + noteHtml;
    bindAddButtons(out);
  }

  function bindCalculator() {
    var bInp = document.getElementById('rgCalcBudget');
    var rInp = document.getElementById('rgCalcRange');
    var qInp = document.getElementById('rgCalcQty');
    var dec = document.getElementById('rgQtyDec');
    var inc = document.getElementById('rgQtyInc');

    if (rInp && bInp) {
      rInp.addEventListener('input', function () { bInp.value = rInp.value; updateCalculator(); });
      bInp.addEventListener('input', updateCalculator);
    }
    if (qInp) qInp.addEventListener('input', updateCalculator);
    if (dec && qInp) dec.addEventListener('click', function () {
      qInp.value = String(Math.max(10, (parseInt(qInp.value, 10) || 10) - 5));
      updateCalculator();
    });
    if (inc && qInp) inc.addEventListener('click', function () {
      qInp.value = String(Math.min(500, (parseInt(qInp.value, 10) || 10) + 5));
      updateCalculator();
    });
    document.querySelectorAll('[data-rg-preset]').forEach(function (chip) {
      chip.addEventListener('click', function () {
        if (bInp) bInp.value = chip.getAttribute('data-rg-preset');
        updateCalculator();
      });
    });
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

  async function init() {
    if (!document.getElementById('rgGrid')) return;
    bindFilters();
    bind3DInteractions();
    try {
      var res = await C.fetchProducts({ categorySlug: 'return_gifts' });
      if (res.error || !Array.isArray(res.data) || !res.data.length) return;
      state.gifts = res.data;
      var allBtn = document.querySelector('#rgFilters [data-tier="all"]');
      if (allBtn) allBtn.textContent = 'All Packs (' + state.gifts.length + ')';
      renderGrid();
      renderTable();
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
