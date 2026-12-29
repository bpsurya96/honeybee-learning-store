/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Product Page Extras
   1. Recently Viewed Products (`localStorage` — zero SQL required)
   2. Sticky Mobile Add-to-Cart Bar (`<= 640px`, synced live)
   3. 1-Line Bee Points Earn Hint (`10 pts / ₹100`, live-updated)
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var RV_KEY = 'hbl_recently_viewed';
  var MAX_STORED = 10;
  var MAX_SHOWN = 5;
  var PT_VALUE_INR = 0.45;
  var _ptsPer100 = 10;
  var _observer = null;
  var _btnIO = null;
  var _initializedSlug = null;

  var C = global.HBLCatalog;
  var CAT_LABELS = {
    theme_books: 'Theme Book',
    ocean_kits: 'Ocean Kit',
    divine_stories: 'Divine Story',
    return_gifts: 'Return Gift',
    charts: 'Chart'
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function parseINR(text) {
    var cleaned = String(text || '').replace(/[^0-9.]/g, '');
    var n = parseFloat(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function injectStyles() {
    if (document.getElementById('hblExtrasStyle')) return;
    var st = document.createElement('style');
    st.id = 'hblExtrasStyle';
    st.textContent =
      /* 1-line Bee Points Earn Hint */
      '.hbl-bp-hint{margin:8px 0 12px;padding:7px 11px;border-radius:10px;background:#fffbeb;border:1px solid #fde68a;color:#92400e;font-size:0.78rem;font-weight:700;display:flex;align-items:center;gap:6px;line-height:1.3;}' +
      '.hbl-bp-hint strong{color:#78350f;font-weight:900;}' +
      /* Recently Viewed */
      '.hbl-ext-sec{padding:40px 0 44px;border-top:1.5px solid #efe7d6;}' +
      '.hbl-ext-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:18px;}' +
      '.hbl-ext-title{margin:0;font-family:"Fredoka One",cursive;font-size:clamp(1.3rem,2.3vw,1.7rem);color:var(--sf-cocoa,#3b2511);line-height:1.15;}' +
      '.hbl-ext-sub{margin:4px 0 0;font-size:0.86rem;color:var(--sf-muted,#6b5d4d);font-weight:600;}' +
      /* Recently Viewed Grid */
      '.hbl-rv-grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;}' +
      '.hbl-rv-card{display:flex;flex-direction:column;background:#fff;border:1.5px solid #efe7d6;border-radius:14px;overflow:hidden;text-decoration:none;color:inherit;transition:transform 0.15s ease,box-shadow 0.15s ease,border-color 0.15s ease;}' +
      '.hbl-rv-card:hover{transform:translateY(-2px);box-shadow:0 10px 22px rgba(59,37,17,0.09);border-color:#f4a227;}' +
      '.hbl-rv-media{aspect-ratio:4/3;background:#faf6ee;overflow:hidden;display:flex;align-items:center;justify-content:center;}' +
      '.hbl-rv-media.is-contain img{object-fit:contain;padding:6px;}' +
      '.hbl-rv-media img{width:100%;height:100%;object-fit:cover;display:block;}' +
      '.hbl-rv-body{padding:9px 10px 11px;display:flex;flex-direction:column;gap:3px;flex:1;}' +
      '.hbl-rv-name{margin:0;font-size:0.82rem;font-weight:800;color:var(--sf-cocoa,#3b2511);line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}' +
      '.hbl-rv-price{margin-top:auto;font-size:0.84rem;font-weight:900;color:var(--sf-green,#1f6e43);}' +
      /* Sticky Mobile Add-to-Cart Bar */
      '.hbl-sticky-atc{display:none;position:fixed;left:0;right:0;bottom:0;z-index:940;background:rgba(255,253,248,0.97);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-top:1.5px solid #eadcc0;padding:10px 14px calc(10px + env(safe-area-inset-bottom));box-shadow:0 -8px 24px rgba(59,37,17,0.12);align-items:center;justify-content:space-between;gap:12px;transform:translateY(110%);transition:transform 0.22s ease;}' +
      '.hbl-sticky-atc.is-visible{transform:translateY(0);}' +
      '.hbl-sticky-meta{display:flex;flex-direction:column;min-width:0;}' +
      '.hbl-sticky-label{font-size:0.68rem;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#6b5d4d;}' +
      '.hbl-sticky-price{font-size:1.12rem;font-weight:900;color:var(--sf-green,#1f6e43);line-height:1.15;}' +
      '.hbl-sticky-btn{flex-shrink:0;white-space:nowrap;}' +
      '@media(max-width:1024px){.hbl-rv-grid{grid-template-columns:repeat(3,minmax(0,1fr));}}' +
      '@media(max-width:640px){.hbl-ext-sec{padding:28px 0 32px;}.hbl-rv-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}.hbl-sticky-atc{display:flex;}body.hbl-has-sticky{padding-bottom:74px;}}';
    document.head.appendChild(st);
  }

  /* ── 1. Recently Viewed ── */
  function loadRecentlyViewed() {
    try {
      var raw = global.localStorage.getItem(RV_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) { return []; }
  }

  function recordRecentlyViewed(item) {
    if (!item || !item.slug || !item.name) return;
    try {
      var list = loadRecentlyViewed().filter(function (x) { return x && x.slug && x.slug !== item.slug; });
      list.unshift({
        slug: String(item.slug),
        name: String(item.name),
        category_slug: String(item.category_slug || ''),
        price: Number(item.price || 0),
        image_url: String(item.image_url || ''),
        ts: Date.now()
      });
      global.localStorage.setItem(RV_KEY, JSON.stringify(list.slice(0, MAX_STORED)));
    } catch (_) {}
  }

  function renderRecentlyViewed(currentSlug) {
    var mount = document.getElementById('hblRecentlyViewed');
    if (!mount) return;
    var items = loadRecentlyViewed()
      .filter(function (x) { return x && x.slug && x.slug !== currentSlug; })
      .slice(0, MAX_SHOWN);
    if (!items.length) {
      mount.style.display = 'none';
      return;
    }
    injectStyles();
    var fbLogo = basePath() + '/images/logo/logo.png';
    var cards = items.map(function (it) {
      var cat = it.category_slug || '';
      var isContain = cat === 'divine_stories' || cat === 'return_gifts' || cat === 'charts';
      var imgUrl = C && C.resolveAssetUrl ? C.resolveAssetUrl(it.image_url) : (it.image_url || fbLogo);
      var href = C && C.productHref ? C.productHref(it.slug) : (basePath() + '/products/detail.html?slug=' + encodeURIComponent(it.slug));
      var priceTxt = it.price > 0
        ? ((cat === 'theme_books' ? 'From ' : '') + fmtINR(it.price) + (cat === 'return_gifts' ? ' / set' : ''))
        : (CAT_LABELS[cat] || 'View');
      return '<a class="hbl-rv-card" href="' + esc(href) + '">' +
        '<div class="hbl-rv-media' + (isContain ? ' is-contain' : '') + '">' +
          '<img src="' + esc(imgUrl) + '" alt="' + esc(it.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + esc(fbLogo) + '\'" />' +
        '</div>' +
        '<div class="hbl-rv-body">' +
          '<h3 class="hbl-rv-name">' + esc(it.name) + '</h3>' +
          '<div class="hbl-rv-price">' + esc(priceTxt) + '</div>' +
        '</div>' +
      '</a>';
    }).join('');

    mount.innerHTML =
      '<div class="hbl-ext-head">' +
        '<div>' +
          '<h2 class="hbl-ext-title">Recently Viewed</h2>' +
          '<p class="hbl-ext-sub">Pick up right where you left off.</p>' +
        '</div>' +
      '</div>' +
      '<div class="hbl-rv-grid">' + cards + '</div>';
    mount.style.display = 'block';
  }

  /* ── 2. Bee Points Earn Hint & 3. Sticky Mobile Add-to-Cart Bar ── */
  function findActiveTotalEl() {
    return document.getElementById('pbTotal') ||
      document.getElementById('divPbTotal') ||
      document.getElementById('cpTotal');
  }

  function findActiveSubmitBtn() {
    var form = document.getElementById('pdConfigForm') ||
      document.getElementById('pdDivineForm') ||
      document.getElementById('pdSimpleForm') ||
      document.getElementById('colCartForm') ||
      document.querySelector('form.pd-form-card');
    return form ? form.querySelector('button[type="submit"]') : null;
  }

  async function loadLoyaltyRate() {
    var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (!client) return;
    try {
      var r = await client.from('store_settings').select('value_json').eq('key', 'loyalty_rules').maybeSingle();
      var rate = r && !r.error && r.data && r.data.value_json && Number(r.data.value_json.points_per_100_inr);
      if (rate && rate > 0 && rate <= 100) _ptsPer100 = rate;
    } catch (_) {}
  }

  function initHintAndSticky(fallbackPrice) {
    injectStyles();
    var totalEl = findActiveTotalEl();
    var submitBtn = findActiveSubmitBtn();
    var priceBox = document.querySelector('form.pd-form-card .pd-price-box');

    // 1-line Bee Points Earn Hint
    var hintEl = document.getElementById('hblBpEarnHint');
    if (!hintEl && priceBox && priceBox.parentNode) {
      hintEl = document.createElement('div');
      hintEl.id = 'hblBpEarnHint';
      hintEl.className = 'hbl-bp-hint';
      priceBox.parentNode.insertBefore(hintEl, priceBox.nextSibling);
    }

    // Sticky Mobile Add-to-Cart Bar
    var bar = document.getElementById('hblStickyAtc');
    if (!bar && submitBtn) {
      bar = document.createElement('div');
      bar.id = 'hblStickyAtc';
      bar.className = 'hbl-sticky-atc';
      bar.setAttribute('aria-label', 'Quick add to cart');
      bar.innerHTML =
        '<div class="hbl-sticky-meta">' +
          '<span class="hbl-sticky-label">Selected Total</span>' +
          '<strong id="hblStickyPrice" class="hbl-sticky-price">' + fmtINR(fallbackPrice || 0) + '</strong>' +
        '</div>' +
        '<button type="button" id="hblStickyBtn" class="sf-btn sf-btn-primary sf-btn-sm hbl-sticky-btn">Add to Cart 🛒</button>';
      document.body.appendChild(bar);
      document.body.classList.add('hbl-has-sticky');

      document.getElementById('hblStickyBtn').addEventListener('click', function () {
        var realBtn = findActiveSubmitBtn();
        if (!realBtn) return;
        realBtn.click();
        var formErr = document.querySelector('.pd-alert-err[style*="block"], .pd-field-err:not(:empty)');
        if (formErr) {
          formErr.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    function sync() {
      var amt = totalEl ? parseINR(totalEl.textContent) : 0;
      if (!amt && fallbackPrice > 0) amt = Number(fallbackPrice);
      var pts = Math.floor((amt / 100) * _ptsPer100);
      if (hintEl) {
        if (amt > 0 && pts > 0) {
          var worth = Math.floor(pts * PT_VALUE_INR);
          hintEl.innerHTML = '🐝 Earn <strong>~' + pts + ' Bee Points</strong> on this order' + (worth >= 1 ? ' (worth ₹' + worth + ' off next time)' : '') + '!';
          hintEl.style.display = 'flex';
        } else {
          hintEl.style.display = 'none';
        }
      }
      var sp = document.getElementById('hblStickyPrice');
      if (sp) sp.textContent = amt > 0 ? fmtINR(amt) : 'Select options';
    }

    sync();
    if (_observer) _observer.disconnect();
    if (totalEl && typeof MutationObserver !== 'undefined') {
      _observer = new MutationObserver(sync);
      _observer.observe(totalEl, { childList: true, characterData: true, subtree: true });
    }

    if (_btnIO) _btnIO.disconnect();
    if (bar && submitBtn && typeof IntersectionObserver !== 'undefined') {
      _btnIO = new IntersectionObserver(function (entries) {
        var e = entries[0];
        var offscreen = e && !e.isIntersecting;
        bar.classList.toggle('is-visible', Boolean(offscreen));
      }, { threshold: 0.1 });
      _btnIO.observe(submitBtn);
    } else if (bar) {
      bar.classList.add('is-visible');
    }

    loadLoyaltyRate().then(sync);
  }

  function init(opts) {
    opts = opts || {};
    var slug = String(opts.slug || '').trim();
    if (!slug || _initializedSlug === slug) return;
    _initializedSlug = slug;

    recordRecentlyViewed({
      slug: slug,
      name: opts.name || '',
      category_slug: opts.categorySlug || '',
      price: Number(opts.price || 0),
      image_url: opts.imageUrl || ''
    });

    initHintAndSticky(Number(opts.price || 0));
    renderRecentlyViewed(slug);
  }

  global.HBLExtras = { init: init };

  function autoBoot() {
    var recMount = document.getElementById('hblRecommendations');
    if (recMount && recMount.getAttribute('data-rec-auto') === 'true') {
      init({
        slug: recMount.getAttribute('data-rec-slug') || '',
        name: recMount.getAttribute('data-rec-name') || '',
        categorySlug: recMount.getAttribute('data-rec-category') || '',
        price: Number(recMount.getAttribute('data-rec-price') || 0),
        imageUrl: recMount.getAttribute('data-rec-image') || ''
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoBoot);
  else autoBoot();
})(window);
