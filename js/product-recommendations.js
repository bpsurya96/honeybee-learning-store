/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Related & Popular Product Recommendations
   Uses hybrid RPC `get_recommended_products` (90-day orders + views
   + same-category + featured), with graceful client-side fallback
   to HBLCatalog.fetchProducts() if the RPC is unavailable.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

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

  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  function injectStyles() {
    if (document.getElementById('hblRecStyle')) return;
    var st = document.createElement('style');
    st.id = 'hblRecStyle';
    st.textContent =
      '.hbl-rec-sec{padding:44px 0 56px;margin-top:28px;border-top:1.5px solid #efe7d6;}' +
      '.hbl-rec-head{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:20px;}' +
      '.hbl-rec-eyebrow{display:inline-block;font-size:0.72rem;font-weight:900;letter-spacing:0.06em;text-transform:uppercase;color:#9a5b08;background:#fff4d1;border:1px solid #f0d797;padding:3px 10px;border-radius:999px;margin-bottom:6px;}' +
      '.hbl-rec-title{margin:0;font-family:"Fredoka One",cursive;font-size:clamp(1.35rem,2.4vw,1.8rem);color:var(--sf-cocoa,#3b2511);line-height:1.15;}' +
      '.hbl-rec-sub{margin:4px 0 0;font-size:0.88rem;color:var(--sf-muted,#6b5d4d);font-weight:600;}' +
      '.hbl-rec-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:14px;}' +
      '.hbl-rec-card{display:flex;flex-direction:column;background:#fff;border:1.5px solid #efe7d6;border-radius:16px;overflow:hidden;text-decoration:none;color:inherit;transition:transform 0.16s ease,box-shadow 0.16s ease,border-color 0.16s ease;}' +
      '.hbl-rec-card:hover{transform:translateY(-3px);box-shadow:0 12px 26px rgba(59,37,17,0.1);border-color:#f4a227;}' +
      '.hbl-rec-media{position:relative;aspect-ratio:4/3;background:#faf6ee;overflow:hidden;display:flex;align-items:center;justify-content:center;}' +
      '.hbl-rec-media.is-contain img{object-fit:contain;padding:8px;}' +
      '.hbl-rec-media img{width:100%;height:100%;object-fit:cover;display:block;}' +
      '.hbl-rec-badge{position:absolute;top:8px;left:8px;font-size:0.64rem;font-weight:900;letter-spacing:0.03em;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,0.95);color:#7c4a03;border:1px solid #f0d797;box-shadow:0 2px 6px rgba(0,0,0,0.06);}' +
      '.hbl-rec-body{padding:11px 12px 13px;display:flex;flex-direction:column;gap:4px;flex:1;}' +
      '.hbl-rec-cat{font-size:0.66rem;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#0f766e;}' +
      '.hbl-rec-name{margin:0;font-size:0.88rem;font-weight:800;color:var(--sf-cocoa,#3b2511);line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}' +
      '.hbl-rec-price{margin-top:auto;padding-top:6px;font-size:0.9rem;font-weight:900;color:var(--sf-green,#1f6e43);}' +
      '@media(max-width:1100px){.hbl-rec-grid{grid-template-columns:repeat(3,minmax(0,1fr));}}' +
      '@media(max-width:600px){.hbl-rec-sec{padding:32px 0 42px;}.hbl-rec-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}}';
    document.head.appendChild(st);
  }

  function renderCards(mount, items) {
    if (!items || !items.length) {
      mount.style.display = 'none';
      return;
    }
    injectStyles();
    var fbLogo = basePath() + '/images/logo/logo.png';
    var cards = items.map(function (it) {
      var cat = it.category_slug || '';
      var isContain = cat === 'divine_stories' || cat === 'return_gifts' || cat === 'charts';
      var rawImg = it.default_thumbnail_url || it.default_image_url || '';
      var imgUrl = C && C.resolveAssetUrl ? C.resolveAssetUrl(rawImg) : (rawImg || fbLogo);
      var href = C && C.productHref ? C.productHref(it.slug) : (basePath() + '/products/detail.html?slug=' + encodeURIComponent(it.slug));
      var priceVal = it.min_price != null ? Number(it.min_price) : (C && C.effectivePrice ? C.effectivePrice(it.base_price, it.discount_price) : Number(it.base_price || 0));
      var priceLabel = (cat === 'theme_books' ? 'From ' : '') + fmtINR(priceVal) + (cat === 'return_gifts' ? ' / set' : '');
      var badge = it.badge_reason ? '<span class="hbl-rec-badge">' + esc(it.badge_reason) + '</span>' : '';
      return '<a class="hbl-rec-card" href="' + esc(href) + '">' +
        '<div class="hbl-rec-media' + (isContain ? ' is-contain' : '') + '">' +
          badge +
          '<img src="' + esc(imgUrl) + '" alt="' + esc(it.name) + '" loading="lazy" onerror="this.onerror=null;this.src=\'' + esc(fbLogo) + '\'" />' +
        '</div>' +
        '<div class="hbl-rec-body">' +
          '<span class="hbl-rec-cat">' + esc(CAT_LABELS[cat] || 'Product') + '</span>' +
          '<h3 class="hbl-rec-name">' + esc(it.name) + '</h3>' +
          '<div class="hbl-rec-price">' + esc(priceLabel) + '</div>' +
        '</div>' +
      '</a>';
    }).join('');

    mount.innerHTML =
      '<div class="hbl-rec-head">' +
        '<div>' +
          '<span class="hbl-rec-eyebrow">✨ Popular Picks</span>' +
          '<h2 class="hbl-rec-title">Parents Also Liked</h2>' +
          '<p class="hbl-rec-sub">Based on related books and what families browse most on HoneyBee.</p>' +
        '</div>' +
        '<a href="' + esc(basePath() + '/products.html') + '" class="sf-btn sf-btn-outline sf-btn-sm">Browse All →</a>' +
      '</div>' +
      '<div class="hbl-rec-grid">' + cards + '</div>';
    mount.style.display = 'block';
  }

  async function render(opts) {
    opts = opts || {};
    var mount = document.getElementById(opts.containerId || 'hblRecommendations');
    if (!mount) return;

    var excludeSlug = String(opts.slug || mount.getAttribute('data-rec-slug') || '').trim();
    var categorySlug = String(opts.categorySlug || mount.getAttribute('data-rec-category') || '').trim();
    var limit = Math.max(2, Math.min(12, Number(opts.limit || 6)));

    var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (client) {
      try {
        var r = await client.rpc('get_recommended_products', {
          p_exclude_slug: excludeSlug || null,
          p_category_slug: categorySlug || null,
          p_limit: limit
        });
        if (!r.error && Array.isArray(r.data) && r.data.length) {
          renderCards(mount, r.data);
          return;
        }
      } catch (_) {}
    }

    // Graceful fallback if RPC is unavailable / not yet applied
    if (C && C.fetchProducts) {
      try {
        var res = await C.fetchProducts({});
        var all = (!res.error && Array.isArray(res.data)) ? res.data : [];
        var filtered = all
          .filter(function (p) { return p && p.slug !== excludeSlug; })
          .map(function (p) {
            var sameCat = Boolean(categorySlug && p.category_slug === categorySlug);
            var score = (sameCat ? 40 : 0) + (p.is_featured ? 15 : 0);
            var minP = p.category_slug === 'theme_books' && C.themeMinPrice ? C.themeMinPrice(p) : C.effectivePrice(p.base_price, p.discount_price);
            return {
              slug: p.slug,
              name: p.name,
              category_slug: p.category_slug,
              min_price: minP,
              default_image_url: p.default_image_url,
              default_thumbnail_url: p.default_thumbnail_url,
              badge_reason: sameCat ? 'Similar' : (p.is_featured ? 'Popular' : 'Recommended'),
              _score: score,
              _sort: Number(p.sort_order || 999)
            };
          })
          .sort(function (a, b) { return b._score - a._score || a._sort - b._sort; })
          .slice(0, limit);
        renderCards(mount, filtered);
      } catch (_) {}
    }
  }

  global.HBLRecommendations = { render: render };

  function autoBoot() {
    var mount = document.getElementById('hblRecommendations');
    if (mount && mount.getAttribute('data-rec-auto') === 'true') {
      render({});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autoBoot);
  else autoBoot();
})(window);
