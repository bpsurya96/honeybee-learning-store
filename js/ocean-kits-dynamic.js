/* HoneyBee Learning — Dynamic Ocean Kits Loader (Modern Responsive UI) */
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

  function bindAddButtons(root) {
    root.querySelectorAll('[data-okm-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        try {
          var item = JSON.parse(btn.getAttribute('data-okm-add'));
          if (global.HBLCart) global.HBLCart.addItem(item);
        } catch (_) {}
      });
    });
  }

  async function init() {
    var grid = document.getElementById('okmGrid');
    if (!grid) return;

    try {
      var [pRes, cRes] = await Promise.all([
        C.fetchProducts({ categorySlug: 'ocean_kits' }),
        C.fetchCategories()
      ]);
      if (pRes.error || !Array.isArray(pRes.data) || !pRes.data.length) return;

      var cat = (cRes.data || []).find(function (c) { return c.slug === 'ocean_kits'; });
      if (cat && cat.banner_url) {
        var heroImg = document.querySelector('.okm-hero-img');
        if (heroImg) heroImg.src = C.resolveAssetUrl(cat.banner_url);
      }

      var kits = pRes.data;
      grid.innerHTML = kits.map(function (k) {
        var attrs = k.attributes || {};
        var eff = C.effectivePrice(k.base_price, k.discount_price);
        var worth = attrs.worth_price ? Number(attrs.worth_price) : (eff < Number(k.base_price) ? Number(k.base_price) : null);
        var off = worth && worth > eff ? Math.round(((worth - eff) / worth) * 100) : 0;
        var items = (k.product_included_items || []).slice().sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
        var skills = Array.isArray(attrs.skills) ? attrs.skills : [];
        var freebies = Array.isArray(attrs.freebies) ? attrs.freebies : [];
        var thumb = k.default_image_url || k.default_thumbnail_url;
        var href = C.productHref(k.slug);
        var isPop = /popular/i.test(String(k.badge || ''));
        var payload = esc(JSON.stringify({
          item_kind: 'ocean_kits',
          product_id: k.id,
          product_slug: k.slug,
          title: k.name,
          unit_price: eff,
          quantity: 1,
          min_qty: 1,
          image_url: thumb || '',
          emoji: k.fallback_emoji || '🌊',
          selected_image_url: k.default_image_url || thumb || ''
        }));

        return '<article class="okm-card' + (isPop ? ' is-featured' : '') + '" id="' + esc(k.slug) + '">' +
          '<div class="okm-card-media">' +
            '<img src="' + esc(C.resolveAssetUrl(thumb)) + '" alt="' + esc(k.name) + '" loading="lazy" />' +
            (k.badge ? '<span class="okm-badge' + (isPop ? ' is-gold' : '') + '">' + esc(k.badge) + '</span>' : '') +
            (off > 0 ? '<span class="okm-off">' + off + '% OFF</span>' : '') +
          '</div>' +
          '<div class="okm-card-body">' +
            (attrs.age_group ? '<div class="okm-age">' + esc(attrs.age_group) + '</div>' : '') +
            '<h3 class="okm-card-title">' + esc(k.name) + '</h3>' +
            '<div class="okm-price-row">' +
              '<strong>' + fmtINR(eff) + '</strong>' +
              (worth && worth > eff ? '<span class="okm-worth">Worth ' + fmtINR(worth) + '+</span>' : '') +
            '</div>' +
            '<p class="okm-desc">' + esc(k.description || k.short_description || '') + '</p>' +
            (items.length
              ? '<div class="okm-box"><div class="okm-box-title">📦 What\'s Included</div><ul>' +
                items.map(function (it) { return '<li><span>✔</span> ' + esc(it.name) + (it.quantity > 1 ? ' × ' + it.quantity : '') + '</li>'; }).join('') +
                '</ul></div>'
              : '') +
            (skills.length
              ? '<div class="okm-skills">' + skills.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('') + '</div>'
              : '') +
            (freebies.length
              ? '<div class="okm-freebies">' + freebies.map(function (f) { return '<span>🎁 ' + esc(f) + '</span>'; }).join('') + '</div>'
              : '') +
            '<div class="okm-actions">' +
              '<a href="' + esc(href) + '" class="sf-btn sf-btn-outline sf-btn-sm">View Details</a>' +
              '<button type="button" class="sf-btn sf-btn-primary sf-btn-sm" data-okm-add="' + payload + '">Add to Cart</button>' +
            '</div>' +
          '</div>' +
        '</article>';
      }).join('');

      bindAddButtons(grid);

      var tbody = document.getElementById('okmCompareBody');
      if (tbody) {
        tbody.innerHTML = kits.map(function (k) {
          var attrs = k.attributes || {};
          var eff = C.effectivePrice(k.base_price, k.discount_price);
          var items = k.product_included_items || [];
          var freebies = Array.isArray(attrs.freebies) ? attrs.freebies.join(', ') : '—';
          var isPop = /popular/i.test(String(k.badge || ''));
          return '<tr' + (isPop ? ' class="is-featured"' : '') + '>' +
            '<td><strong>' + esc((k.fallback_emoji || '🌊') + ' ' + k.name) + '</strong></td>' +
            '<td>' + esc(attrs.age_group || '—') + '</td>' +
            '<td>' + items.length + ' Book(s)</td>' +
            '<td>' + esc(freebies) + '</td>' +
            '<td><strong class="okm-t-price">' + fmtINR(eff) + '</strong></td>' +
            '<td><a href="' + esc(C.productHref(k.slug)) + '" class="sf-btn sf-btn-primary sf-btn-xs">View →</a></td>' +
          '</tr>';
        }).join('');
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
