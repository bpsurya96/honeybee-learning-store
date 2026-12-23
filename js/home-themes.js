/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Fully Dynamic Homepage Loader
   Loads promo banner, hero carousel slides, section headers, and
   all 4 product sections dynamically from Supabase (zero hardcoded
   product info or image paths required).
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

  function applySectionHeader(row, titleId, subId, ctaId) {
    if (!row) return;
    var t = document.getElementById(titleId);
    var s = document.getElementById(subId);
    var c = document.getElementById(ctaId);
    if (t && row.title) t.textContent = row.title;
    if (s && row.subtitle) s.textContent = row.subtitle;
    if (c && row.cta_label) c.textContent = row.cta_label;
    if (c && row.cta_url) c.href = row.cta_url;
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
              (s.cta_label ? '<a href="' + esc(s.cta_url || '#themes') + '" class="hc-btn-primary">' + esc(s.cta_label) + '</a>' : '') +
              (s.secondary_cta_label ? '<a href="' + esc(s.secondary_cta_url || '#themes') + '" class="hc-btn-ghost">' + esc(s.secondary_cta_label) + '</a>' : '') +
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

    // Replace existing slide articles while keeping arrows/dots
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

  function themeTileHtml(p) {
    var minPrice = C.themeMinPrice(p);
    var thumb = p.default_thumbnail_url || p.default_image_url;
    var shortTitle = String(p.name || '').replace(/\s*\(Reusable\)\s*/i, '').replace(/\s*Theme\s*$/i, '');

    return '<a class="sf-tile" href="' + productHref(p.slug) + '" data-product-slug="' + esc(p.slug) + '">' +
      '<div class="sf-tile-img">' +
        (thumb
          ? '<img src="' + esc(assetUrl(thumb)) + '" alt="' + esc(p.name) + '" loading="eager" onerror="this.src=\'' + esc(assetUrl('')) + '\'" />'
          : '<div class="sf-ccard-emoji">' + esc(p.fallback_emoji || '📚') + '</div>') +
      '</div>' +
      '<div class="sf-tile-body">' +
        '<div class="sf-tile-name">' + esc(shortTitle) + '</div>' +
        '<div class="sf-tile-meta">From ' + fmtINR(minPrice) + '</div>' +
      '</div>' +
    '</a>';
  }

  function productCardHtml(p) {
    var attrs = p.attributes || {};
    var thumb = p.default_thumbnail_url || p.default_image_url;
    var effPrice = C.effectivePrice(p.base_price, p.discount_price);
    var hasDisc = effPrice < Number(p.base_price || 0);
    var moq = Math.max(1, Number(p.min_order_qty || 1));
    var sub = p.category_slug === 'return_gifts'
      ? ('Per set · MOQ ' + moq)
      : (attrs.age_group || attrs.learning_value || p.badge || 'HoneyBee Learning');

    var addLabel = p.category_slug === 'return_gifts' ? ('Add ' + moq + ' Sets') : 'Add to Cart';
    var payload = esc(JSON.stringify({
      item_kind: p.category_slug,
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

    return '<article class="sf-ccard">' +
      '<a href="' + productHref(p.slug) + '" class="sf-ccard-img">' +
        (thumb
          ? '<img src="' + esc(assetUrl(thumb)) + '" alt="' + esc(p.name) + '" loading="lazy" onerror="this.src=\'' + esc(assetUrl('')) + '\'" />'
          : '<div class="sf-ccard-emoji">' + esc(p.fallback_emoji || '🎁') + '</div>') +
      '</a>' +
      '<div class="sf-ccard-body">' +
        '<a href="' + productHref(p.slug) + '" class="sf-ccard-title">' + esc(p.name) + '</a>' +
        '<div class="sf-ccard-sub">' + esc(sub) + '</div>' +
        '<div class="sf-ccard-foot">' +
          '<strong class="sf-ccard-price">' + fmtINR(effPrice) + (hasDisc ? ' <s style="font-size:0.72rem;color:var(--sf-muted);font-weight:700;">' + fmtINR(p.base_price) + '</s>' : '') + '</strong>' +
          '<button type="button" class="sf-btn sf-btn-primary sf-btn-xs" data-quick-add="' + payload + '">' + addLabel + '</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function bindQuickAdd() {
    document.querySelectorAll('[data-quick-add]').forEach(function (btn) {
      if (btn.dataset.bound) return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', function () {
        try {
          var item = JSON.parse(btn.getAttribute('data-quick-add'));
          if (global.HBLCart) global.HBLCart.addItem(item);
        } catch (_) {}
      });
    });
  }

  async function init() {
    if (!C || !global.HBLAuth || !global.HBLAuth.getClient()) return;

    var limits = { theme_books: 6, divine_stories: 4, ocean_kits: 4, return_gifts: 4 };

    // 1. Load dynamic site content (promo banner, hero slides, section headers)
    try {
      var scRes = await C.fetchSiteContent();
      if (!scRes.error && Array.isArray(scRes.data) && scRes.data.length) {
        var promo = scRes.data.find(function (x) { return x.content_key === 'promo_banner' && x.is_active; });
        var promoEl = document.getElementById('sfPromoBanner');
        if (promo && promoEl && promo.subtitle) {
          promoEl.innerHTML = esc(promo.subtitle) + (promo.cta_label ? ' <a href="' + esc(promo.cta_url || '/products.html') + '" style="color:#fde68a;text-decoration:underline;margin-left:8px;">' + esc(promo.cta_label) + '</a>' : '');
          promoEl.style.display = 'block';
        }
        var slides = scRes.data.filter(function (x) { return x.content_type === 'hero_slide' && x.is_active; });
        if (slides.length) renderHeroSlides(slides);

        var secMap = {
          home_section_theme_books: ['theme_books', 'sfSecThemesTitle', 'sfSecThemesSub', 'sfSecThemesCta'],
          home_section_divine_stories: ['divine_stories', 'sfSecDivineTitle', 'sfSecDivineSub', 'sfSecDivineCta'],
          home_section_ocean_kits: ['ocean_kits', 'sfSecOceanTitle', 'sfSecOceanSub', 'sfSecOceanCta'],
          home_section_return_gifts: ['return_gifts', 'sfSecGiftsTitle', 'sfSecGiftsSub', 'sfSecGiftsCta']
        };
        Object.keys(secMap).forEach(function (k) {
          var row = scRes.data.find(function (x) { return x.content_key === k; });
          if (row) {
            var info = secMap[k];
            applySectionHeader(row, info[1], info[2], info[3]);
            if (row.metadata && row.metadata.limit) limits[info[0]] = Number(row.metadata.limit) || limits[info[0]];
          }
        });
      }
    } catch (_) {}

    // 2. Load unified products from Supabase
    var tGrid = document.getElementById('sfHomeThemesGrid');
    var dGrid = document.getElementById('sfDivineGrid');
    var oGrid = document.getElementById('sfOceanGrid');
    var gGrid = document.getElementById('sfGiftsGrid');

    var pRes = await C.fetchProducts();
    if (!pRes.error && Array.isArray(pRes.data) && pRes.data.length) {
      var pick = function (cat) {
        var all = pRes.data.filter(function (p) { return p.category_slug === cat; });
        var feat = all.filter(function (p) { return p.is_featured; });
        var list = feat.length >= limits[cat] ? feat : feat.concat(all.filter(function (p) { return !p.is_featured; }));
        return list.slice(0, limits[cat]);
      };
      if (tGrid) tGrid.innerHTML = pick('theme_books').map(themeTileHtml).join('') || '<p class="sf-cload">No themes yet.</p>';
      if (dGrid) dGrid.innerHTML = pick('divine_stories').map(productCardHtml).join('') || '<p class="sf-cload">No stories yet.</p>';
      if (oGrid) oGrid.innerHTML = pick('ocean_kits').map(productCardHtml).join('') || '<p class="sf-cload">No kits yet.</p>';
      if (gGrid) gGrid.innerHTML = pick('return_gifts').map(productCardHtml).join('') || '<p class="sf-cload">No gift packs yet.</p>';
      bindQuickAdd();
    } else {
      // Graceful fallback if new migration hasn't been executed on live DB yet
      if (tGrid) tGrid.innerHTML = '<p class="sf-cload">Catalog setup pending. Apply the Supabase migration to view live products.</p>';
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
