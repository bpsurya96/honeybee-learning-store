/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Compact 4-Section Homepage Loader
   1. Theme Based Books (uses cohesive AI-generated covers!)
   2. Divine Stories (4 cards + View All)
   3. Ocean Learning Kits (4 cards + Explore Kits)
   4. Return Gifts (4 cards + View All)
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var AI_THEME_COVERS = {
    dino: 'images/themes-ai/dino.jpg',
    krishna: 'images/themes-ai/krishna.jpg',
    ocean: 'images/themes-ai/ocean.jpg',
    unicorn: 'images/themes-ai/unicorn.jpg',
    thomas: 'images/themes-ai/thomas.jpg'
    // space will be added once its image finishes generating
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  function assetUrl(path) {
    if (!path) return basePath() + '/images/logo/logo.png';
    if (/^https?:\/\//i.test(path)) return path;
    return basePath() + '/' + String(path).replace(/^\/+/, '');
  }

  function productHref(slug) {
    return basePath() + '/products/' + encodeURIComponent(slug);
  }

  function themeMinPrice(variants, themeId) {
    var vars = variants.filter(function (v) { return v.theme_id === themeId && v.is_active !== false; });
    if (!vars.length) return null;
    return Math.min.apply(null, vars.map(function (v) { return Number(v.price_inr); }));
  }

  function themeTileHtml(t, variants) {
    var minPrice = themeMinPrice(variants, t.id);
    var aiCover = AI_THEME_COVERS[t.slug];
    var imgPath = aiCover ? aiCover : t.image_url;
    var fallback = assetUrl(t.image_url || 'images/logo/logo.png');
    var shortTitle = String(t.name || '').replace(/\s*\(Reusable\)\s*/i, '').replace(/\s*Theme\s*$/i, '');

    return '<a class="sf-tile" href="' + productHref(t.slug) + '" data-theme-slug="' + esc(t.slug) + '">' +
      '<div class="sf-tile-img">' +
        '<img src="' + esc(assetUrl(imgPath)) + '" alt="' + esc(t.name) + '" loading="eager" onerror="this.src=\'' + esc(fallback) + '\'" />' +
      '</div>' +
      '<div class="sf-tile-body">' +
        '<div class="sf-tile-name">' + esc(shortTitle) + '</div>' +
        '<div class="sf-tile-meta">' + (minPrice !== null ? 'From ₹' + Number(minPrice).toLocaleString('en-IN') : 'Customize →') + '</div>' +
      '</div>' +
    '</a>';
  }

  function legacyCardHtml(item) {
    var img = item.image_url
      ? '<img src="' + esc(assetUrl(item.image_url)) + '" alt="' + esc(item.title) + '" loading="lazy" onerror="this.src=\'' + assetUrl('images/logo/logo.png') + '\'" />'
      : '<div class="sf-ccard-emoji">🎁</div>';
    var sub = item.item_kind === 'return_gift'
      ? 'Per set · MOQ 10'
      : (item.item_kind === 'ocean_kit' ? 'Screen-free combo' : 'Personalised tale');
    var addLabel = item.item_kind === 'return_gift' ? 'Add 10 Sets' : 'Add to Cart';
    var payload = esc(JSON.stringify({
      item_kind: item.item_kind,
      legacy_item_id: item.id,
      title: item.title,
      unit_price: Number(item.price_inr),
      quantity: item.item_kind === 'return_gift' ? 10 : 1,
      image_url: item.image_url || '',
      emoji: item.item_kind === 'return_gift' ? '🎁' : '📚'
    }));

    return '<article class="sf-ccard">' +
      '<a href="' + productHref(item.id) + '" class="sf-ccard-img">' + img + '</a>' +
      '<div class="sf-ccard-body">' +
        '<a href="' + productHref(item.id) + '" class="sf-ccard-title">' + esc(item.title) + '</a>' +
        '<div class="sf-ccard-sub">' + esc(sub) + '</div>' +
        '<div class="sf-ccard-foot">' +
          '<strong class="sf-ccard-price">₹' + Number(item.price_inr).toLocaleString('en-IN') + '</strong>' +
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

  async function loadThemes() {
    var grid = document.getElementById('sfHomeThemesGrid');
    if (!grid || !global.HBLAuth || !global.HBLAuth.getClient()) return;
    try {
      var client = global.HBLAuth.getClient();
      var [tRes, vRes] = await Promise.all([
        client.from('themes').select('id, slug, name, category, is_featured, sort_order, image_url').eq('is_active', true).order('sort_order', { ascending: true }),
        client.from('product_variants').select('theme_id, price_inr, is_active').eq('is_active', true)
      ]);
      if (tRes.error || !Array.isArray(tRes.data)) throw new Error('Load failed');
      var featured = tRes.data.filter(function (t) { return t.is_featured; });
      if (featured.length < 6) featured = tRes.data.slice(0, 6);
      var show = featured.slice(0, 6);
      grid.innerHTML = show.map(function (t) { return themeTileHtml(t, vRes.data || []); }).join('');
      grid.querySelectorAll('[data-theme-slug]').forEach(function (el) {
        el.addEventListener('click', function () {
          if (global.HBLTracker) {
            global.HBLTracker.track('theme_view', {
              productId: el.getAttribute('data-theme-slug'),
              metadata: { theme_slug: el.getAttribute('data-theme-slug') },
              keepalive: true
            });
          }
        });
      });
    } catch (_) {
      grid.innerHTML = '<p class="sf-cload" style="color:var(--sf-danger);">Unable to load themes right now.</p>';
    }
  }

  async function loadCollections() {
    var dEl = document.getElementById('sfDivineGrid');
    var oEl = document.getElementById('sfOceanGrid');
    var gEl = document.getElementById('sfGiftsGrid');
    if (!dEl && !oEl && !gEl) return;
    if (!global.HBLAuth || !global.HBLAuth.getClient()) return;

    try {
      var res = await global.HBLAuth.getClient()
        .from('legacy_catalog_items')
        .select('*')
        .eq('is_active', true)
        .order('price_inr', { ascending: true });
      if (res.error || !Array.isArray(res.data)) return;

      var divine = res.data.filter(function (i) { return i.item_kind === 'divine_story'; }).slice(0, 4);
      var ocean = res.data.filter(function (i) { return i.item_kind === 'ocean_kit'; }).slice(0, 4);
      var gifts = res.data.filter(function (i) { return i.item_kind === 'return_gift'; }).slice(0, 4);

      if (dEl) dEl.innerHTML = divine.map(legacyCardHtml).join('');
      if (oEl) oEl.innerHTML = ocean.map(legacyCardHtml).join('');
      if (gEl) gEl.innerHTML = gifts.map(legacyCardHtml).join('');
      bindQuickAdd();
    } catch (_) {}
  }

  function init() {
    loadThemes();
    loadCollections();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
