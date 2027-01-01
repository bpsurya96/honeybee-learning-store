/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Fully Dynamic Homepage Loader
   • Manual customer horizontal scrolling (no auto-movement on books).
   • > 8 products → 2 scrollable rows; ≤ 8 products → 1 scrollable row.
   • Uniform card size across all 4 sections.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var C = global.HBLCatalog;

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  function assetUrl(path) {
    return C ? C.resolveAssetUrl(path) : (path ? path : basePath() + '/images/logo/logo.png');
  }

  function productHref(slug) {
    return C ? C.productHref(slug) : (basePath() + '/products/detail.html?slug=' + encodeURIComponent(slug));
  }

  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function safeCtaUrl(raw, fallback) {
    var u = String(raw || fallback || '#themes').trim();
    if (/^(https?:\/\/|\/|#)/i.test(u) && !/^\/\//.test(u)) return u;
    return fallback || '#themes';
  }

  function applySectionHeader(row, titleId, subId, ctaId) {
    if (!row) return;
    var t = document.getElementById(titleId);
    var s = document.getElementById(subId);
    var c = document.getElementById(ctaId);
    if (t && row.title) t.textContent = row.title;
    if (s && row.subtitle) s.textContent = row.subtitle;
    if (c && row.cta_label) c.textContent = row.cta_label;
    if (c && row.cta_url) c.href = safeCtaUrl(row.cta_url, '#themes');
  }

  function renderHeroSlides(slides) {
    if (!slides || !slides.length) return;
    var viewport = document.querySelector('#heroCarousel .hc-viewport');
    if (!viewport) return;

    var dots = viewport.querySelector('.hc-dots');
    var prev = document.getElementById('hcPrevBtn');

    var slidesHtml = slides.map(function (s, idx) {
      var meta = s.metadata || {};
      var gal = Array.isArray(s.gallery) ? s.gallery : [];
      var cardAt = function (i) { return gal[i] || gal[0] || { url: '', alt: s.title || '' }; };
      var decor = Array.isArray(meta.decor) ? meta.decor : ['⭐', '✨', '🎉'];
      var c0 = cardAt(0), c1 = cardAt(1), c2 = cardAt(2);
      var headingTag = idx === 0 ? 'h1' : 'h2';
      return '<article class="hc-slide ' + esc(meta.themeClass || 'hc-slide-honey') + (idx === 0 ? ' is-active' : '') + '" data-hc-slide="' + idx + '" aria-hidden="' + (idx === 0 ? 'false' : 'true') + '">' +
        '<div class="hc-bg-glow" aria-hidden="true"></div>' +
        '<div class="hc-decor" aria-hidden="true">' +
          '<span class="hc-float hc-f1">' + esc(decor[0] || '⭐') + '</span>' +
          '<span class="hc-float hc-f2">' + esc(decor[1] || '✨') + '</span>' +
          '<span class="hc-float hc-f3">' + esc(decor[2] || '🎉') + '</span>' +
        '</div>' +
        '<div class="sf-container hc-grid">' +
          '<div class="hc-copy">' +
            (s.eyebrow ? '<span class="hc-eyebrow">' + esc(s.eyebrow) + '</span>' : '') +
            '<' + headingTag + ' class="hc-title">' + esc(s.title || '') + '</' + headingTag + '>' +
            (s.subtitle ? '<p class="hc-desc">' + esc(s.subtitle) + '</p>' : '') +
            '<div class="hc-actions">' +
              (s.cta_label ? '<a href="' + esc(safeCtaUrl(s.cta_url, '#themes')) + '" class="hc-btn-primary">' + esc(s.cta_label) + '</a>' : '') +
              (s.secondary_cta_label ? '<a href="' + esc(safeCtaUrl(s.secondary_cta_url, '#themes')) + '" class="hc-btn-ghost">' + esc(s.secondary_cta_label) + '</a>' : '') +
            '</div>' +
          '</div>' +
          '<div class="hc-stage">' +
            '<div class="hc-card hc-card-left"><img src="' + esc(assetUrl(c0.url)) + '" alt="' + esc(c0.alt || s.title) + '" loading="' + (idx === 0 ? 'eager' : 'lazy') + '" /></div>' +
            '<div class="hc-card hc-card-center"><img src="' + esc(assetUrl(c1.url)) + '" alt="' + esc(c1.alt || s.title) + '" loading="' + (idx === 0 ? 'eager' : 'lazy') + '" /></div>' +
            '<div class="hc-card hc-card-right"><img src="' + esc(assetUrl(c2.url)) + '" alt="' + esc(c2.alt || s.title) + '" loading="' + (idx === 0 ? 'eager' : 'lazy') + '" /></div>' +
            (s.badge_text ? '<div class="hc-badge">' + esc(s.badge_text) + '</div>' : '') +
          '</div>' +
        '</div>' +
      '</article>';
    }).join('');

    viewport.querySelectorAll('.hc-slide').forEach(function (el) { el.remove(); });
    if (prev) prev.insertAdjacentHTML('beforebegin', slidesHtml);
    else viewport.insertAdjacentHTML('afterbegin', slidesHtml);

    if (dots) {
      dots.innerHTML = slides.map(function (s, idx) {
        var meta = s.metadata || {};
        return '<button type="button" class="hc-tab' + (idx === 0 ? ' is-active' : '') + '" role="tab" aria-selected="' + (idx === 0 ? 'true' : 'false') + '" data-hc-go="' + idx + '">' +
          '<span class="hc-tab-label">' + esc(meta.tabLabel || s.title || ('Slide ' + (idx + 1))) + '</span>' +
          '<span class="hc-tab-bar"><i></i></span>' +
        '</button>';
      }).join('');
    }
    if (typeof global.HBLInitHeroCarousel === 'function') global.HBLInitHeroCarousel();
  }

  /* Unified card design & dimensions for Theme Based Books (matching Divine Stories) */
  function themeCardHtml(p) {
    var minPrice = C.themeMinPrice(p);
    var thumb = p.default_thumbnail_url || p.default_image_url;
    var attrs = p.attributes || {};
    var sub = attrs.pages_info || (attrs.material_type === 'reusable' ? 'Reusable Wipe & Learn' : 'Personalised · Ages 2–12');

    return '<article class="sf-ccard">' +
      '<a href="' + productHref(p.slug) + '" class="sf-ccard-img" data-product-slug="' + esc(p.slug) + '">' +
        (thumb
          ? '<img src="' + esc(assetUrl(thumb)) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + esc(assetUrl('')) + '\'" />'
          : '<div class="sf-ccard-emoji">' + esc(p.fallback_emoji || '📚') + '</div>') +
      '</a>' +
      '<div class="sf-ccard-body">' +
        '<a href="' + productHref(p.slug) + '" class="sf-ccard-title">' + esc(p.name) + '</a>' +
        '<div class="sf-ccard-sub">' + esc(sub) + '</div>' +
        '<div class="sf-ccard-foot">' +
          '<strong class="sf-ccard-price">From ' + fmtINR(minPrice) + '</strong>' +
          '<a href="' + productHref(p.slug) + '" class="sf-btn sf-btn-outline sf-btn-xs">Customize</a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function productCardHtml(p) {
    var attrs = p.attributes || {};
    var thumb = p.default_thumbnail_url || p.default_image_url;
    var activeVars = (p.product_variations || []).filter(function (v) { return v.is_active !== false; });
    var hasVars = activeVars.length > 0;
    var effPrice = hasVars ? C.themeMinPrice(p) : C.effectivePrice(p.base_price, p.discount_price);
    var hasDisc = !hasVars && effPrice < Number(p.base_price || 0);
    var moq = Math.max(1, Number(p.min_order_qty || 1));
    var isDivine = p.category_slug === 'divine_stories';
    var isContain = isDivine || p.category_slug === 'return_gifts' || p.category_slug === 'charts';
    var sub = p.category_slug === 'return_gifts'
      ? ('Per set · MOQ ' + moq)
      : (isDivine ? ('Std & Customized · ' + (attrs.age_group || 'Ages 2–10')) : (attrs.age_group || attrs.learning_value || p.badge || 'HoneyBee Learning'));

    var actionHtml;
    if (isDivine && hasVars) {
      actionHtml = '<a href="' + productHref(p.slug) + '" class="sf-btn sf-btn-outline sf-btn-xs">Options</a>';
    } else {
      var addLabel = p.category_slug === 'return_gifts' ? ('Add ' + moq) : 'Add to Cart';
      var payload = esc(JSON.stringify({
        item_kind: p.category_slug,
        sub_type: attrs.sub_type || '',
        product_id: p.id,
        product_slug: p.slug,
        title: p.name,
        unit_price: effPrice,
        quantity: moq,
        min_qty: moq,
        image_url: thumb || '',
        emoji: p.fallback_emoji || '🎁',
        selected_image_url: p.default_image_url || thumb || ''
      }));
      actionHtml = '<button type="button" class="sf-btn sf-btn-primary sf-btn-xs" data-quick-add="' + payload + '">' + addLabel + '</button>';
    }

    return '<article class="sf-ccard' + (isDivine ? ' sf-ccard-divine' : '') + '">' +
      '<a href="' + productHref(p.slug) + '" class="sf-ccard-img' + (isContain ? ' is-contain' : '') + '">' +
        (thumb
          ? '<img src="' + esc(assetUrl(thumb)) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + esc(assetUrl('')) + '\'" />'
          : '<div class="sf-ccard-emoji">' + esc(p.fallback_emoji || '🎁') + '</div>') +
      '</a>' +
      '<div class="sf-ccard-body">' +
        '<a href="' + productHref(p.slug) + '" class="sf-ccard-title">' + esc(p.name) + '</a>' +
        '<div class="sf-ccard-sub">' + esc(sub) + '</div>' +
        '<div class="sf-ccard-foot">' +
          '<strong class="sf-ccard-price">' + (hasVars ? 'From ' : '') + fmtINR(effPrice) + (hasDisc ? ' <s style="font-size:0.72rem;color:var(--sf-muted);font-weight:700;">' + fmtINR(p.base_price) + '</s>' : '') + '</strong>' +
          actionHtml +
        '</div>' +
      '</div>' +
    '</article>';
  }

  /* Static manual horizontal scroller: > 8 items = 2 rows, <= 8 items = 1 row */
  function renderManualRows(container, items, cardFn) {
    if (!container) return;
    if (!items || !items.length) {
      container.innerHTML = '<div class="sf-container"><p class="sf-cload">No products yet.</p></div>';
      return;
    }

    var useTwoRows = items.length > 8;
    var rowHtml = function (rowItems) {
      return '<div class="sf-scroll-row">' + rowItems.map(cardFn).join('') + '</div>';
    };

    var contentHtml = '';
    if (useTwoRows) {
      var row1 = [];
      var row2 = [];
      items.forEach(function (it, idx) {
        if (idx % 2 === 0) row1.push(it);
        else row2.push(it);
      });
      contentHtml = rowHtml(row1) + rowHtml(row2);
    } else {
      contentHtml = rowHtml(items);
    }

    container.innerHTML =
      '<div class="sf-container sf-shelf-wrap">' +
        '<button type="button" class="sf-shelf-arrow sf-shelf-prev" aria-label="Scroll left" data-scroll-dir="-1">&#8249;</button>' +
        '<div class="sf-shelf-rows">' + contentHtml + '</div>' +
        '<button type="button" class="sf-shelf-arrow sf-shelf-next" aria-label="Scroll right" data-scroll-dir="1">&#8250;</button>' +
      '</div>';

    var rowsWrap = container.querySelector('.sf-shelf-rows');
    var prevBtn = container.querySelector('.sf-shelf-prev');
    var nextBtn = container.querySelector('.sf-shelf-next');

    function updateArrows() {
      var firstRow = rowsWrap ? rowsWrap.querySelector('.sf-scroll-row') : null;
      if (!firstRow) return;
      var canScroll = firstRow.scrollWidth > firstRow.clientWidth + 6;
      if (prevBtn) prevBtn.classList.toggle('is-hidden', !canScroll);
      if (nextBtn) nextBtn.classList.toggle('is-hidden', !canScroll);
    }

    container.querySelectorAll('[data-scroll-dir]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var dir = Number(btn.getAttribute('data-scroll-dir')) || 1;
        var rows = container.querySelectorAll('.sf-scroll-row');
        rows.forEach(function (r) {
          r.scrollBy({ left: dir * Math.max(260, Math.round(r.clientWidth * 0.75)), behavior: 'smooth' });
        });
      });
    });

    setTimeout(updateArrows, 60);
    global.addEventListener('resize', updateArrows);
  }

  function bindQuickAddDelegation() {
    var main = document.querySelector('.sf-compact-home');
    if (!main || main.dataset.qaBound) return;
    main.dataset.qaBound = '1';
    main.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-quick-add]') : null;
      if (!btn) return;
      try {
        var item = JSON.parse(btn.getAttribute('data-quick-add'));
        if (global.HBLCart) global.HBLCart.addItem(item);
      } catch (_) {}
    });
  }

  async function init() {
    bindQuickAddDelegation();
    if (!C || !global.HBLAuth || !global.HBLAuth.getClient()) return;

    // 1. Load dynamic site content (promo banner, hero slides, section headers)
    try {
      var scRes = await C.fetchSiteContent();
      if (!scRes.error && Array.isArray(scRes.data) && scRes.data.length) {
        var promo = scRes.data.find(function (x) { return x.content_key === 'promo_banner' && x.is_active; });
        var promoEl = document.getElementById('sfPromoBanner');
        if (promo && promoEl && promo.subtitle) {
          var rawCtaUrl = String(promo.cta_url || '/products.html').trim();
          var safeCtaUrl = (/^(https?:\/\/|\/)/i.test(rawCtaUrl) && !/^\/\//.test(rawCtaUrl)) ? rawCtaUrl : '/products.html';
          promoEl.innerHTML = esc(promo.subtitle) + (promo.cta_label ? ' <a href="' + esc(safeCtaUrl) + '" style="color:#fde68a;text-decoration:underline;margin-left:8px;">' + esc(promo.cta_label) + '</a>' : '');
          promoEl.style.display = 'block';
        }
        var slides = scRes.data.filter(function (x) { return x.content_type === 'hero_slide' && x.is_active; });
        if (slides.length) renderHeroSlides(slides);

        var secMap = {
          home_section_theme_books: ['sfSecThemesTitle', 'sfSecThemesSub', 'sfSecThemesCta'],
          home_section_divine_stories: ['sfSecDivineTitle', 'sfSecDivineSub', 'sfSecDivineCta'],
          home_section_ocean_kits: ['sfSecOceanTitle', 'sfSecOceanSub', 'sfSecOceanCta'],
          home_section_return_gifts: ['sfSecGiftsTitle', 'sfSecGiftsSub', 'sfSecGiftsCta'],
          home_section_charts: ['sfSecChartsTitle', 'sfSecChartsSub', 'sfSecChartsCta']
        };
        Object.keys(secMap).forEach(function (k) {
          var row = scRes.data.find(function (x) { return x.content_key === k; });
          if (row) applySectionHeader(row, secMap[k][0], secMap[k][1], secMap[k][2]);
        });
      }
    } catch (_) {}

    // 2. Load unified products from Supabase into manual scrollable rows
    var tGrid = document.getElementById('sfHomeThemesGrid');
    var dGrid = document.getElementById('sfDivineGrid');
    var oGrid = document.getElementById('sfOceanGrid');
    var gGrid = document.getElementById('sfGiftsGrid');
    var chGrid = document.getElementById('sfChartsGrid');

    var pRes = await C.fetchProducts();
    if (!pRes.error && Array.isArray(pRes.data) && pRes.data.length) {
      var byCat = function (cat) {
        var all = pRes.data.filter(function (p) { return p.category_slug === cat; });
        var feat = all.filter(function (p) { return p.is_featured; });
        return feat.concat(all.filter(function (p) { return !p.is_featured; }));
      };
      renderManualRows(tGrid, byCat('theme_books'), themeCardHtml);
      renderManualRows(dGrid, byCat('divine_stories'), productCardHtml);
      renderManualRows(oGrid, byCat('ocean_kits'), productCardHtml);
      renderManualRows(gGrid, byCat('return_gifts'), productCardHtml);
      if (chGrid) {
        var chItems = byCat('charts');
        if (chItems.length) renderManualRows(chGrid, chItems, productCardHtml);
        else { var chSec = document.getElementById('charts'); if (chSec) chSec.style.display = 'none'; }
      }
    } else {
      // QA-Audit V2 BUG-034/BUG-048: Replace stuck "Loading..." text on all 5 shelves with friendly retry button
      var errHtml = '<div class="sf-container"><p class="sf-cload">Unable to load live products right now. <button type="button" class="sf-btn sf-btn-outline sf-btn-xs" style="margin-left:8px;" onclick="location.reload()">Retry</button></p></div>';
      [tGrid, dGrid, oGrid, gGrid, chGrid].forEach(function (el) {
        if (el) el.innerHTML = errHtml;
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
