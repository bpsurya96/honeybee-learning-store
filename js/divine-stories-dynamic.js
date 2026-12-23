/* HoneyBee Learning — Dynamic Divine Stories Loader */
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
    var grid = document.getElementById('divineGrid');
    if (!grid) return;

    try {
      var res = await C.fetchProducts({ categorySlug: 'divine_stories' });
      if (res.error || !Array.isArray(res.data) || !res.data.length) return;

      var books = res.data;
      grid.innerHTML = books.map(function (b, i) {
        var attrs = b.attributes || {};
        var color = attrs.series_color || '#4A0E8F';
        var ge = attrs.deity_emoji || b.fallback_emoji || '🪔';
        var series = attrs.series_name || 'Divine';
        var eff = C.effectivePrice(b.base_price, b.discount_price);
        var href = C.productHref(b.slug);
        var img = b.default_thumbnail_url || b.default_image_url;

        return '<a class="divine-card-link" href="' + esc(href) + '" style="text-decoration:none;display:contents;">' +
          '<div class="divine-card" style="animation-delay:' + (i * 0.05) + 's">' +
            '<div class="divine-card-img-wrap">' +
              (img
                ? '<img src="' + esc(C.resolveAssetUrl(img)) + '" alt="' + esc(b.name) + '" loading="lazy" />'
                : '<div class="divine-card-img-placeholder">' + esc(ge) + '</div>') +
              '<div class="divine-god-badge" style="background:' + esc(color) + ';">' + esc(ge + ' ' + series + ' Series') + '</div>' +
              '<div class="divine-price-chip">' + fmtINR(eff) + '</div>' +
            '</div>' +
            '<div class="divine-card-body">' +
              '<div class="divine-card-title">' + esc(b.name) + '</div>' +
              '<div class="divine-card-desc">' + esc(b.short_description || b.description || '') + '</div>' +
              (attrs.learning_value ? '<div class="divine-card-lesson">' + esc((attrs.lesson_emoji || '✨') + ' Teaches: ' + attrs.learning_value) + '</div>' : '') +
              '<div class="divine-card-footer">' +
                '<span class="btn-divine-order">📖 View &amp; Order</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</a>';
      }).join('');

      var track = document.getElementById('divineGallery');
      if (track) {
        var imgs = [];
        books.forEach(function (b) {
          var pImgs = b.product_images || [];
          if (pImgs.length) {
            pImgs.forEach(function (im) { imgs.push({ src: im.thumbnail_url || im.public_url, title: b.name }); });
          } else if (b.default_image_url) {
            imgs.push({ src: b.default_thumbnail_url || b.default_image_url, title: b.name });
          }
        });
        if (imgs.length) {
          track.innerHTML = imgs.map(function (im, i) {
            return '<div class="divine-gallery-item" role="listitem"><img src="' + esc(C.resolveAssetUrl(im.src)) + '" alt="' + esc(im.title) + '" loading="' + (i < 4 ? 'eager' : 'lazy') + '" /></div>';
          }).join('');
        }
      }
    } catch (_) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
