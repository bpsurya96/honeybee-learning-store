/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Theme 3-Tap Configurator → Add to Cart
   1. Format (Paper / Reusable)
   2. Age Band (2–5 / 5–8 / 8–12)
   3. Edition (Standard / Customized)
   If Customized → ONLY Child's Name + Child's Photo (sent via
   FormSubmit multipart attachment when placing order from Cart).
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var form = document.getElementById('pdConfigForm');
  if (!form) return;

  var MAX_BYTES = 5 * 1024 * 1024;
  var ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

  var themeSlug = form.getAttribute('data-theme-slug') || '';
  var themeId = form.getAttribute('data-theme-id') || '';
  var themeName = form.getAttribute('data-theme-name') || '';
  var themeImage = form.getAttribute('data-theme-image') || '';
  var themeCat = form.getAttribute('data-theme-category') || '';

  var state = {
    variants: Array.isArray(global.HBL_INITIAL_VARIANTS) ? global.HBL_INITIAL_VARIANTS : [],
    product: null,
    ageGroups: [],
    images: [],
    material: null,
    ageBand: null,
    bookType: null,
    lastPriority: 'default',
    photoFile: null,
    previewUrl: ''
  };

  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function activeVars() {
    return state.variants.filter(function (v) { return v.is_active !== false; });
  }

  function getMat(v) {
    return v.material || (themeCat === 'reusable' ? 'reusable' : 'paper');
  }

  function availableMaterials() {
    var s = {};
    activeVars().forEach(function (v) { s[getMat(v)] = true; });
    return Object.keys(s);
  }

  function availableBands(mat) {
    var s = {};
    activeVars().forEach(function (v) {
      if (getMat(v) === mat) s[v.age_band] = true;
    });
    return ['2-5', '5-8', '8-12'].filter(function (b) { return s[b]; });
  }

  function findVar(mat, band, type) {
    return activeVars().find(function (v) {
      return getMat(v) === mat && v.age_band === band && v.book_type === type;
    }) || null;
  }

  function ensureValidSelections() {
    var mats = availableMaterials();
    if (!state.material || mats.indexOf(state.material) === -1) {
      state.material = mats[0] || 'paper';
    }
    var bands = availableBands(state.material);
    if (!state.ageBand || bands.indexOf(state.ageBand) === -1) {
      state.ageBand = bands[0] || null;
    }
    var vStd = state.ageBand ? findVar(state.material, state.ageBand, 'standard') : null;
    var vCust = state.ageBand ? findVar(state.material, state.ageBand, 'customized') : null;
    var stdOk = Boolean(vStd && Number(vStd.stock_qty) > 0);
    var custOk = Boolean(vCust && Number(vCust.stock_qty) > 0);

    if (state.bookType === 'standard' && !stdOk && custOk) state.bookType = 'customized';
    else if (state.bookType === 'customized' && !custOk && stdOk) state.bookType = 'standard';
    else if (!state.bookType) state.bookType = stdOk ? 'standard' : (custOk ? 'customized' : 'standard');
  }

  function renderUI() {
    ensureValidSelections();

    var mats = availableMaterials();
    ['paper', 'reusable'].forEach(function (m) {
      var btn = document.getElementById(m === 'paper' ? 'optMatPaper' : 'optMatReusable');
      if (!btn) return;
      btn.disabled = mats.indexOf(m) === -1;
      btn.classList.toggle('selected', state.material === m);
    });

    var bands = availableBands(state.material);
    [['2-5', 'optAge25'], ['5-8', 'optAge58'], ['8-12', 'optAge812']].forEach(function (pair) {
      var btn = document.getElementById(pair[1]);
      if (!btn) return;
      var has = bands.indexOf(pair[0]) !== -1;
      btn.disabled = !has;
      btn.classList.toggle('selected', state.ageBand === pair[0]);
    });

    var vStd = state.ageBand ? findVar(state.material, state.ageBand, 'standard') : null;
    var vCust = state.ageBand ? findVar(state.material, state.ageBand, 'customized') : null;
    var optStd = document.getElementById('optStandard');
    var optCust = document.getElementById('optCustomized');

    optStd.disabled = !(vStd && Number(vStd.stock_qty) > 0);
    document.getElementById('priceStandard').textContent = vStd ? (Number(vStd.stock_qty) > 0 ? fmtINR(vStd.price_inr) : 'Out of stock') : 'Unavailable';
    optStd.classList.toggle('selected', state.bookType === 'standard');

    optCust.disabled = !(vCust && Number(vCust.stock_qty) > 0);
    document.getElementById('priceCustomized').textContent = vCust ? (Number(vCust.stock_qty) > 0 ? fmtINR(vCust.price_inr) : 'Out of stock') : 'Unavailable';
    optCust.classList.toggle('selected', state.bookType === 'customized');

    // ONLY show Name + Photo when Customized
    document.getElementById('pdCustomSection').style.display = state.bookType === 'customized' ? 'block' : 'none';

    var selVar = state.ageBand ? findVar(state.material, state.ageBand, state.bookType) : null;
    var qty = Math.max(1, parseInt(document.getElementById('ordQty').value, 10) || 1);
    var addBtn = document.getElementById('pdAddCartBtn');

    var availBadge = document.getElementById('pdAvailBadge');
    if (selVar && Number(selVar.stock_qty) > 0) {
      var label = (state.material === 'reusable' ? 'Reusable' : 'Paper') + ' · ' + state.ageBand.replace('-', '–') + ' yrs · ' + (state.bookType === 'customized' ? 'Customized' : 'Standard');
      document.getElementById('pbSelection').textContent = label;
      document.getElementById('pbUnit').textContent = fmtINR(selVar.price_inr);
      document.getElementById('pbTotal').textContent = fmtINR(Number(selVar.price_inr) * qty);
      addBtn.disabled = false;
      if (availBadge) {
        availBadge.textContent = Number(selVar.stock_qty) <= Number(selVar.low_stock_threshold || 5) ? ('Only ' + selVar.stock_qty + ' left') : 'In Stock';
        availBadge.className = 'sf-stock-badge ' + (Number(selVar.stock_qty) <= Number(selVar.low_stock_threshold || 5) ? 'low' : '');
        availBadge.style.position = 'static';
      }
    } else {
      document.getElementById('pbSelection').textContent = 'Unavailable';
      document.getElementById('pbUnit').textContent = '—';
      document.getElementById('pbTotal').textContent = '—';
      addBtn.disabled = true;
      if (availBadge) {
        availBadge.textContent = 'Out of Stock';
        availBadge.className = 'sf-stock-badge out';
        availBadge.style.position = 'static';
      }
    }
  }

  function handleAddToCart(ev) {
    ev.preventDefault();
    var errBox = document.getElementById('pdFormError');
    var errName = document.getElementById('errChildName');
    var errPhoto = document.getElementById('errChildPhoto');
    errBox.style.display = 'none';
    errName.textContent = '';
    errPhoto.textContent = '';

    var selVar = state.ageBand ? findVar(state.material, state.ageBand, state.bookType) : null;
    if (!selVar || Number(selVar.stock_qty) <= 0) {
      errBox.textContent = 'This combination is currently unavailable.';
      errBox.style.display = 'block';
      return;
    }

    var qty = parseInt(document.getElementById('ordQty').value, 10) || 1;
    if (qty < 1 || qty > Number(selVar.stock_qty)) {
      errBox.textContent = 'Quantity must be between 1 and ' + selVar.stock_qty + '.';
      errBox.style.display = 'block';
      return;
    }

    var childName = '';
    if (state.bookType === 'customized') {
      childName = document.getElementById('ordChildName').value.trim();
      var bad = false;
      if (!childName) { errName.textContent = "Please enter your child's name."; bad = true; }
      if (!state.photoFile) { errPhoto.textContent = "Please upload your child's photo."; bad = true; }
      if (bad) return;
    }

    if (!global.HBLCart) {
      errBox.textContent = 'Cart is still loading. Please try again.';
      errBox.style.display = 'block';
      return;
    }

    var agObj = state.ageGroups.find(function (a) { return a.slug === state.ageBand; });
    var mainImgEl = document.getElementById('pdMainImg');
    var chosenImg = (mainImgEl && mainImgEl.src) || themeImage;

    global.HBLCart.addItem({
      item_kind: 'theme_books',
      product_id: state.product ? state.product.id : null,
      product_slug: themeSlug,
      theme_slug: themeSlug,
      variation_id: selVar.id || null,
      age_group_id: agObj ? agObj.id : null,
      age_group_slug: state.ageBand,
      age_label: agObj ? agObj.label : (state.ageBand ? state.ageBand.replace('-', '–') + ' yrs' : null),
      title: themeName,
      material: state.material,
      age_band: state.ageBand,
      product_type: state.bookType,
      unit_price: Number(selVar.price_inr),
      quantity: qty,
      image_url: chosenImg,
      selected_image_url: chosenImg,
      child_name: state.bookType === 'customized' ? childName : null,
      needs_photo: state.bookType === 'customized',
      photo_token: state.bookType === 'customized' ? (String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8)) : ''
    }, state.bookType === 'customized' ? state.photoFile : null);
  }

  function syncDynamicGallery() {
    if (!state.product || !global.HBLCatalog) return;
    var ag = state.ageGroups.find(function (a) { return a.slug === state.ageBand; });
    var gal = global.HBLCatalog.resolveGalleryForSelection(state.product, state.images, {
      editionType: state.lastPriority === 'default' ? null : state.bookType,
      ageGroupId: (state.lastPriority === 'age' && ag) ? ag.id : null,
      priority: state.lastPriority
    });
    if (!gal.length) return;
    var mainEl = document.getElementById('pdMainImg');
    if (mainEl) {
      mainEl.src = gal[0].url;
      mainEl.alt = gal[0].alt || themeName;
    }
    var thumbsWrap = document.querySelector('.pd-thumbs');
    if (thumbsWrap) {
      var escAttr = function (v) {
        return String(v == null ? '' : v)
          .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
          .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
      };
      thumbsWrap.innerHTML = gal.map(function (g, i) {
        return '<button type="button" class="pd-thumb' + (i === 0 ? ' active' : '') + '" data-pd-thumb="' + escAttr(g.url) + '" aria-label="View image ' + (i + 1) + '">' +
          '<img src="' + escAttr(g.thumbUrl) + '" alt="' + escAttr(g.alt || themeName) + '" loading="lazy" />' +
        '</button>';
      }).join('');
      thumbsWrap.querySelectorAll('[data-pd-thumb]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          document.getElementById('pdMainImg').src = btn.getAttribute('data-pd-thumb');
          thumbsWrap.querySelectorAll('[data-pd-thumb]').forEach(function (b) { b.classList.toggle('active', b === btn); });
        });
      });
    }
  }

  async function syncLiveVariants() {
    if (global.HBLCatalog && themeSlug) {
      try {
        var pRes = await global.HBLCatalog.fetchProductBySlug(themeSlug);
        if (!pRes.error && pRes.data) {
          var p = pRes.data;
          state.product = p;
          state.ageGroups = (p.product_age_groups || []).filter(function (a) { return a.is_active !== false; });
          state.images = p.product_images || [];
          var mappedVars = (p.product_variations || []).filter(function (v) { return v.is_active !== false; }).map(function (v) {
            var ag = state.ageGroups.find(function (a) { return a.id === v.age_group_id; });
            return {
              id: v.id,
              product_id: p.id,
              age_group_id: v.age_group_id,
              age_band: ag ? ag.slug : (v.age_label || '2-5'),
              material: v.material || 'paper',
              book_type: v.edition_type || 'standard',
              price_inr: global.HBLCatalog.effectivePrice(v.price_inr, v.discount_price_inr),
              stock_qty: v.stock_qty,
              low_stock_threshold: v.low_stock_threshold || 5,
              is_active: v.is_active
            };
          });
          if (mappedVars.length) {
            state.variants = mappedVars;
            var minP = Math.min.apply(null, mappedVars.map(function (v) { return Number(v.price_inr); }));
            document.getElementById('pdStartingPrice').textContent = 'From ' + fmtINR(minP);
            renderUI();
          }
          syncDynamicGallery();
          return;
        }
      } catch (_) {}
    }
    if (!global.HBLAuth || !global.HBLAuth.getClient()) return;
    try {
      var res = await global.HBLAuth.getClient()
        .from('product_variants')
        .select('*')
        .eq('theme_id', themeId)
        .eq('is_active', true);
      if (!res.error && Array.isArray(res.data) && res.data.length) {
        state.variants = res.data;
        var minP = Math.min.apply(null, res.data.map(function (v) { return Number(v.price_inr); }));
        document.getElementById('pdStartingPrice').textContent = 'From ' + fmtINR(minP);
        renderUI();
      }
    } catch (_) {}
  }

  function init() {
    // Gallery thumbnails
    document.querySelectorAll('[data-pd-thumb]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.getElementById('pdMainImg').src = btn.getAttribute('data-pd-thumb');
        document.querySelectorAll('[data-pd-thumb]').forEach(function (b) { b.classList.toggle('active', b === btn); });
      });
    });

    document.querySelectorAll('[data-mat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.material = btn.getAttribute('data-mat');
        renderUI();
      });
    });
    document.querySelectorAll('[data-age]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.ageBand = btn.getAttribute('data-age');
        state.lastPriority = 'age';
        renderUI();
        syncDynamicGallery();
      });
    });
    document.querySelectorAll('[data-prod-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.bookType = btn.getAttribute('data-prod-type');
        state.lastPriority = 'edition';
        renderUI();
        syncDynamicGallery();
      });
    });
    document.getElementById('ordQty').addEventListener('input', renderUI);

    document.getElementById('ordChildPhoto').addEventListener('change', function (e) {
      var errEl = document.getElementById('errChildPhoto');
      errEl.textContent = '';
      var file = e.target.files && e.target.files[0];
      if (!file) { state.photoFile = null; document.getElementById('pdPhotoPreview').style.display = 'none'; return; }
      if (ALLOWED.indexOf(file.type) === -1) { errEl.textContent = 'Only JPEG, PNG, or WebP images allowed.'; e.target.value = ''; return; }
      if (file.size > MAX_BYTES) { errEl.textContent = 'Image must be under 5 MB.'; e.target.value = ''; return; }
      if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (_) {} }
      state.photoFile = file;
      state.previewUrl = URL.createObjectURL(file);
      document.getElementById('pdPhotoThumb').src = state.previewUrl;
      document.getElementById('pdPhotoName').textContent = file.name;
      document.getElementById('pdPhotoPreview').style.display = 'flex';
    });

    form.addEventListener('submit', handleAddToCart);
    renderUI();
    syncLiveVariants();

    if (global.HBLTracker) {
      global.HBLTracker.track('product_view', {
        productId: themeSlug, productName: themeName, productCategory: themeCat, dedupeKey: 'pv_prod_' + themeSlug
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
