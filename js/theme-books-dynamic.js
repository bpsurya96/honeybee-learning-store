/* HoneyBee Learning — Dedicated Theme Based Books Loader + Smart Matcher */
(function (global) {
  'use strict';

  var C = global.HBLCatalog;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function inferVibe(slug, name) {
    var s = (String(slug || '') + ' ' + String(name || '')).toLowerCase();
    if (/krishna|murugan|radha|ganesh|shiva|siva|hanuman|spiritual|devotional/.test(s)) return 'devotional';
    if (/batman|hulk|spider|singham|robot|superhero|vir-robot/.test(s)) return 'heroes';
    if (/dino|jungle|ocean|butterfly|animal|safari/.test(s)) return 'animals';
    if (/space|thomas|car|train|vehicle|rocket/.test(s)) return 'vehicles';
    return 'magic';
  }

  var state = {
    themes: [],
    mat: 'all',
    age: 'all',
    ed: 'all',
    vibe: 'all',
    query: ''
  };

  function matchingPriceForTheme(p) {
    var vars = (p.product_variations || []).filter(function (v) { return v.is_active !== false; });
    if (!vars.length) return C ? C.effectivePrice(p.base_price, p.discount_price) : Number(p.base_price || 299);
    var filtered = vars.filter(function (v) {
      if (state.mat !== 'all' && (v.material || 'paper') !== state.mat) return false;
      if (state.ed !== 'all' && (v.edition_type || 'standard') !== state.ed) return false;
      if (state.age !== 'all') {
        var lbl = String(v.age_label || '');
        var matchesAge = lbl.indexOf(state.age) !== -1 || lbl.indexOf(state.age.replace('-', '–')) !== -1;
        if (!matchesAge) return false;
      }
      return true;
    });
    var pool = filtered.length ? filtered : vars;
    var prices = pool.map(function (v) { return C ? C.effectivePrice(v.price_inr, v.discount_price_inr) : Number(v.price_inr || 299); });
    return Math.min.apply(null, prices);
  }

  function availableMaterials(p) {
    var vars = (p.product_variations || []).filter(function (v) { return v.is_active !== false; });
    if (!vars.length) {
      var m = (p.attributes || {}).material_type || 'paper';
      return [m];
    }
    var map = {};
    vars.forEach(function (v) { map[v.material || 'paper'] = true; });
    return Object.keys(map);
  }

  function filteredThemes() {
    var q = state.query.trim().toLowerCase();
    return state.themes.filter(function (p) {
      var mats = availableMaterials(p);
      if (state.mat !== 'all' && mats.indexOf(state.mat) === -1) return false;

      if (state.vibe === 'popular' && !p.is_featured && !/popular|bestseller/i.test(String(p.badge || ''))) return false;
      if (state.vibe !== 'all' && state.vibe !== 'popular') {
        if (inferVibe(p.slug, p.name) !== state.vibe) return false;
      }

      if (state.age !== 'all' || state.ed !== 'all') {
        var vars = (p.product_variations || []).filter(function (v) { return v.is_active !== false; });
        if (vars.length) {
          var okVar = vars.some(function (v) {
            if (state.mat !== 'all' && (v.material || 'paper') !== state.mat) return false;
            if (state.ed !== 'all' && (v.edition_type || 'standard') !== state.ed) return false;
            if (state.age !== 'all') {
              var lbl = String(v.age_label || '');
              return lbl.indexOf(state.age) !== -1 || lbl.indexOf(state.age.replace('-', '–')) !== -1;
            }
            return true;
          });
          if (!okVar) return false;
        }
      }

      if (q) {
        var hay = (p.name + ' ' + (p.short_description || '') + ' ' + (p.badge || '') + ' ' + p.slug).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
  }

  function updateMatcherSummary(list) {
    var cntEl = document.getElementById('tbMatchCount');
    var prEl = document.getElementById('tbMatchPrice');
    var descEl = document.getElementById('tbMatchDesc');
    var perksEl = document.getElementById('tbMatchPerks');

    if (cntEl) cntEl.textContent = list.length + ' matching theme' + (list.length === 1 ? '' : 's');
    if (prEl) {
      if (list.length) {
        var minP = Math.min.apply(null, list.map(matchingPriceForTheme));
        prEl.textContent = 'From ' + fmtINR(minP);
      } else {
        prEl.textContent = 'No match';
      }
    }
    if (descEl) {
      var parts = [];
      if (state.mat === 'paper') parts.push('Paper (A4 · 50 thick 250 GSM pages)');
      else if (state.mat === 'reusable') parts.push('Reusable (laminated wipe & clean, 100+ uses)');
      else parts.push('Paper & Reusable formats');
      if (state.age !== 'all') parts.push('Ages ' + state.age.replace('-', '–') + ' yrs');
      if (state.ed === 'customized') parts.push('Customized with child name & photo');
      else if (state.ed === 'standard') parts.push('Standard ready-to-ship edition');
      descEl.textContent = 'Showing: ' + parts.join(' · ') + '.';
    }
    if (perksEl) {
      var perks = [];
      if (state.mat === 'reusable') perks.push('✔ Waterproof laminated pages + whiteboard marker included');
      else perks.push('✔ Thick 250 GSM pages + pencil, eraser & stickers included');
      if (state.ed === 'customized') perks.push('✔ Your child’s name & cover photo printed right on the book');
      else perks.push('✔ Standard & Name/Photo Customized editions available');
      perks.push('✔ No online payment needed to place an order request');
      perksEl.innerHTML = perks.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('');
    }
  }

  function renderGrid() {
    var grid = document.getElementById('tbGrid');
    var empty = document.getElementById('tbEmpty');
    var countBar = document.getElementById('tbCountBar');
    if (!grid) return;
    if (!state.themes.length) return;

    var list = filteredThemes();
    updateMatcherSummary(list);

    if (countBar) countBar.innerHTML = 'Showing <strong>' + list.length + '</strong> of ' + state.themes.length + ' themes';
    if (!list.length) {
      grid.innerHTML = '';
      if (empty) empty.style.display = 'block';
      return;
    }
    if (empty) empty.style.display = 'none';

    grid.innerHTML = list.map(function (p) {
      var thumb = p.default_thumbnail_url || p.default_image_url;
      var mats = availableMaterials(p);
      var matLabel = mats.length > 1 ? 'Paper & Reusable' : (mats[0] === 'reusable' ? '♻️ Reusable' : '📄 Paper');
      var isReuseOnly = mats.length === 1 && mats[0] === 'reusable';
      var ageGroups = (p.product_age_groups || []).filter(function (a) { return a.is_active !== false; });
      var ageTags = ageGroups.length
        ? ageGroups.map(function (a) { return '<span>' + esc(a.label.replace(/^Age\s*/i, '')) + '</span>'; }).join('')
        : '<span>2–5</span><span>5–8</span><span>8–12</span>';
      var minPrice = matchingPriceForTheme(p);
      var href = C ? C.productHref(p.slug) : ('/products/detail.html?slug=' + encodeURIComponent(p.slug));

      return '<article class="tb-card" data-slug="' + esc(p.slug) + '" data-tb-tilt>' +
        '<a href="' + esc(href) + '" class="tb-card-media">' +
          '<img src="' + esc(C ? C.resolveAssetUrl(thumb) : thumb) + '" alt="' + esc(p.name) + '" loading="lazy" />' +
          '<span class="tb-3d-spine" aria-hidden="true"></span>' +
          '<span class="tb-3d-glare" aria-hidden="true"></span>' +
          (p.badge ? '<span class="tb-badge' + (isReuseOnly ? ' is-green' : '') + '">' + esc(p.badge) + '</span>' : '') +
          '<span class="tb-mat-pill">' + esc(matLabel) + '</span>' +
        '</a>' +
        '<div class="tb-card-body">' +
          '<h3 class="tb-card-title">' + esc(p.name) + '</h3>' +
          '<p class="tb-card-desc">' + esc(p.short_description || '') + '</p>' +
          '<div class="tb-ages">' + ageTags + '</div>' +
          '<div class="tb-card-foot">' +
            '<strong>From ' + fmtINR(minPrice) + '</strong>' +
            '<a href="' + esc(href) + '" class="sf-btn sf-btn-primary sf-btn-xs">Customize →</a>' +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');
  }

  function resetAll() {
    state.mat = 'all'; state.age = 'all'; state.ed = 'all'; state.vibe = 'all'; state.query = '';
    var sInp = document.getElementById('tbSearchInput');
    var sClr = document.getElementById('tbSearchClear');
    if (sInp) sInp.value = '';
    if (sClr) sClr.style.display = 'none';
    document.querySelectorAll('[data-tb-mat]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-tb-mat') === 'all'); });
    document.querySelectorAll('[data-tb-age]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-tb-age') === 'all'); });
    document.querySelectorAll('[data-tb-ed]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-tb-ed') === 'all'); });
    document.querySelectorAll('[data-tb-vibe]').forEach(function (b) { b.classList.toggle('is-active', b.getAttribute('data-tb-vibe') === 'all'); });
    renderGrid();
  }

  function bindControls() {
    document.querySelectorAll('[data-tb-mat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mat = btn.getAttribute('data-tb-mat');
        document.querySelectorAll('[data-tb-mat]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        renderGrid();
      });
    });
    document.querySelectorAll('[data-tb-age]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.age = btn.getAttribute('data-tb-age');
        document.querySelectorAll('[data-tb-age]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        renderGrid();
      });
    });
    document.querySelectorAll('[data-tb-ed]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.ed = btn.getAttribute('data-tb-ed');
        document.querySelectorAll('[data-tb-ed]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        renderGrid();
      });
    });
    document.querySelectorAll('[data-tb-vibe]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.vibe = btn.getAttribute('data-tb-vibe');
        document.querySelectorAll('[data-tb-vibe]').forEach(function (b) { b.classList.toggle('is-active', b === btn); });
        renderGrid();
      });
    });

    var sInp = document.getElementById('tbSearchInput');
    var sClr = document.getElementById('tbSearchClear');
    if (sInp) {
      sInp.addEventListener('input', function () {
        state.query = sInp.value;
        if (sClr) sClr.style.display = sInp.value ? 'inline-block' : 'none';
        renderGrid();
      });
    }
    if (sClr && sInp) {
      sClr.addEventListener('click', function () {
        sInp.value = ''; state.query = ''; sClr.style.display = 'none'; sInp.focus();
        renderGrid();
      });
    }
    ['tbResetBtn', 'tbEmptyReset'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', resetAll);
    });
  }

  function bind3DCoverflowAndTilt() {
    var cf = document.getElementById('tbCoverflow');
    if (cf) {
      var items = Array.prototype.slice.call(cf.querySelectorAll('.tb-cf-item'));
      var labelEl = document.getElementById('tbCfLabel');
      var activeIdx = 1; // Dino center by default

      function paint() {
        var n = items.length;
        items.forEach(function (el, i) {
          var diff = i - activeIdx;
          if (diff > n / 2) diff -= n;
          if (diff < -n / 2) diff += n;
          el.setAttribute('data-pos', String(diff));
          if (diff === 0 && labelEl) {
            labelEl.textContent = '✨ ' + (el.getAttribute('data-cf-label') || 'Featured') + ' · Name + Photo Custom';
          }
        });
      }

      var prev = document.getElementById('tbCfPrev');
      var next = document.getElementById('tbCfNext');
      if (prev) prev.addEventListener('click', function () { activeIdx = (activeIdx - 1 + items.length) % items.length; paint(); });
      if (next) next.addEventListener('click', function () { activeIdx = (activeIdx + 1) % items.length; paint(); });
      items.forEach(function (el, i) {
        el.addEventListener('click', function (e) {
          if (i !== activeIdx) {
            e.preventDefault();
            activeIdx = i;
            paint();
          }
        });
      });
      paint();
    }

    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var canHover = global.matchMedia && global.matchMedia('(hover: hover) and (pointer: fine)').matches;
    var grid = document.getElementById('tbGrid');
    if (grid && canHover && !reduced) {
      var active = null;
      grid.addEventListener('pointermove', function (e) {
        var card = e.target.closest('[data-tb-tilt]');
        if (!card) {
          if (active) { active.style.removeProperty('--rx'); active.style.removeProperty('--ry'); active.classList.remove('is-tilting'); active = null; }
          return;
        }
        if (active && active !== card) {
          active.style.removeProperty('--rx'); active.style.removeProperty('--ry'); active.classList.remove('is-tilting');
        }
        active = card;
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        card.classList.add('is-tilting');
        card.style.setProperty('--rx', ((0.5 - py) * 9).toFixed(2) + 'deg');
        card.style.setProperty('--ry', ((px - 0.5) * 11).toFixed(2) + 'deg');
        card.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
        card.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      });
      grid.addEventListener('pointerleave', function () {
        if (!active) return;
        active.style.removeProperty('--rx'); active.style.removeProperty('--ry'); active.classList.remove('is-tilting'); active = null;
      });
    }
  }

  async function init() {
    if (!document.getElementById('tbGrid')) return;
    bindControls();
    bind3DCoverflowAndTilt();
    if (!C) return;
    try {
      var res = await C.fetchProducts({ categorySlug: 'theme_books' });
      if (res.error || !Array.isArray(res.data) || !res.data.length) return;
      state.themes = res.data;
      var allVibe = document.querySelector('[data-tb-vibe="all"]');
      if (allVibe) allVibe.textContent = 'All (' + state.themes.length + ')';
      renderGrid();
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
