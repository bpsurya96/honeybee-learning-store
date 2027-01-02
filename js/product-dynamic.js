/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Universal Dynamic Product Detail Page
   Works for ALL 4 categories + ANY brand-new product added in
   Admin without requiring a code rebuild or redeployment!
   - Theme Based Books: dynamic Material, configurable Age Groups,
     Standard / Customized edition selector with instant gallery
     image switching & graceful fallback to default image.
   - Ocean Kits: age group, worth price, skills, included items
     with optional individual item images.
   - Divine Stories: deity/series badge, learning value, previews,
     optional personalisation name.
   - Return Gifts: MOQ enforcement, included items w/ images,
     personalisation & custom tag options.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var C = global.HBLCatalog;
  var root = document.getElementById('pdDynamicRoot');
  if (!root || !C) return;

  var MAX_BYTES = 5 * 1024 * 1024;
  var ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

  var CAT_LABELS = {
    theme_books: { label: 'Theme Based Books', href: '/products.html?category=theme_books' },
    ocean_kits: { label: 'Ocean Kits', href: '/ocean-kits.html' },
    divine_stories: { label: 'Divine Stories', href: '/divine-stories.html' },
    return_gifts: { label: 'Return Gifts', href: '/return-gifts.html' },
    charts: { label: 'Reusable Charts', href: '/charts.html' }
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  var state = {
    product: null,
    ageGroups: [],
    variations: [],
    images: [],
    includedItems: [],
    material: null,
    ageGroupId: null,
    editionType: null,
    lastSelectionPriority: 'default', // 'default' | 'edition' | 'age'
    photoFile: null,
    previewUrl: '',
    qty: 1
  };

  function currentGallery() {
    if (state.lastSelectionPriority === 'default') {
      return C.resolveGalleryForSelection(state.product, state.images, {});
    }
    return C.resolveGalleryForSelection(state.product, state.images, {
      editionType: state.editionType,
      ageGroupId: state.ageGroupId,
      priority: state.lastSelectionPriority
    });
  }

  function updateGalleryDom() {
    var gal = currentGallery();
    var mainEl = document.getElementById('pdMainImg');
    var thumbsEl = document.getElementById('pdThumbsWrap');
    if (mainEl && gal.length) {
      mainEl.src = gal[0].url;
      mainEl.alt = gal[0].alt || state.product.name;
    }
    if (thumbsEl) {
      if (gal.length > 1) {
        thumbsEl.style.display = 'grid';
        thumbsEl.innerHTML = gal.map(function (g, i) {
          return '<button type="button" class="pd-thumb' + (i === 0 ? ' active' : '') + '" data-pd-thumb="' + esc(g.url) + '" aria-label="View image ' + (i + 1) + '">' +
            '<img src="' + esc(g.thumbUrl) + '" alt="' + esc(g.alt) + '" loading="lazy" />' +
          '</button>';
        }).join('');
        thumbsEl.querySelectorAll('[data-pd-thumb]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            document.getElementById('pdMainImg').src = btn.getAttribute('data-pd-thumb');
            thumbsEl.querySelectorAll('[data-pd-thumb]').forEach(function (b) { b.classList.toggle('active', b === btn); });
          });
        });
      } else {
        thumbsEl.style.display = 'none';
        thumbsEl.innerHTML = '';
      }
    }
  }

  function availableMaterials() {
    var s = {};
    state.variations.filter(function (v) { return v.is_active !== false; }).forEach(function (v) {
      s[v.material || 'paper'] = true;
    });
    return Object.keys(s);
  }

  function findVar(mat, agId, ed) {
    return state.variations.find(function (v) {
      if (v.is_active === false) return false;
      var matOk = !mat || (v.material || 'paper') === mat;
      var agOk = !agId || v.age_group_id === agId;
      var edOk = !ed || v.edition_type === ed;
      return matOk && agOk && edOk;
    }) || null;
  }

  function book3dHtml(p, gal, label) {
    var innerCover = gal.length
      ? '<img id="pdMainImg" src="' + esc(gal[0].url) + '" alt="' + esc(p.name) + '" />'
      : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:6rem;background:linear-gradient(135deg,#fff6d6,#ffe08a);">' + esc(p.fallback_emoji || '📚') + '</div>';
    return '<div class="pd3d-wrap">' +
      '<div class="pd3d-scene" id="pd3dScene">' +
        '<div class="pd3d-book" id="pd3dBook">' +
          '<div class="pd3d-inside" aria-hidden="true">' +
            '<span class="pd3d-inside-eyebrow">✨ Inside Preview</span>' +
            '<div class="pd3d-inside-sub">This book belongs to</div>' +
            '<div class="pd3d-inside-name" id="pd3dChildName">Your Child</div>' +
            '<div class="pd3d-inside-title">' + esc(p.name) + '</div>' +
            '<div class="pd3d-inside-foot">' + esc(label || 'Personalised by HoneyBee Learning') + '</div>' +
          '</div>' +
          '<div class="pd3d-cover">' + innerCover + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="pd3d-controls">' +
        '<button type="button" class="pd3d-toggle" id="pdOpenBookBtn" aria-pressed="false">📖 Open Inside Preview</button>' +
        '<span class="pd3d-hint">Move cursor to tilt · Tap to peek inside</span>' +
      '</div>' +
    '</div>';
  }

  function bindBook3d() {
    var scene = document.getElementById('pd3dScene');
    var book = document.getElementById('pd3dBook');
    var btn = document.getElementById('pdOpenBookBtn');
    var nameOut = document.getElementById('pd3dChildName');
    if (!scene || !book) return;

    function syncName() {
      if (!nameOut) return;
      var inp = document.getElementById('ordChildName') || document.getElementById('colChildName');
      var val = inp && inp.value ? inp.value.trim() : '';
      nameOut.textContent = val || 'Your Child';
    }
    var nInp = document.getElementById('ordChildName') || document.getElementById('colChildName');
    if (nInp) nInp.addEventListener('input', syncName);
    syncName();

    if (btn) {
      btn.addEventListener('click', function () {
        syncName();
        var open = scene.classList.toggle('is-open');
        btn.setAttribute('aria-pressed', open ? 'true' : 'false');
        btn.textContent = open ? '📕 Close Inside Preview' : '📖 Open Inside Preview';
      });
    }

    var reduced = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var canHover = global.matchMedia && global.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (canHover && !reduced) {
      scene.addEventListener('pointermove', function (e) {
        if (scene.classList.contains('is-open')) return;
        var r = scene.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        scene.classList.add('is-tilting');
        book.style.setProperty('--rx', ((0.5 - py) * 10).toFixed(2) + 'deg');
        book.style.setProperty('--ry', ((px - 0.5) * 14).toFixed(2) + 'deg');
      });
      scene.addEventListener('pointerleave', function () {
        scene.classList.remove('is-tilting');
        book.style.removeProperty('--rx');
        book.style.removeProperty('--ry');
      });
    }
  }

  function renderThemeProduct() {
    var p = state.product;
    var attrs = p.attributes || {};
    var mats = availableMaterials();
    if (!state.material || mats.indexOf(state.material) === -1) state.material = mats[0] || 'paper';
    if (!state.ageGroupId && state.ageGroups.length) state.ageGroupId = state.ageGroups[0].id;
    if (!state.editionType) state.editionType = 'standard';

    var gal = currentGallery();
    var highlights = Array.isArray(attrs.highlights) && attrs.highlights.length
      ? attrs.highlights
      : ['Age-appropriate screen-free activities', 'Standard & Customized editions available', 'Handcrafted in Chennai with pan-India delivery'];
    var minPrice = C.themeMinPrice(p);
    var catInfo = CAT_LABELS[p.category_slug] || { label: 'Products', href: '/products.html' };

    root.innerHTML =
      '<nav class="pd-breadcrumb" aria-label="Breadcrumb">' +
        '<a href="/">Home</a><span>/</span>' +
        '<a href="' + esc(catInfo.href) + '">' + esc(catInfo.label) + '</a><span>/</span>' +
        '<span aria-current="page" style="color:var(--sf-cocoa);">' + esc(p.name) + '</span>' +
      '</nav>' +
      '<div class="pd-grid">' +
        '<div>' +
          book3dHtml(p, gal, 'Personalised · ' + (attrs.theme_name || catInfo.label)) +
          '<div class="pd-thumbs" id="pdThumbsWrap" role="group" aria-label="Product gallery images" style="' + (gal.length > 1 ? '' : 'display:none;') + '"></div>' +
          '<div style="margin-top:22px;background:#fff;border:1.5px solid var(--sf-border);border-radius:16px;padding:18px 20px;">' +
            '<h2 style="font-family:\'Fredoka One\',cursive;font-size:1.1rem;color:var(--sf-cocoa);margin:0 0 8px;">Highlights</h2>' +
            '<ul class="pd-features">' + highlights.map(function (h) { return '<li><span style="color:var(--sf-green);">✔</span><span>' + esc(h) + '</span></li>'; }).join('') + '</ul>' +
            (state.ageGroups.length ? '<div style="font-size:0.82rem;color:var(--sf-muted);font-weight:700;">Available Ages: <strong style="color:var(--sf-cocoa);">' + esc(state.ageGroups.map(function (a) { return a.label; }).join(' · ')) + '</strong></div>' : '') +
          '</div>' +
        '</div>' +
        '<div class="pd-info-card">' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span class="sf-eyebrow" style="margin:0;">' + esc(attrs.theme_name || catInfo.label) + '</span>' +
            (p.badge ? '<span class="sf-eyebrow" style="margin:0;background:#e6f5ec;border-color:#b7e0c8;color:#1f6e43;">' + esc(p.badge) + '</span>' : '') +
            '<span id="pdAvailBadge" class="sf-stock-badge" style="position:static;border:1px solid #cce8d6;">In Stock</span>' +
          '</div>' +
          '<h1 class="pd-title">' + esc(p.name) + '</h1>' +
          '<p class="pd-desc">' + esc(p.description || p.short_description || '') + '</p>' +
          '<div id="pdStartingPrice" style="font-size:1.35rem;font-weight:900;color:var(--sf-green);margin-bottom:4px;">From ' + fmtINR(minPrice) + '</div>' +
          '<form id="pdDynForm" class="pd-form-card" novalidate>' +
            '<h2 class="pd-form-title">Choose Your Options</h2>' +
            '<p class="pd-form-sub">Selecting an edition or age group updates the preview images instantly.</p>' +
            '<div id="pdFormError" class="pd-alert-err" style="display:none;" role="alert"></div>' +

            (mats.length > 1
              ? '<div class="pd-field" style="margin-bottom:14px;"><label>1. Material / Format *</label><div class="pd-type-toggle">' +
                mats.map(function (m) {
                  return '<button type="button" class="pd-type-opt" data-sel-mat="' + esc(m) + '"><strong>' + (m === 'reusable' ? 'Reusable' : 'Standard Paper') + '</strong><span>' + (m === 'reusable' ? 'Wipe &amp; Clean' : 'Activity Book') + '</span></button>';
                }).join('') + '</div></div>'
              : '') +

            '<div class="pd-field" style="margin-bottom:14px;"><label>Edition *</label><div class="pd-type-toggle">' +
              '<button type="button" class="pd-type-opt" id="optStd" data-sel-ed="standard"><strong>Standard</strong><span>No personalization</span><small id="prStd">—</small></button>' +
              '<button type="button" class="pd-type-opt" id="optCust" data-sel-ed="customized"><strong>Customized</strong><span>Name + Photo</span><small id="prCust">—</small></button>' +
            '</div></div>' +

            (state.ageGroups.length
              ? '<div class="pd-field" style="margin-bottom:14px;"><label>Age Group *</label><div class="pd-opt-row">' +
                state.ageGroups.map(function (ag) {
                  return '<button type="button" class="pd-type-opt" data-sel-ag="' + esc(ag.id) + '"><strong>' + esc(ag.label) + '</strong></button>';
                }).join('') + '</div></div>'
              : '') +

            '<div id="pdCustomSection" style="display:none;background:#fdf2f8;border:1.5px solid #fbcfe8;border-radius:14px;padding:14px;margin-bottom:14px;">' +
              '<div class="pd-field" style="margin-bottom:10px;"><label for="ordChildName">Child\'s Name *</label><input id="ordChildName" class="pd-input" maxlength="60" placeholder="Enter child\'s name" /><span class="pd-field-err" id="errChildName"></span></div>' +
              '<div id="pdLiveCoverPreview" style="margin-bottom:12px;background:#fff;border:1.5px solid #f5d691;border-radius:12px;padding:10px;text-align:center;">' +
                '<div style="font-size:0.72rem;font-weight:800;text-transform:uppercase;letter-spacing:0.05em;color:#b45309;margin-bottom:6px;">Personalized Cover Preview</div>' +
                '<div style="position:relative;display:inline-block;max-width:210px;width:100%;border-radius:10px;overflow:hidden;box-shadow:0 6px 16px rgba(74,37,17,0.14);">' +
                  '<img id="pdLiveCoverImg" src="' + esc((gal[0] && gal[0].url) || C.resolveAssetUrl(p.default_image_url)) + '" alt="' + esc(p.name) + ' preview" style="width:100%;display:block;object-fit:cover;" />' +
                  '<div id="pdLiveCoverName" style="position:absolute;left:8%;right:8%;bottom:10%;background:rgba(255,248,214,0.94);border:2px solid #f4a227;border-radius:8px;padding:5px 8px;font-family:\'Fredoka One\',cursive;font-size:0.95rem;color:#4a2511;text-align:center;box-shadow:0 3px 10px rgba(0,0,0,0.18);">Your Child\'s Name</div>' +
                '</div>' +
                '<div id="pdLiveCoverMeta" style="font-size:0.72rem;color:#6b5b4d;margin-top:6px;font-weight:600;">Preview using actual book image — final print typography &amp; photo placement are perfected by our design team.</div>' +
              '</div>' +
              '<div class="pd-field"><label for="ordChildPhoto">Child\'s Photo * (JPEG, PNG, or WebP · max 5 MB)</label><input id="ordChildPhoto" type="file" class="pd-input" accept="image/jpeg,image/png,image/webp" />' +
                '<div id="pdPhotoPreview" class="pd-photo-preview" style="display:none;"><img id="pdPhotoThumb" src="" alt="Preview" /><div style="flex:1;min-width:0;"><strong id="pdPhotoName" style="font-size:0.8rem;"></strong><small style="display:block;color:var(--sf-muted);font-size:0.72rem;">Attached to order email on Place Order.</small></div></div>' +
                '<span class="pd-field-err" id="errChildPhoto"></span>' +
              '</div>' +
            '</div>' +

            '<div class="pd-field" style="margin-bottom:10px;"><label for="ordQty">Quantity</label><input id="ordQty" type="number" min="1" max="500" value="1" class="pd-input" style="max-width:120px;" /></div>' +
            '<div class="pd-price-box" aria-live="polite">' +
              '<div class="pd-price-row"><span>Selection</span><strong id="pbSel">—</strong></div>' +
              '<div class="pd-price-row"><span>Unit Price</span><strong id="pbUnit">—</strong></div>' +
              '<div class="pd-price-row pd-price-total"><span>Total</span><span id="pbTotal">—</span></div>' +
            '</div>' +
            '<button type="submit" id="pdAddBtn" class="sf-btn sf-btn-primary sf-btn-block">Add to Cart 🛒</button>' +
          '</form>' +
        '</div>' +
      '</div>';

    updateGalleryDom();
    bindBook3d();
    syncThemeControls();

    root.querySelectorAll('[data-sel-mat]').forEach(function (b) {
      b.onclick = function () { state.material = b.getAttribute('data-sel-mat'); syncThemeControls(); };
    });
    root.querySelectorAll('[data-sel-ed]').forEach(function (b) {
      b.onclick = function () {
        state.editionType = b.getAttribute('data-sel-ed');
        state.lastSelectionPriority = 'edition';
        updateGalleryDom();
        syncThemeControls();
      };
    });
    root.querySelectorAll('[data-sel-ag]').forEach(function (b) {
      b.onclick = function () {
        state.ageGroupId = b.getAttribute('data-sel-ag');
        state.lastSelectionPriority = 'age';
        updateGalleryDom();
        syncThemeControls();
      };
    });
    document.getElementById('ordQty').addEventListener('input', syncThemeControls);
    var cnPreviewInput = document.getElementById('ordChildName');
    if (cnPreviewInput) {
      cnPreviewInput.addEventListener('input', function () {
        var nmEl = document.getElementById('pdLiveCoverName');
        if (nmEl) nmEl.textContent = cnPreviewInput.value.trim() || "Your Child's Name";
      });
    }
    document.getElementById('ordChildPhoto').addEventListener('change', function (e) {
      var errEl = document.getElementById('errChildPhoto');
      errEl.textContent = '';
      var file = e.target.files && e.target.files[0];
      if (!file) { state.photoFile = null; document.getElementById('pdPhotoPreview').style.display = 'none'; return; }
      if (ALLOWED.indexOf(file.type) === -1) {
        errEl.textContent = 'Only JPEG, PNG, or WebP images allowed.';
        e.target.value = '';
        state.photoFile = null;
        if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (_) {} state.previewUrl = null; }
        document.getElementById('pdPhotoPreview').style.display = 'none';
        return;
      }
      if (file.size > MAX_BYTES) {
        errEl.textContent = 'Image must be under 5 MB.';
        e.target.value = '';
        state.photoFile = null;
        if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (_) {} state.previewUrl = null; }
        document.getElementById('pdPhotoPreview').style.display = 'none';
        return;
      }
      if (state.previewUrl) { try { URL.revokeObjectURL(state.previewUrl); } catch (_) {} }
      state.photoFile = file;
      state.previewUrl = URL.createObjectURL(file);
      document.getElementById('pdPhotoThumb').src = state.previewUrl;
      document.getElementById('pdPhotoName').textContent = file.name;
      document.getElementById('pdPhotoPreview').style.display = 'flex';
    });
    document.getElementById('pdDynForm').addEventListener('submit', handleThemeAddToCart);
  }

  function syncThemeControls() {
    root.querySelectorAll('[data-sel-mat]').forEach(function (b) { b.classList.toggle('selected', b.getAttribute('data-sel-mat') === state.material); });
    root.querySelectorAll('[data-sel-ed]').forEach(function (b) { b.classList.toggle('selected', b.getAttribute('data-sel-ed') === state.editionType); });
    root.querySelectorAll('[data-sel-ag]').forEach(function (b) { b.classList.toggle('selected', b.getAttribute('data-sel-ag') === state.ageGroupId); });

    var vStd = findVar(state.material, state.ageGroupId, 'standard');
    var vCust = findVar(state.material, state.ageGroupId, 'customized');
    var optStd = document.getElementById('optStd');
    var optCust = document.getElementById('optCust');
    if (optStd) {
      optStd.disabled = !(vStd && Number(vStd.stock_qty) > 0);
      document.getElementById('prStd').textContent = vStd ? (Number(vStd.stock_qty) > 0 ? fmtINR(C.effectivePrice(vStd.price_inr, vStd.discount_price_inr)) : 'Out of stock') : 'Unavailable';
    }
    if (optCust) {
      optCust.disabled = !(vCust && Number(vCust.stock_qty) > 0);
      document.getElementById('prCust').textContent = vCust ? (Number(vCust.stock_qty) > 0 ? fmtINR(C.effectivePrice(vCust.price_inr, vCust.discount_price_inr)) : 'Out of stock') : 'Unavailable';
    }

    document.getElementById('pdCustomSection').style.display = state.editionType === 'customized' ? 'block' : 'none';
    var lcImg = document.getElementById('pdLiveCoverImg');
    if (lcImg) {
      var curGal = currentGallery();
      if (curGal[0] && curGal[0].url) lcImg.src = curGal[0].url;
    }

    var selVar = findVar(state.material, state.ageGroupId, state.editionType);
    var qty = Math.max(1, parseInt(document.getElementById('ordQty').value, 10) || 1);
    var agObj = state.ageGroups.find(function (a) { return a.id === state.ageGroupId; });
    var avail = document.getElementById('pdAvailBadge');
    var btn = document.getElementById('pdAddBtn');

    if (selVar && Number(selVar.stock_qty) > 0) {
      var unit = C.effectivePrice(selVar.price_inr, selVar.discount_price_inr);
      var lbl = (state.material === 'reusable' ? 'Reusable' : 'Paper') + (agObj ? ' · ' + agObj.label : '') + ' · ' + (state.editionType === 'customized' ? 'Customized' : 'Standard');
      document.getElementById('pbSel').textContent = lbl;
      document.getElementById('pbUnit').textContent = fmtINR(unit);
      document.getElementById('pbTotal').textContent = fmtINR(unit * qty);
      btn.disabled = false;
      if (avail) {
        avail.textContent = selVar.stock_qty <= (selVar.low_stock_threshold || 5) ? ('Only ' + selVar.stock_qty + ' left') : 'In Stock';
        avail.className = 'sf-stock-badge ' + (selVar.stock_qty <= (selVar.low_stock_threshold || 5) ? 'low' : '');
        avail.style.position = 'static';
      }
    } else {
      document.getElementById('pbSel').textContent = 'Unavailable';
      document.getElementById('pbUnit').textContent = '—';
      document.getElementById('pbTotal').textContent = '—';
      btn.disabled = true;
      if (avail) { avail.textContent = 'Out of Stock'; avail.className = 'sf-stock-badge out'; avail.style.position = 'static'; }
    }
  }

  function handleThemeAddToCart(ev) {
    ev.preventDefault();
    var errBox = document.getElementById('pdFormError');
    var errName = document.getElementById('errChildName');
    var errPhoto = document.getElementById('errChildPhoto');
    errBox.style.display = 'none'; errName.textContent = ''; errPhoto.textContent = '';

    var selVar = findVar(state.material, state.ageGroupId, state.editionType);
    if (!selVar || Number(selVar.stock_qty) <= 0) {
      errBox.textContent = 'Selected option is currently unavailable.'; errBox.style.display = 'block'; return;
    }
    var qty = parseInt(document.getElementById('ordQty').value, 10) || 1;
    if (qty < 1 || qty > Number(selVar.stock_qty)) {
      errBox.textContent = 'Quantity must be between 1 and ' + selVar.stock_qty + '.'; errBox.style.display = 'block'; return;
    }
    var childName = '';
    if (state.editionType === 'customized') {
      childName = document.getElementById('ordChildName').value.trim();
      var bad = false;
      if (!childName) { errName.textContent = "Please enter your child's name."; bad = true; }
      if (!state.photoFile) { errPhoto.textContent = "Please upload your child's photo."; bad = true; }
      if (bad) return;
    }

    var agObj = state.ageGroups.find(function (a) { return a.id === state.ageGroupId; });
    var gal = currentGallery();
    var chosenImg = (gal[0] && gal[0].url) || state.product.default_image_url || '';

    global.HBLCart.addItem({
      item_kind: 'theme_books',
      product_id: state.product.id,
      product_slug: state.product.slug,
      theme_slug: state.product.slug,
      variation_id: selVar.id,
      age_group_id: agObj ? agObj.id : null,
      age_group_slug: agObj ? agObj.slug : null,
      age_label: agObj ? agObj.label : null,
      title: state.product.name,
      material: state.material,
      product_type: state.editionType,
      unit_price: C.effectivePrice(selVar.price_inr, selVar.discount_price_inr),
      quantity: qty,
      image_url: chosenImg,
      selected_image_url: chosenImg,
      child_name: state.editionType === 'customized' ? childName : null,
      needs_photo: state.editionType === 'customized',
      photo_token: state.editionType === 'customized' ? (String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8)) : ''
    }, state.editionType === 'customized' ? state.photoFile : null);
  }

  function renderDivineProduct() {
    var p = state.product;
    var attrs = p.attributes || {};
    var vStd = findVar(null, null, 'standard');
    var vCust = findVar(null, null, 'customized');
    var stdPrice = vStd ? C.effectivePrice(vStd.price_inr, vStd.discount_price_inr) : C.effectivePrice(p.base_price, p.discount_price);
    // QA-Audit V2 BUG-033: Never invent +15 fallback when no customized variation exists
    var custPrice = vCust ? C.effectivePrice(vCust.price_inr, vCust.discount_price_inr) : stdPrice;
    if (!state.editionType) state.editionType = 'standard';

    var gal = currentGallery();
    var catInfo = CAT_LABELS[p.category_slug] || { label: 'Divine Stories', href: '/divine-stories.html' };
    var highlights = Array.isArray(attrs.highlights) && attrs.highlights.length
      ? attrs.highlights
      : [
          '7 gentle moral bedtime stories with soothing illustrations',
          'Standard (₹' + Math.round(stdPrice) + ') or Customized (₹' + Math.round(custPrice) + ') with child\'s name',
          'Photo upload is optional for Customized books — name only works too',
          'Handcrafted in Chennai with pan-India delivery'
        ];

    // Keep per-book custom details array in sync with quantity
    if (!Array.isArray(state.divineChildren)) state.divineChildren = [];

    root.innerHTML =
      '<nav class="pd-breadcrumb" aria-label="Breadcrumb">' +
        '<a href="/">Home</a><span>/</span>' +
        '<a href="' + esc(catInfo.href) + '">' + esc(catInfo.label) + '</a><span>/</span>' +
        '<span aria-current="page" style="color:var(--sf-cocoa);">' + esc(p.name) + '</span>' +
      '</nav>' +
      '<div class="pd-grid pd-grid-divine">' +
        '<div>' +
          '<div class="pd-divine-gallery">' +
            '<div class="pd-gallery-main pd-gallery-contain">' +
              (gal.length
                ? '<img id="pdMainImg" src="' + esc(gal[0].url) + '" alt="' + esc(p.name) + '" />'
                : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:6rem;background:linear-gradient(135deg,#fff6d6,#ffe08a);">' + esc(p.fallback_emoji || '🪔') + '</div>') +
            '</div>' +
            '<div class="pd-thumbs pd-thumbs-contain" id="pdThumbsWrap" role="group" aria-label="Product gallery images" style="' + (gal.length > 1 ? '' : 'display:none;') + '"></div>' +
          '</div>' +
        '</div>' +
        '<div class="pd-info-card">' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">' +
            '<span class="sf-eyebrow" style="margin:0;">' + esc((attrs.deity_emoji || p.fallback_emoji || '🪔') + ' ' + (attrs.series_name ? (attrs.series_name + ' Series') : catInfo.label)) + '</span>' +
            (attrs.age_group ? '<span class="sf-stock-badge" style="position:static;border:1px solid #cce8d6;">' + esc(attrs.age_group) + '</span>' : '') +
            '<span class="sf-stock-badge" style="position:static;border:1px solid #cce8d6;">Available</span>' +
          '</div>' +
          '<h1 class="pd-title" style="margin-bottom:6px;">' + esc(p.name) + '</h1>' +
          '<div id="pdDivineStartingPrice" style="font-size:1.3rem;font-weight:900;color:var(--sf-green);margin-bottom:14px;">From ' + fmtINR(Math.min(stdPrice, custPrice)) + ' <small style="font-size:0.78rem;color:var(--sf-muted);font-weight:700;">(Standard ' + fmtINR(stdPrice) + ' · Customized ' + fmtINR(custPrice) + ')</small></div>' +

          '<form id="pdDivineForm" class="pd-form-card" style="margin-top:0;" novalidate>' +
            '<div id="pdFormError" class="pd-alert-err" style="display:none;" role="alert"></div>' +

            '<!-- 1. Product Options -->' +
            '<div class="pd-step-block">' +
              '<h2 class="pd-form-title">1. Product Options</h2>' +
              '<p class="pd-form-sub">Choose Standard or Customized edition and how many books you need.</p>' +
              '<div class="pd-field" style="margin-bottom:12px;">' +
                '<div class="pd-type-toggle">' +
                  '<button type="button" class="pd-type-opt" id="divOptStd" data-div-ed="standard">' +
                    '<strong>Standard</strong>' +
                    '<span>Without personalisation</span>' +
                    '<small>' + fmtINR(stdPrice) + ' / book</small>' +
                  '</button>' +
                  '<button type="button" class="pd-type-opt" id="divOptCust" data-div-ed="customized">' +
                    '<strong>Customized</strong>' +
                    '<span>Child\'s name (+ optional photo)</span>' +
                    '<small>' + fmtINR(custPrice) + ' / book</small>' +
                  '</button>' +
                '</div>' +
              '</div>' +
              '<div class="pd-field" style="max-width:160px;">' +
                '<label for="divQty">Quantity *</label>' +
                '<input id="divQty" type="number" min="1" max="50" value="' + Math.max(1, state.qty || 1) + '" class="pd-input" />' +
              '</div>' +
            '</div>' +

            '<!-- 2. Upload & Other Options for Customized -->' +
            '<div id="pdDivineCustomWrap" class="pd-step-block" style="display:none;background:#fdf2f8;border:1.5px solid #fbcfe8;border-radius:14px;padding:14px;margin-top:14px;">' +
              '<h2 class="pd-form-title" style="font-size:1.05rem;">2. Custom Child Details</h2>' +
              '<p class="pd-form-sub" style="margin-bottom:10px;">Enter each child\'s name below. Photo upload is <strong>optional</strong> — you can upload a photo or skip it and give the name only.</p>' +
              '<div id="pdDivineChildrenList" style="display:flex;flex-direction:column;gap:12px;"></div>' +
            '</div>' +

            '<!-- 3. Product Overview -->' +
            '<div class="pd-step-block pd-divine-overview" style="margin-top:16px;background:#fff;border:1.5px solid var(--sf-border);border-radius:14px;padding:14px 16px;">' +
              '<h2 class="pd-form-title" style="font-size:1.05rem;margin-bottom:6px;">3. Product Overview</h2>' +
              (attrs.learning_value ? '<p style="font-weight:800;color:var(--sf-cocoa);margin:0 0 6px;font-size:0.88rem;">' + esc((attrs.lesson_emoji || '✨') + ' Learning Value: ' + attrs.learning_value) + '</p>' : '') +
              '<p class="pd-desc" style="font-size:0.9rem;margin:0 0 10px;">' + esc(p.description || p.short_description || '') + '</p>' +
              '<ul class="pd-features" style="margin:0;">' +
                highlights.map(function (h) { return '<li><span style="color:var(--sf-green);">✔</span><span>' + esc(h) + '</span></li>'; }).join('') +
              '</ul>' +
            '</div>' +

            '<!-- 4. Add to Cart -->' +
            '<div class="pd-step-block" style="margin-top:16px;">' +
              '<div class="pd-price-box" aria-live="polite" style="margin-top:0;">' +
                '<div class="pd-price-row"><span>Edition</span><strong id="divPbEd">—</strong></div>' +
                '<div class="pd-price-row"><span>Unit Price</span><strong id="divPbUnit">—</strong></div>' +
                '<div class="pd-price-row"><span>Quantity</span><strong id="divPbQty">1</strong></div>' +
                '<div class="pd-price-row pd-price-total"><span>Total</span><span id="divPbTotal">—</span></div>' +
              '</div>' +
              '<button type="submit" id="pdDivineAddBtn" class="sf-btn sf-btn-primary sf-btn-block">Add to Cart 🛒</button>' +
              '<p style="margin:8px 0 0;font-size:0.75rem;color:var(--sf-muted);text-align:center;font-weight:600;">No online payment now. Add multiple books — place your order from the Cart.</p>' +
            '</div>' +
          '</form>' +
        '</div>' +
      '</div>';

    updateGalleryDom();

    function ensureChildrenCount(qty) {
      while (state.divineChildren.length < qty) {
        state.divineChildren.push({ name: '', note: '', photoFile: null, previewUrl: '' });
      }
      if (state.divineChildren.length > qty) {
        for (var i = qty; i < state.divineChildren.length; i++) {
          if (state.divineChildren[i].previewUrl) {
            try { URL.revokeObjectURL(state.divineChildren[i].previewUrl); } catch (_) {}
          }
        }
        state.divineChildren.length = qty;
      }
    }

    function renderChildInputs() {
      var listEl = document.getElementById('pdDivineChildrenList');
      if (!listEl) return;
      var maxQ = state.editionType === 'customized' ? 30 : 50;
      var rawInput = String(document.getElementById('divQty').value || '').trim();
      var qty = Math.max(1, Math.min(maxQ, parseInt(rawInput, 10) || 1));
      ensureChildrenCount(qty);
      // QA-Audit V2 BUG-033: Preserve existing DOM rows when typing multi-digit quantities
      var existingCount = listEl.querySelectorAll('.pd-child-card').length;
      if (existingCount === qty && !state._forceRebuildChildren) {
        return;
      }
      state._forceRebuildChildren = false;
      listEl.innerHTML = state.divineChildren.map(function (ch, idx) {
        var heading = qty > 1 ? ('Book ' + (idx + 1) + ' — Child Details') : 'Child Details';
        return '<div class="pd-child-card" data-child-idx="' + idx + '">' +
          '<div class="pd-child-card-head">' + esc(heading) + '</div>' +
          '<div class="pd-field" style="margin-bottom:8px;">' +
            '<label for="divChildName_' + idx + '">Child\'s Name *</label>' +
            '<input id="divChildName_' + idx + '" data-child-name="' + idx + '" class="pd-input" maxlength="60" placeholder="Enter child\'s name" value="' + esc(ch.name) + '" />' +
            '<span class="pd-field-err" id="errDivChild_' + idx + '"></span>' +
          '</div>' +
          '<div class="pd-field" style="margin-bottom:8px;">' +
            '<label for="divChildPhoto_' + idx + '">Child\'s Photo <span style="font-weight:600;color:var(--sf-muted);">(Optional · JPEG, PNG, WebP · max 5 MB)</span></label>' +
            '<input id="divChildPhoto_' + idx + '" data-child-photo="' + idx + '" type="file" class="pd-input" accept="image/jpeg,image/png,image/webp" />' +
            (ch.previewUrl
              ? '<div class="pd-photo-preview"><img src="' + esc(ch.previewUrl) + '" alt="Child photo preview" />' +
                  '<div style="flex:1;min-width:0;"><strong style="font-size:0.78rem;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + esc(ch.photoFile ? ch.photoFile.name : 'Photo selected') + '</strong>' +
                  '<button type="button" class="hbc-link-btn" data-child-photo-clear="' + idx + '" style="font-size:0.74rem;padding:2px 0;">Remove photo</button></div></div>'
              : '') +
            '<span class="pd-field-err" id="errDivPhoto_' + idx + '"></span>' +
          '</div>' +
          '<div class="pd-field">' +
            '<label for="divChildNote_' + idx + '">Personalisation Note <span style="font-weight:600;color:var(--sf-muted);">(Optional)</span></label>' +
            '<input id="divChildNote_' + idx + '" data-child-note="' + idx + '" class="pd-input" maxlength="160" placeholder="E.g. nickname, age, or dedication note" value="' + esc(ch.note) + '" />' +
          '</div>' +
        '</div>';
      }).join('');

      listEl.querySelectorAll('[data-child-name]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var i = Number(inp.getAttribute('data-child-name'));
          state.divineChildren[i].name = inp.value;
          var err = document.getElementById('errDivChild_' + i);
          if (err) err.textContent = '';
        });
      });
      listEl.querySelectorAll('[data-child-note]').forEach(function (inp) {
        inp.addEventListener('input', function () {
          var i = Number(inp.getAttribute('data-child-note'));
          state.divineChildren[i].note = inp.value;
        });
      });
      listEl.querySelectorAll('[data-child-photo]').forEach(function (inp) {
        inp.addEventListener('change', function () {
          var i = Number(inp.getAttribute('data-child-photo'));
          var errEl = document.getElementById('errDivPhoto_' + i);
          if (errEl) errEl.textContent = '';
          var file = inp.files && inp.files[0];
          if (!file) return;
          if (ALLOWED.indexOf(file.type) === -1) {
            if (errEl) errEl.textContent = 'Only JPEG, PNG, or WebP images allowed.';
            inp.value = ''; return;
          }
          if (file.size > MAX_BYTES) {
            if (errEl) errEl.textContent = 'Image must be under 5 MB.';
            inp.value = ''; return;
          }
          if (state.divineChildren[i].previewUrl) {
            try { URL.revokeObjectURL(state.divineChildren[i].previewUrl); } catch (_) {}
          }
          state.divineChildren[i].photoFile = file;
          state.divineChildren[i].previewUrl = URL.createObjectURL(file);
          renderChildInputs();
        });
      });
      listEl.querySelectorAll('[data-child-photo-clear]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = Number(btn.getAttribute('data-child-photo-clear'));
          if (state.divineChildren[i].previewUrl) {
            try { URL.revokeObjectURL(state.divineChildren[i].previewUrl); } catch (_) {}
          }
          state.divineChildren[i].photoFile = null;
          state.divineChildren[i].previewUrl = '';
          renderChildInputs();
        });
      });
    }

    function syncDivineControls(truncateChildren) {
      var qtyEl = document.getElementById('divQty');
      var rawVal = String(qtyEl.value || '').trim();
      var parsed = parseInt(rawVal, 10);
      var isCust = state.editionType === 'customized';
      var maxAllowed = isCust ? 30 : 50;
      if (qtyEl) qtyEl.setAttribute('max', String(maxAllowed));
      var qty = Math.max(1, Math.min(maxAllowed, parsed || 1));
      if (isCust && parsed > 30) {
        qtyEl.value = '30';
      }
      state.qty = qty;
      var unit = isCust ? custPrice : stdPrice;

      root.querySelectorAll('[data-div-ed]').forEach(function (b) {
        b.classList.toggle('selected', b.getAttribute('data-div-ed') === state.editionType);
      });
      var custWrap = document.getElementById('pdDivineCustomWrap');
      if (custWrap) {
        custWrap.style.display = isCust ? 'block' : 'none';
        if (isCust && (truncateChildren || (rawVal !== '' && parsed >= 1))) {
          renderChildInputs();
        }
      }
      document.getElementById('divPbEd').textContent = isCust ? 'Customized' : 'Standard';
      document.getElementById('divPbUnit').textContent = fmtINR(unit);
      document.getElementById('divPbQty').textContent = String(qty);
      document.getElementById('divPbTotal').textContent = fmtINR(unit * qty);
    }

    root.querySelectorAll('[data-div-ed]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.editionType = b.getAttribute('data-div-ed');
        syncDivineControls(true);
      });
    });
    document.getElementById('divQty').addEventListener('input', function () {
      var raw = String(this.value || '').trim();
      if (raw === '') return;
      syncDivineControls(false);
    });
    document.getElementById('divQty').addEventListener('change', function () { syncDivineControls(true); });

    document.getElementById('pdDivineForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var errBox = document.getElementById('pdFormError');
      errBox.style.display = 'none';
      var maxAllowed = state.editionType === 'customized' ? 30 : 50;
      var rawQty = parseInt(document.getElementById('divQty').value, 10) || 1;
      if (state.editionType === 'customized' && rawQty > 30) {
        errBox.innerHTML = 'Online checkout supports up to 30 customized books per order. For bulk orders (31+), please submit a <a href="' + esc(global.HBL_BASE_PATH || '') + '/enquiry.html" style="color:inherit;text-decoration:underline;font-weight:800;">Bulk Enquiry</a>.';
        errBox.style.display = 'block';
        return;
      }
      var qty = Math.max(1, Math.min(maxAllowed, rawQty));
      var chosenImg = (gal[0] && gal[0].url) || p.default_image_url || '';

      if (state.editionType === 'standard') {
        global.HBLCart.addItem({
          item_kind: 'divine_stories',
          product_id: p.id,
          product_slug: p.slug,
          variation_id: vStd ? vStd.id : null,
          product_type: 'standard',
          title: p.name,
          unit_price: stdPrice,
          quantity: qty,
          min_qty: 1,
          image_url: chosenImg,
          selected_image_url: chosenImg,
          emoji: p.fallback_emoji || '🪔',
          child_name: null,
          needs_photo: false,
          photo_optional: false
        });
        return;
      }

      // Customized: require every child's name; photo is optional
      ensureChildrenCount(qty);
      var bad = false;
      for (var i = 0; i < qty; i++) {
        var nm = (state.divineChildren[i].name || '').trim();
        var err = document.getElementById('errDivChild_' + i);
        if (!nm) {
          if (err) err.textContent = "Please enter the child's name for Book " + (i + 1) + '.';
          bad = true;
        } else if (err) {
          err.textContent = '';
        }
      }
      if (bad) {
        errBox.textContent = "Please enter every child's name before adding to cart. Photo upload is optional.";
        errBox.style.display = 'block';
        return;
      }

      // Add each customized book as its own cart line (suppress drawer until last item)
      for (var j = 0; j < qty; j++) {
        var ch = state.divineChildren[j];
        var tok = Date.now().toString(36) + '-' + j + '-' + Math.random().toString(36).slice(2, 6);
        var customDetails = {};
        if (ch.note && ch.note.trim()) customDetails.note = ch.note.trim();
        global.HBLCart.addItem({
          item_kind: 'divine_stories',
          product_id: p.id,
          product_slug: p.slug,
          variation_id: vCust ? vCust.id : null,
          product_type: 'customized',
          title: p.name,
          unit_price: custPrice,
          quantity: 1,
          min_qty: 1,
          image_url: chosenImg,
          selected_image_url: chosenImg,
          emoji: p.fallback_emoji || '🪔',
          child_name: ch.name.trim(),
          customization_details: customDetails,
          needs_photo: false,
          photo_optional: true,
          photo_token: tok
        }, ch.photoFile || null, { skipOpen: j < qty - 1 });
      }
    });

    syncDivineControls();
  }

  function renderSimpleProduct() {
    var p = state.product;
    var attrs = p.attributes || {};
    var gal = currentGallery();
    var effPrice = C.effectivePrice(p.base_price, p.discount_price);
    var hasDisc = effPrice < Number(p.base_price || 0);
    var minQty = Math.max(1, Number(p.min_order_qty || 1));
    var catInfo = CAT_LABELS[p.category_slug] || { label: 'Products', href: '/products.html' };

    var includedHtml = state.includedItems.length
      ? '<div style="margin-top:22px;background:#fff;border:1.5px solid var(--sf-border);border-radius:16px;padding:18px 20px;">' +
          '<h2 style="font-family:\'Fredoka One\',cursive;font-size:1.1rem;color:var(--sf-cocoa);margin:0 0 10px;">What\'s Included</h2>' +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
          state.includedItems.map(function (it) {
            return '<div style="display:flex;align-items:center;gap:10px;font-size:0.9rem;font-weight:700;color:#363937;">' +
              (it.thumbnail_url || it.image_url
                ? '<img src="' + esc(C.resolveAssetUrl(it.thumbnail_url || it.image_url)) + '" alt="' + esc(it.name) + '" style="width:42px;height:42px;border-radius:8px;object-fit:cover;border:1px solid var(--sf-border);" loading="lazy" />'
                : '<span style="color:var(--sf-green);">✔</span>') +
              '<div><div>' + esc(it.name) + (it.quantity > 1 ? ' × ' + it.quantity : '') + '</div>' +
              (it.description ? '<small style="color:var(--sf-muted);font-weight:600;">' + esc(it.description) + '</small>' : '') + '</div>' +
            '</div>';
          }).join('') +
        '</div></div>'
      : '';

    var customOpts = Array.isArray(attrs.custom_name_options) ? attrs.custom_name_options : [];

    var isDivineSpecial = p.category_slug === 'divine_stories' && (attrs.sub_type === 'devotional_special' || attrs.sub_type === 'devotional_combo');
    var isChart = p.category_slug === 'charts';
    var useContainGallery = isDivineSpecial || p.category_slug === 'return_gifts' || isChart;
    var galleryCls = isChart ? 'pd-gallery-main pd-gallery-landscape' : 'pd-gallery-main pd-gallery-contain';
    var highlights = Array.isArray(attrs.highlights) && attrs.highlights.length ? attrs.highlights : [];
    var mediaHtml = useContainGallery
      ? '<div class="pd-divine-gallery">' +
          '<div class="' + galleryCls + '">' +
            (gal.length
              ? '<img id="pdMainImg" src="' + esc(gal[0].url) + '" alt="' + esc(p.name) + '" />'
              : '<div style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:6rem;background:linear-gradient(135deg,#fff6d6,#ffe08a);">' + esc(p.fallback_emoji || '🎁') + '</div>') +
          '</div>' +
          '<div class="pd-thumbs pd-thumbs-contain" id="pdThumbsWrap" role="group" aria-label="Product gallery images" style="' + (gal.length > 1 ? '' : 'display:none;') + '"></div>' +
        '</div>'
      : book3dHtml(p, gal, catInfo.label + ' · Handcrafted in Chennai') +
        '<div class="pd-thumbs" id="pdThumbsWrap" role="group" style="' + (gal.length > 1 ? '' : 'display:none;') + '"></div>';

    root.innerHTML =
      '<nav class="pd-breadcrumb" aria-label="Breadcrumb">' +
        '<a href="/">Home</a><span>/</span>' +
        '<a href="' + esc(catInfo.href) + '">' + esc(catInfo.label) + '</a><span>/</span>' +
        '<span aria-current="page" style="color:var(--sf-cocoa);">' + esc(p.name) + '</span>' +
      '</nav>' +
      '<div class="pd-grid">' +
        '<div>' +
          mediaHtml +
          includedHtml +
        '</div>' +
        '<div class="pd-info-card">' +
          '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<span class="sf-eyebrow" style="margin:0;">' + esc(attrs.series_name ? (attrs.series_name + ' Series') : catInfo.label) + '</span>' +
            (attrs.age_group ? '<span class="sf-stock-badge" style="position:static;border:1px solid #cce8d6;">' + esc(attrs.age_group) + '</span>' : '') +
            (p.badge ? '<span class="sf-stock-badge" style="position:static;border:1px solid #f5d88d;color:#b45309;">' + esc(p.badge) + '</span>' : '') +
            (minQty > 1 ? '<span class="sf-stock-badge" style="position:static;border:1px solid #f5d88d;color:#b45309;">MOQ: ' + minQty + ' sets</span>' : '') +
          '</div>' +
          '<h1 class="pd-title">' + esc(p.name) + '</h1>' +
          (attrs.learning_value ? '<p style="font-weight:800;color:var(--sf-cocoa);margin:0 0 8px;">' + esc((attrs.lesson_emoji || '✨') + ' ' + attrs.learning_value) + '</p>' : '') +
          '<p class="pd-desc" style="white-space:pre-line;">' + esc(p.description || p.short_description || '') + '</p>' +
          (highlights.length ? '<ul class="pd-features" style="margin:0 0 14px;">' + highlights.map(function (h) { return '<li><span style="color:var(--sf-green);">✔</span><span>' + esc(h) + '</span></li>'; }).join('') + '</ul>' : '') +
          (attrs.bulk_moq ? '<div style="margin:0 0 14px;background:#fff8e6;border:1.5px solid #f5d88d;border-radius:12px;padding:10px 12px;font-size:0.84rem;font-weight:700;color:#78350f;">🎉 Bulk / Custom Festive Gifting (MOQ: ' + Number(attrs.bulk_moq) + '): <a href="/enquiry" style="color:#9a3412;text-decoration:underline;">Send an Enquiry →</a></div>' : '') +
          '<div style="font-size:1.4rem;font-weight:900;color:var(--sf-green);margin-bottom:8px;">' + fmtINR(effPrice) +
            (hasDisc ? ' <s style="font-size:0.95rem;color:var(--sf-muted);font-weight:700;">' + fmtINR(p.base_price) + '</s>' : '') +
            (p.category_slug === 'return_gifts' ? ' <small style="font-size:0.8rem;color:var(--sf-muted);font-weight:700;">/ set</small>' : '') +
          '</div>' +
          '<form id="pdSimpleForm" class="pd-form-card" novalidate>' +
            '<h2 class="pd-form-title">Add to Cart</h2>' +
            '<div id="colErr" class="pd-alert-err" style="display:none;"></div>' +
            '<div class="pd-form-grid">' +
              '<div class="pd-field"><label for="colQty">Quantity' + (minQty > 1 ? ' (Min ' + minQty + ')' : '') + ' *</label><input id="colQty" type="number" min="' + minQty + '" max="500" value="' + minQty + '" class="pd-input" required /></div>' +
              (p.is_customizable ? '<div class="pd-field"><label for="colChildName">' + (p.category_slug === 'return_gifts' ? 'Birthday Child\'s Name / Tag' : 'Child\'s Name (optional)') + '</label><input id="colChildName" class="pd-input" maxlength="60" placeholder="Personalisation name" /></div>' : '') +
              (p.category_slug === 'return_gifts' && customOpts.length
                ? '<div class="pd-field pd-full"><label for="colTagOpt">Tag / Personalisation Option</label><select id="colTagOpt" class="pd-select">' + customOpts.map(function (o) { return '<option value="' + esc(o) + '">' + esc(o) + '</option>'; }).join('') + '</select></div>'
                : '') +
            '</div>' +
            '<div class="pd-price-box">' +
              '<div class="pd-price-row"><span>Unit Price</span><strong>' + fmtINR(effPrice) + '</strong></div>' +
              '<div class="pd-price-row"><span>Quantity</span><strong id="cpQty">' + minQty + '</strong></div>' +
              '<div class="pd-price-row pd-price-total"><span>Total</span><span id="cpTotal">' + fmtINR(effPrice * minQty) + '</span></div>' +
            '</div>' +
            '<button type="submit" class="sf-btn sf-btn-primary sf-btn-block">Add to Cart 🛒</button>' +
          '</form>' +
        '</div>' +
      '</div>';

    updateGalleryDom();
    bindBook3d();
    document.getElementById('colQty').addEventListener('input', function () {
      var q = Math.max(minQty, parseInt(this.value, 10) || minQty);
      document.getElementById('cpQty').textContent = String(q);
      document.getElementById('cpTotal').textContent = fmtINR(effPrice * q);
    });
    document.getElementById('pdSimpleForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      var err = document.getElementById('colErr');
      err.style.display = 'none';
      var q = parseInt(document.getElementById('colQty').value, 10);
      if (!Number.isInteger(q) || q < minQty || q > 500) {
        err.textContent = (Number.isInteger(q) && q > 500) ? 'Maximum order quantity is 500.' : ('Minimum order quantity is ' + minQty + '.');
        err.style.display = 'block';
        return;
      }
      var cnEl = document.getElementById('colChildName');
      var tagEl = document.getElementById('colTagOpt');
      var custom = {};
      if (tagEl && tagEl.value) custom.tag_option = tagEl.value;
      var chosenImg = (gal[0] && gal[0].url) || p.default_image_url || '';

      global.HBLCart.addItem({
        item_kind: p.category_slug,
        product_id: p.id,
        product_slug: p.slug,
        sub_type: attrs.sub_type || null,
        title: p.name,
        unit_price: effPrice,
        quantity: q,
        min_qty: minQty,
        image_url: chosenImg,
        selected_image_url: chosenImg,
        emoji: p.fallback_emoji || '🎁',
        child_name: (cnEl && cnEl.value.trim()) || null,
        product_type: (cnEl && cnEl.value.trim()) ? 'customized' : 'standard',
        customization_details: custom,
        needs_photo: false
      });
    });
  }

  function isNetworkError(err) {
    if (!err) return false;
    var msg = String(err.message || err.details || err || '');
    return /failed to fetch|networkerror|load failed|fetch failed|network request failed|timed out|err_network|err_internet/i.test(msg);
  }

  function renderLoadError(title, message, showBrowseLink) {
    state.product = null;
    state.ageGroups = [];
    state.variations = [];
    state.images = [];
    state.includedItems = [];
    root.innerHTML =
      '<div style="text-align:center;padding:64px 20px;" role="alert">' +
        '<h2>' + esc(title) + '</h2>' +
        '<p style="color:var(--sf-muted);">' + esc(message) + '</p>' +
        '<div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:16px;">' +
          '<button type="button" id="pdRetryBtn" class="sf-btn sf-btn-primary">Retry</button>' +
          (showBrowseLink ? '<a href="/products.html" class="sf-btn sf-btn-outline">Browse All Products</a>' : '') +
        '</div>' +
      '</div>';
    var retryBtn = document.getElementById('pdRetryBtn');
    if (retryBtn) {
      retryBtn.addEventListener('click', function () {
        retryBtn.disabled = true;
        retryBtn.textContent = 'Retrying…';
        init();
      });
    }
  }

  async function init() {
    var params = new URLSearchParams(global.location.search);
    var slug = params.get('slug') || params.get('id') || '';
    if (!slug) {
      state.product = null;
      root.innerHTML = '<div style="text-align:center;padding:64px 20px;"><h2>Product not specified</h2><a href="/products.html" class="sf-btn sf-btn-primary">Browse All Products</a></div>';
      return;
    }

    if (!global.HBLAuth || !global.HBLAuth.getClient()) {
      renderLoadError(
        'Could not load product details',
        'Unable to connect to our store service right now. Please try again.',
        true
      );
      return;
    }

    var res;
    try {
      res = await C.fetchProductBySlug(slug);
    } catch (err) {
      if (isNetworkError(err)) {
        renderLoadError(
          'Connection error',
          'Could not connect to load this product. Please check your internet connection and try again.',
          true
        );
      } else {
        renderLoadError(
          'Could not load product details',
          'We encountered a temporary server error while loading this product. Please try again.',
          true
        );
      }
      return;
    }

    if (!res || res.error) {
      var loadErr = res && res.error ? res.error : null;
      if (isNetworkError(loadErr)) {
        renderLoadError(
          'Connection error',
          'Could not connect to load this product. Please check your internet connection and try again.',
          true
        );
      } else {
        renderLoadError(
          'Could not load product details',
          'We encountered a temporary server error while loading this product. Please try again.',
          true
        );
      }
      return;
    }

    if (!res.data) {
      state.product = null;
      root.innerHTML = '<div style="text-align:center;padding:64px 20px;"><h2>Product not found</h2><p style="color:var(--sf-muted);">This item may be unavailable or hidden.</p><a href="/products.html" class="sf-btn sf-btn-primary">Browse All Products</a></div>';
      return;
    }

    var p = res.data;
    if (typeof p !== 'object' || !p.id || !p.slug || !p.name) {
      renderLoadError(
        'Could not load product details',
        'Received invalid product data from the server. Please try again.',
        true
      );
      return;
    }

    state.product = p;
    state.ageGroups = (p.product_age_groups || []).filter(function (a) { return a.is_active !== false; }).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
    state.variations = (p.product_variations || []).filter(function (v) { return v.is_active !== false; }).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
    state.images = (p.product_images || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });
    state.includedItems = (p.product_included_items || []).sort(function (a, b) { return (a.sort_order || 0) - (b.sort_order || 0); });

    document.title = p.name + ' — HoneyBee Learning';
    if (global.HBLTracker) {
      global.HBLTracker.track('product_view', {
        productId: p.slug,
        productName: p.name,
        productCategory: p.category_slug,
        dedupeKey: 'pv_prod_' + p.slug
      });
    }
    var pSubType = (p.attributes || {}).sub_type || '';
    if (p.category_slug === 'theme_books') renderThemeProduct();
    else if (p.category_slug === 'divine_stories' && pSubType !== 'devotional_special' && pSubType !== 'devotional_combo') renderDivineProduct();
    else renderSimpleProduct();

    if (global.HBLRecommendations && global.HBLRecommendations.render) {
      global.HBLRecommendations.render({ slug: p.slug, categorySlug: p.category_slug, limit: 6 });
    }
    if (global.HBLExtras && global.HBLExtras.init) {
      var minP = p.category_slug === 'theme_books' && C.themeMinPrice ? C.themeMinPrice(p) : C.effectivePrice(p.base_price, p.discount_price);
      global.HBLExtras.init({
        slug: p.slug,
        name: p.name,
        categorySlug: p.category_slug,
        price: minP,
        imageUrl: p.default_thumbnail_url || p.default_image_url || ''
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
