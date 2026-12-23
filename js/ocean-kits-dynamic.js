/* HoneyBee Learning — Dynamic Ocean Kits Loader */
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

  async function init() {
    var grid = document.querySelector('.ok-products-grid');
    if (!grid) return;

    try {
      var [pRes, cRes] = await Promise.all([
        C.fetchProducts({ categorySlug: 'ocean_kits' }),
        C.fetchCategories()
      ]);
      if (pRes.error || !Array.isArray(pRes.data) || !pRes.data.length) return;

      // Update category banner image if admin uploaded one
      var cat = (cRes.data || []).find(function (c) { return c.slug === 'ocean_kits'; });
      if (cat && cat.banner_url) {
        var heroImg = document.querySelector('.ok-hero-img');
        if (heroImg) heroImg.src = C.resolveAssetUrl(cat.banner_url);
      }

      var kits = pRes.data;
      grid.innerHTML = kits.map(function (k) {
        var attrs = k.attributes || {};
        var eff = C.effectivePrice(k.base_price, k.discount_price);
        var worth = attrs.worth_price ? Number(attrs.worth_price) : (eff < Number(k.base_price) ? Number(k.base_price) : null);
        var items = (k.product_included_items || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
        var skills = Array.isArray(attrs.skills) ? attrs.skills : [];
        var freebies = Array.isArray(attrs.freebies) ? attrs.freebies : [];
        var thumb = k.default_image_url || k.default_thumbnail_url;
        var href = C.productHref(k.slug);

        return '<div class="ok-card ok-visible' + (k.is_featured ? ' ok-card-featured' : '') + '" id="' + esc(k.slug) + '">' +
          (k.badge ? '<div class="ok-card-banner">' + esc(k.badge) + '</div>' : '') +
          '<div class="ok-card-img-wrap">' +
            '<img src="' + esc(C.resolveAssetUrl(thumb)) + '" alt="' + esc(k.name) + '" class="ok-card-img" loading="lazy" />' +
          '</div>' +
          '<div class="ok-card-body">' +
            (attrs.age_group ? '<div class="ok-card-age">' + esc(attrs.age_group) + '</div>' : '') +
            '<h3 class="ok-card-title">' + esc(k.name) + '</h3>' +
            '<div class="ok-card-price-row">' +
              '<span class="ok-price-tag">' + fmtINR(eff) + '</span>' +
              (worth && worth > eff ? '<span class="ok-price-original">Worth ' + fmtINR(worth) + '+</span>' : '') +
            '</div>' +
            '<p class="ok-card-desc">' + esc(k.description || k.short_description || '') + '</p>' +
            (items.length
              ? '<div class="ok-card-includes"><div class="ok-includes-title">📦 What\'s Included</div><ul class="ok-includes-list">' +
                items.map(function (it) { return '<li>✔ ' + esc(it.name) + (it.quantity > 1 ? ' × ' + it.quantity : '') + '</li>'; }).join('') +
                '</ul></div>'
              : '') +
            (skills.length
              ? '<div class="ok-card-skills"><div class="ok-skills-title">🧠 Skills Developed</div><div class="ok-skills-tags">' +
                skills.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('') + '</div></div>'
              : '') +
            (freebies.length
              ? '<div class="ok-card-freebies">' + freebies.map(function (f) { return '<span>🎁 ' + esc(f) + '</span>'; }).join('') + '</div>'
              : '') +
            '<a class="ok-order-btn" href="' + esc(href) + '">View Details &amp; Order</a>' +
          '</div>' +
        '</div>';
      }).join('');

      // Update comparison table dynamically
      var tbody = document.querySelector('.ok-compare-table tbody');
      if (tbody) {
        tbody.innerHTML = kits.map(function (k) {
          var attrs = k.attributes || {};
          var eff = C.effectivePrice(k.base_price, k.discount_price);
          var items = k.product_included_items || [];
          var freebies = Array.isArray(attrs.freebies) ? attrs.freebies.join(', ') : '—';
          return '<tr' + (k.is_featured ? ' class="ok-ctr-featured"' : '') + '>' +
            '<td><strong>' + esc((k.fallback_emoji || '🌊') + ' ' + k.name) + '</strong></td>' +
            '<td>' + esc(attrs.age_group || '—') + '</td>' +
            '<td class="col-books">' + items.length + ' Item(s)</td>' +
            '<td class="col-freebies">' + esc(freebies) + '</td>' +
            '<td><strong>' + fmtINR(eff) + '</strong></td>' +
            '<td><a href="' + esc(C.productHref(k.slug)) + '" class="ok-cta-sm">Order →</a></td>' +
          '</tr>';
        }).join('');
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
