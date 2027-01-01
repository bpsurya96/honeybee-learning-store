/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Unified Cart Drawer & Full Cart Page
   • Works across ALL products: Themes (Paper / Reusable),
     Divine Stories, Ocean Kits & Birthday Return Gifts.
   • Dedicated /cart.html page with Apply Coupon & Bee Points
     lookup/redemption (server-side verified via Supabase RPCs).
   • Stores cart metadata in localStorage; keeps raw child photo
     Files strictly in-memory (Option A: attached directly as
     multipart/form-data to FormSubmit right AFTER Supabase saves
     the order — email failure never loses a saved order!).
   • No login barrier & no online payment required.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var CART_KEY = 'hbl_v3_cart';
  var MOB_KEY = 'hbl_saved_mobile';
  var ADDR_KEY = 'hbl_saved_address';
  var FORMSUBMIT_URL = 'https://formsubmit.co/ajax/support@honeybeelearning.co.in';
  var MAX_PHOTO_BYTES = 5 * 1024 * 1024;
  var ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var PT_VALUE_INR = 0.45; // Matches 100 Bee Points = ₹45

  var _pendingFiles = {}; // cart_key -> File (hydrated from IndexedDB across page navigations)
  var _photosHydrating = null;
  var _ready = false;
  var _submitting = false;
  var _idempotencyKey = makeIdemKey();

  /* ─── IndexedDB Persistence for Cart Child Photos (survives MPA navigation & refresh) ─── */
  var PHOTO_DB_NAME = 'hbl_cart_photos_v1';
  var PHOTO_STORE = 'files';
  var _photoDbPromise = null;

  function openPhotoDb() {
    if (_photoDbPromise) return _photoDbPromise;
    if (!global.indexedDB) return Promise.resolve(null);
    _photoDbPromise = new Promise(function (resolve) {
      try {
        var req = global.indexedDB.open(PHOTO_DB_NAME, 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains(PHOTO_STORE)) {
            db.createObjectStore(PHOTO_STORE);
          }
        };
        req.onsuccess = function () { resolve(req.result); };
        req.onerror = function () { _photoDbPromise = null; resolve(null); };
        req.onblocked = function () { _photoDbPromise = null; resolve(null); };
      } catch (_) {
        _photoDbPromise = null;
        resolve(null);
      }
    });
    return _photoDbPromise;
  }

  function idbPutPhoto(cartKey, file) {
    if (!cartKey || !file) return Promise.resolve(false);
    return openPhotoDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(PHOTO_STORE, 'readwrite');
          tx.objectStore(PHOTO_STORE).put({
            name: file.name || 'child-photo.jpg',
            type: file.type || 'image/jpeg',
            lastModified: file.lastModified || Date.now(),
            blob: file
          }, cartKey);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function idbDeletePhoto(cartKey) {
    if (!cartKey) return Promise.resolve(false);
    return openPhotoDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(PHOTO_STORE, 'readwrite');
          tx.objectStore(PHOTO_STORE).delete(cartKey);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function idbClearPhotos() {
    return openPhotoDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(PHOTO_STORE, 'readwrite');
          tx.objectStore(PHOTO_STORE).clear();
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  function idbLoadPhoto(cartKey) {
    if (!cartKey) return Promise.resolve(null);
    return openPhotoDb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction(PHOTO_STORE, 'readonly');
          var req = tx.objectStore(PHOTO_STORE).get(cartKey);
          req.onsuccess = function () {
            var rec = req.result;
            if (!rec || !rec.blob) { resolve(null); return; }
            try {
              var f = new File([rec.blob], rec.name || 'child-photo.jpg', {
                type: rec.type || rec.blob.type || 'image/jpeg',
                lastModified: rec.lastModified || Date.now()
              });
              resolve(f);
            } catch (_) {
              // Fallback for older browsers without File constructor
              rec.blob.name = rec.name || 'child-photo.jpg';
              resolve(rec.blob);
            }
          };
          req.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    });
  }

  function hydratePendingPhotos() {
    var items = loadCart();
    var keys = items
      .filter(function (it) { return it && it.cart_key && (it.needs_photo || it.photo_optional) && !_pendingFiles[it.cart_key]; })
      .map(function (it) { return it.cart_key; });
    if (!keys.length) return Promise.resolve(false);
    var p = Promise.all(keys.map(function (k) {
      return idbLoadPhoto(k).then(function (file) {
        if (file) { _pendingFiles[k] = file; return true; }
        return false;
      });
    })).then(function (flags) {
      if (flags.some(Boolean)) {
        renderAll();
        return true;
      }
      return false;
    });
    _photosHydrating = p;
    return p;
  }

  // Combo / bundle pricing rules loaded dynamically from public.bundle_pricing_rules
  var _bundleRules = [];
  var NON_STORY_DIVINE_SLUGS = { 'murugan-calendar-2027': 1, 'om-saravana-bhava-48-days': 1, 'murugan-combo-parents': 1, 'murugan-combo-family': 1 };

  function isQualifyingDivineStory(it) {
    if (!it) return false;
    var kind = String(it.item_kind || '');
    if (kind !== 'divine_stories' && kind !== 'divine_story') return false;
    var st = String(it.sub_type || '');
    if (st === 'devotional_special' || st === 'devotional_combo') return false;
    var slug = String(it.product_slug || it.legacy_item_id || '');
    if (NON_STORY_DIVINE_SLUGS[slug]) return false;
    return true;
  }

  function computeComboForGroup(rules, categorySlug, editionType, totalQty, regularSubtotal) {
    var rem = Math.max(0, parseInt(totalQty, 10) || 0);
    if (rem < 2 || regularSubtotal <= 0 || !Array.isArray(rules) || !rules.length) {
      return { discount: 0, parts: [], nextRule: null };
    }
    var avgUnit = regularSubtotal / rem;
    var matching = rules
      .filter(function (r) {
        return r.is_active !== false && r.category_slug === categorySlug && (r.edition_type === editionType || r.edition_type === 'any');
      })
      .sort(function (a, b) {
        return (Number(b.min_qty) - Number(a.min_qty)) || (Number(a.combo_price) - Number(b.combo_price));
      });

    var nextRule = null;
    matching.slice().sort(function (a, b) { return Number(a.min_qty) - Number(b.min_qty); }).forEach(function (r) {
      if (!nextRule && Number(r.min_qty) > totalQty) nextRule = r;
    });

    // Exact bounded DP so multi-pack combos always yield the lowest payable total (matches SQL).
    // For quantities > 500, peel multiples of the lowest unit-cost rule first so the DP
    // remainder stays <= 500 and never under-prices items beyond 500 (QA-Audit V2 BUG-001).
    var DP_CAP = 500;
    var DP_TARGET = 400;
    var basePacks = 0;
    var baseTotal = 0;
    var baseLabel = null;
    var dpQty = rem;
    var usable = matching.filter(function (r) { return Number(r.min_qty) >= 2 && Number(r.min_qty) <= rem; });
    if (!usable.length) {
      return { discount: 0, parts: [], nextRule: nextRule };
    }
    if (dpQty > DP_CAP) {
      var bestRule = null;
      var bestUnit = avgUnit;
      for (var bi = 0; bi < usable.length; bi++) {
        var br = usable[bi];
        var brq = Number(br.min_qty);
        var bUnit = Number(br.combo_price || 0) / brq;
        if (bUnit < bestUnit - 1e-9 || (bestRule && Math.abs(bUnit - bestUnit) <= 1e-9 && brq > Number(bestRule.min_qty))) {
          bestUnit = bUnit;
          bestRule = br;
        }
      }
      if (!bestRule) {
        return { discount: 0, parts: [], nextRule: nextRule };
      }
      var brQty = Number(bestRule.min_qty);
      basePacks = Math.max(0, Math.floor((dpQty - DP_TARGET) / brQty));
      while ((dpQty - basePacks * brQty) > DP_CAP) basePacks++;
      baseTotal = basePacks * Number(bestRule.combo_price || 0);
      baseLabel = bestRule.label;
      dpQty -= basePacks * brQty;
    }
    var dpUsable = usable.filter(function (r) { return Number(r.min_qty) <= dpQty; });
    var dp = new Array(dpQty + 1);
    var choiceQty = new Array(dpQty + 1);
    var choiceLabel = new Array(dpQty + 1);
    dp[0] = 0; choiceQty[0] = 0; choiceLabel[0] = null;
    for (var q = 1; q <= dpQty; q++) {
      dp[q] = dp[q - 1] + avgUnit;
      choiceQty[q] = 1;
      choiceLabel[q] = null;
      for (var i = 0; i < dpUsable.length; i++) {
        var rule = dpUsable[i];
        var rq = Number(rule.min_qty);
        if (rq <= q) {
          var cand = dp[q - rq] + Number(rule.combo_price || 0);
          if (cand < dp[q] - 1e-9) {
            dp[q] = cand;
            choiceQty[q] = rq;
            choiceLabel[q] = rule.label;
          }
        }
      }
    }
    var bestTotal = baseTotal + dp[dpQty];
    var discount = Math.max(0, Math.round((regularSubtotal - bestTotal) * 100) / 100);
    var counts = {};
    if (discount > 0) {
      if (basePacks > 0 && baseLabel) counts[baseLabel] = basePacks;
      var cur = dpQty;
      while (cur > 0) {
        var lbl = choiceLabel[cur];
        if (lbl) counts[lbl] = (counts[lbl] || 0) + 1;
        cur -= choiceQty[cur];
      }
    }
    var parts = Object.keys(counts).sort().reverse().map(function (k) { return counts[k] + '× ' + k; });
    return { discount: Math.min(regularSubtotal, discount), parts: parts, nextRule: nextRule };
  }

  function computeDivineComboDiscount(items) {
    var stdQty = 0, stdSub = 0, custQty = 0, custSub = 0;
    (items || []).forEach(function (it) {
      if (!isQualifyingDivineStory(it)) return;
      var q = Number(it.quantity) || 1;
      var sub = (Number(it.unit_price) || 0) * q;
      if (it.product_type === 'customized') { custQty += q; custSub += sub; }
      else { stdQty += q; stdSub += sub; }
    });
    var stdRes = computeComboForGroup(_bundleRules, 'divine_stories', 'standard', stdQty, stdSub);
    var custRes = computeComboForGroup(_bundleRules, 'divine_stories', 'customized', custQty, custSub);
    var totalDisc = Math.round((stdRes.discount + custRes.discount) * 100) / 100;
    var parts = stdRes.parts.concat(custRes.parts);
    var hint = '';
    if (stdQty > 0 && stdRes.nextRule) {
      var sn = Number(stdRes.nextRule.min_qty) - stdQty;
      hint = 'Add ' + sn + ' more Standard Divine Story' + (sn === 1 ? '' : ' books') + ' for ' + stdRes.nextRule.label + (stdRes.nextRule.savings_hint ? (' (save ₹' + Number(stdRes.nextRule.savings_hint) + ')') : '') + '!';
    } else if (custQty > 0 && custRes.nextRule) {
      var cn = Number(custRes.nextRule.min_qty) - custQty;
      hint = 'Add ' + cn + ' more Customized Divine Story' + (cn === 1 ? '' : ' books') + ' for ' + custRes.nextRule.label + (custRes.nextRule.savings_hint ? (' (save ₹' + Number(custRes.nextRule.savings_hint) + ')') : '') + '!';
    }
    return { discount: totalDisc, summary: parts.join(' + '), hint: hint };
  }

  async function loadBundleRules() {
    var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (!client) return;
    try {
      var res = await client.from('bundle_pricing_rules').select('*').eq('is_active', true).order('min_qty', { ascending: true });
      if (!res.error && Array.isArray(res.data)) {
        _bundleRules = res.data;
        if (_coupon && _coupon.code) {
          revalidateCoupon(true);
        } else {
          renderAll();
        }
      }
    } catch (_) { }
  }

  // Coupon & Bee Points state (shared across full cart page)
  var _coupon = null;      // { code, description, discount_type, discount_value, discount_amount }
  var _couponMsg = '';
  var _couponErr = false;
  var _couponInput = '';

  var _bpUser = null;      // signed-in Google user (required to redeem Bee Points)
  var _bpMobile = '';      // read-only mobile auto-fetched from Profile / Bee Points
  var _bpLoading = false;
  var _bpCustomer = null;  // { name, mobile, points, total_orders, total_spent }
  var _bpMsg = '';
  var _bpErr = false;
  var _redeemPts = 0;

  // Preserve customer form fields across re-renders
  var _formDraft = { name: '', phone: '', email: '', address: '', notes: '', remindConsent: false };
  var _dirtyFields = { name: false, phone: false, address: false };
  var _cartSessionKey = 'cart-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  try {
    var existingSk = global.sessionStorage.getItem('hbl_cart_sess_key');
    if (existingSk) _cartSessionKey = existingSk;
    else global.sessionStorage.setItem('hbl_cart_sess_key', _cartSessionKey);
  } catch (_) { }

  function syncAbandonedCart(convertedOrderNumber) {
    try {
      var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
      if (!client) return;
      var items = loadCart();
      var snap = items.map(function (it) {
        return { title: it.title, quantity: it.quantity, unit_price: it.unit_price, item_kind: it.item_kind };
      });
      var consent = Boolean(_formDraft.remindConsent);
      client.rpc('upsert_abandoned_cart', {
        p_session_key: _cartSessionKey,
        p_items: snap,
        p_cart_value: subtotalAmount(items),
        p_customer_name: consent ? (_formDraft.name || null) : null,
        p_customer_email: consent ? (_formDraft.email || null) : null,
        p_customer_phone: consent ? (_formDraft.phone || null) : null,
        p_consent: consent,
        p_converted_order_number: convertedOrderNumber || null
      }).catch(function () { });
    } catch (_) { }
  }

  function makeIdemKey() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return 'cart-' + global.crypto.randomUUID();
    }
    return 'cart-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
  }

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

  function cleanMobile(raw) {
    var d = String(raw || '').replace(/[^0-9]/g, '');
    if (d.length === 14 && d.indexOf('0091') === 0) d = d.slice(4);
    else if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
    else if (d.length === 11 && d.indexOf('0') === 0) d = d.slice(1);
    return d.slice(0, 10);
  }

  function loadSavedMobile() {
    try { return cleanMobile(global.localStorage.getItem(MOB_KEY) || ''); } catch (_) { return ''; }
  }

  function saveMobile(m) {
    var cm = cleanMobile(m);
    if (cm.length === 10) {
      try { global.localStorage.setItem(MOB_KEY, cm); } catch (_) { }
    }
  }

  function loadCart() {
    try {
      var raw = global.localStorage.getItem(CART_KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
      return [];
    }
  }

  function saveCart(items) {
    try {
      global.localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch (_) { }
    updateBadge(items);
  }

  function totalCount(items) {
    return items.reduce(function (s, it) { return s + (Number(it.quantity) || 1); }, 0);
  }

  function subtotalAmount(items) {
    return items.reduce(function (s, it) { return s + (Number(it.unit_price) || 0) * (Number(it.quantity) || 1); }, 0);
  }

  function computeTotals(items) {
    var sub = subtotalAmount(items);
    var combo = computeDivineComboDiscount(items);
    var comboDisc = Math.min(sub, Number(combo.discount || 0));
    var afterCombo = Math.max(0, sub - comboDisc);
    var couponDisc = 0;
    if (_coupon && _coupon.code) {
      couponDisc = Math.min(afterCombo, Number(_coupon.discount_amount || 0));
    }
    var afterCoupon = Math.max(0, afterCombo - couponDisc);
    var maxPtsByBalance = _bpCustomer ? Math.max(0, parseInt(_bpCustomer.points, 10) || 0) : 0;
    var maxPtsByOrder = Math.floor(afterCoupon / PT_VALUE_INR);
    var maxUsablePts = Math.min(maxPtsByBalance, maxPtsByOrder);
    var usedPts = Math.max(0, Math.min(parseInt(_redeemPts, 10) || 0, maxUsablePts));
    var ptsDisc = Math.min(afterCoupon, Math.round(usedPts * PT_VALUE_INR * 100) / 100);
    var grandTotal = Math.max(0, Math.round((afterCombo - couponDisc - ptsDisc) * 100) / 100);
    return {
      subtotal: sub,
      comboDisc: comboDisc,
      comboSummary: combo.summary,
      comboHint: combo.hint,
      afterCombo: afterCombo,
      couponDisc: couponDisc,
      maxUsablePts: maxUsablePts,
      usedPts: usedPts,
      ptsDisc: ptsDisc,
      total: grandTotal
    };
  }

  function updateBadge(items) {
    items = items || loadCart();
    var cnt = totalCount(items);
    var el = document.getElementById('hbCartCount');
    if (el) el.textContent = String(cnt);
    var mEl = document.getElementById('hbMobileCartCount');
    if (mEl) mEl.textContent = String(cnt);
  }

  function makeCartKey(item) {
    // QA-Audit V2 BUG-028: Include canonicalized customization_details so distinct tag_options never merge
    var custKey = '';
    if (item.customization_details && typeof item.customization_details === 'object') {
      var keys = Object.keys(item.customization_details).sort();
      var parts = [];
      for (var i = 0; i < keys.length; i++) {
        var v = item.customization_details[keys[i]];
        if (v === null || v === undefined || v === '' || v === false) continue;
        parts.push(keys[i] + '=' + (Array.isArray(v) ? v.join(',') : (typeof v === 'object' ? JSON.stringify(v) : String(v))));
      }
      custKey = parts.join('&');
    }
    if (item.item_kind === 'theme' || item.item_kind === 'theme_books') {
      return ['theme_books', item.product_slug || item.theme_slug, item.material || 'paper', item.age_group_slug || item.age_band || '', item.product_type || 'standard', item.child_name || '', item.photo_token || '', custKey].join(':');
    }
    return [item.item_kind, item.product_slug || item.legacy_item_id || item.product_id, item.product_type || 'standard', item.child_name || '', item.photo_token || '', custKey].join(':');
  }

  function addItem(item, photoFile, opts) {
    opts = opts || {};
    var items = loadCart();
    // QA-Audit V2 BUG-029: Honor caller-supplied DB min_qty (defaulting return gifts to 10, others to 1)
    var defaultMin = (item.item_kind === 'return_gift' || item.item_kind === 'return_gifts') ? 10 : 1;
    var parsedMin = parseInt(item.min_qty, 10);
    var minQty = (Number.isFinite(parsedMin) && parsedMin >= 1) ? parsedMin : defaultMin;
    item.quantity = Math.max(minQty, parseInt(item.quantity, 10) || minQty);
    item.min_qty = minQty;
    item.cart_key = item.cart_key || makeCartKey(item);
    item.photo_optional = Boolean(item.photo_optional);
    item.needs_photo = !item.photo_optional && Boolean(item.needs_photo || ((item.item_kind === 'theme' || item.item_kind === 'theme_books') && item.product_type === 'customized'));

    var existingIdx = items.findIndex(function (x) { return x.cart_key === item.cart_key; });
    if (existingIdx !== -1 && !photoFile && !item.needs_photo && !item.photo_token) {
      items[existingIdx].quantity = Math.min(500, items[existingIdx].quantity + item.quantity);
    } else {
      items.push(item);
    }

    if (photoFile) {
      _pendingFiles[item.cart_key] = photoFile;
      idbPutPhoto(item.cart_key, photoFile).then(function (ok) {
        if (!ok) {
          try {
            var warn = global.document && global.document.getElementById('hbcPhotoWarn');
            if (!warn && global.document) {
              alert('Notice: Your browser could not save this child photo for refresh persistence. Please keep this tab open or re-select the photo in your Cart before placing the order.');
            }
          } catch (_) { }
        }
      });
    }

    _idempotencyKey = makeIdemKey();
    saveCart(items);
    if (_coupon && _coupon.code) revalidateCoupon(true);
    if (global.HBLTracker) {
      global.HBLTracker.track('add_to_cart', {
        productId: item.theme_slug || item.product_slug || item.legacy_item_id,
        productName: item.title,
        productCategory: item.item_kind,
        metadata: { action: 'add', item_kind: item.item_kind, material: item.material || undefined, product_type: item.product_type || undefined, quantity: item.quantity }
      });
    }
    renderPage();
    if (!opts.skipOpen) openDrawer();
  }

  function removeItem(key) {
    var removed = loadCart().find(function (x) { return x.cart_key === key; });
    delete _pendingFiles[key];
    idbDeletePhoto(key);
    saveCart(loadCart().filter(function (x) { return x.cart_key !== key; }));
    _idempotencyKey = makeIdemKey();
    if (removed && global.HBLTracker) {
      global.HBLTracker.track('remove_from_cart', {
        productId: removed.theme_slug || removed.product_slug || removed.legacy_item_id,
        productName: removed.title,
        productCategory: removed.item_kind
      });
    }
    if (_coupon && _coupon.code) revalidateCoupon(true);
    renderAll();
  }

  function changeQty(key, delta) {
    var items = loadCart();
    var it = items.find(function (x) { return x.cart_key === key; });
    if (!it) return;
    var minQ = it.min_qty || ((it.item_kind === 'return_gift' || it.item_kind === 'return_gifts') ? 10 : 1);
    var next = (parseInt(it.quantity, 10) || minQ) + delta;
    if (next < minQ || next > 500) return;
    it.quantity = next;
    _idempotencyKey = makeIdemKey();
    saveCart(items);
    if (_coupon && _coupon.code) revalidateCoupon(true);
    renderAll();
  }

  function renderAll() {
    renderDrawer();
    renderPage();
  }

  function itemRowHtml(it) {
    var tags = [];
    if (it.material) tags.push(it.material === 'reusable' ? 'Reusable' : (it.material === 'paper' ? 'Paper' : it.material));
    if (it.age_label) tags.push(it.age_label);
    else if (it.age_band) tags.push(String(it.age_band).replace('-', '–') + ' yrs');
    if (it.product_type) tags.push(it.product_type === 'customized' ? 'Customized' : 'Standard');
    if (it.min_qty && it.min_qty > 1) tags.push('MOQ ' + it.min_qty);

    var customHtml = '';
    if (it.child_name) {
      customHtml += '<div class="hbc-meta-cust">Child Name: <strong>' + esc(it.child_name) + '</strong></div>';
    }
    if (it.needs_photo) {
      var f = _pendingFiles[it.cart_key];
      customHtml += f
        ? '<div class="hbc-photo-ok">📎 Photo attached: ' + esc(f.name) + ' · <label class="hbc-reselect">Change<input type="file" accept="image/jpeg,image/png,image/webp" data-rephoto="' + esc(it.cart_key) + '" hidden /></label></div>'
        : '<div class="hbc-photo-miss">⚠ Photo missing (re-select before placing order): <label class="hbc-reselect">Choose Photo<input type="file" accept="image/jpeg,image/png,image/webp" data-rephoto="' + esc(it.cart_key) + '" hidden /></label></div>';
    } else if (it.photo_optional) {
      var fo = _pendingFiles[it.cart_key];
      customHtml += fo
        ? '<div class="hbc-photo-ok">📎 Photo attached: ' + esc(fo.name) + ' · <label class="hbc-reselect">Change<input type="file" accept="image/jpeg,image/png,image/webp" data-rephoto="' + esc(it.cart_key) + '" hidden /></label></div>'
        : '<div class="hbc-item-meta">Photo: Optional (not added) · <label class="hbc-reselect">Add Photo<input type="file" accept="image/jpeg,image/png,image/webp" data-rephoto="' + esc(it.cart_key) + '" hidden /></label></div>';
    }
    if (it.customization_details && it.customization_details.custom_summary) {
      customHtml += '<div class="hbc-item-meta" style="color:#9a3412;">' + esc(it.customization_details.custom_summary) + '</div>';
    }
    if (it.customization_details && Number(it.customization_details.estimated_addon_charges || 0) > 0) {
      customHtml += '<div class="hbc-item-meta" style="color:#b45309;font-weight:800;">Est. customisation add-ons: +' + fmtINR(it.customization_details.estimated_addon_charges) + ' (confirmed before payment)</div>';
    }
    if (it.customization_details && it.customization_details.note) {
      customHtml += '<div class="hbc-item-meta">Note: ' + esc(it.customization_details.note) + '</div>';
    }
    if (it.customization_details && it.customization_details.tag_option) {
      customHtml += '<div class="hbc-item-meta">Tag: ' + esc(it.customization_details.tag_option) + '</div>';
    }
    if (it.customization_details && it.customization_details.party_date) {
      customHtml += '<div class="hbc-item-meta">Party Date: ' + esc(it.customization_details.party_date) + '</div>';
    }

    var isPortraitThumb = it.item_kind === 'divine_stories' || it.item_kind === 'divine_story';
    var isContainThumb = isPortraitThumb || it.item_kind === 'return_gifts' || it.item_kind === 'return_gift';
    var thumbCls = 'hbc-thumb' + (isPortraitThumb ? ' hbc-thumb-contain' : (isContainThumb ? ' hbc-thumb-square-contain' : ''));
    var thumbUrl = it.image_url
      ? ((global.HBLCatalog && global.HBLCatalog.resolveAssetUrl)
        ? global.HBLCatalog.resolveAssetUrl(it.image_url)
        : (it.image_url.startsWith('http') || it.image_url.startsWith('/') ? it.image_url : basePath() + '/' + it.image_url))
      : '';
    var thumb = thumbUrl
      ? '<img class="' + thumbCls + '" src="' + esc(thumbUrl) + '" alt="" onerror="this.onerror=null;this.src=\'' + basePath() + '/images/logo/logo.png\'" />'
      : '<div class="hbc-thumb hbc-thumb-emoji">' + esc(it.emoji || '🎁') + '</div>';

    return '<div class="hbc-item">' +
      thumb +
      '<div class="hbc-item-info">' +
      '<div class="hbc-item-top">' +
      '<div class="hbc-item-title">' + esc(it.title) + '</div>' +
      '<button type="button" class="hbc-rem" data-rem="' + esc(it.cart_key) + '" aria-label="Remove item">✕</button>' +
      '</div>' +
      '<div class="hbc-item-meta">' + esc(tags.join(' · ') || 'HoneyBee Learning') + '</div>' +
      customHtml +
      '<div class="hbc-item-bottom">' +
      '<div class="hbc-qty">' +
      '<button type="button" data-dec="' + esc(it.cart_key) + '" aria-label="Decrease">−</button>' +
      '<span>' + it.quantity + '</span>' +
      '<button type="button" data-inc="' + esc(it.cart_key) + '" aria-label="Increase">+</button>' +
      '</div>' +
      '<strong>' + fmtINR(Number(it.unit_price) * Number(it.quantity)) + '</strong>' +
      '</div>' +
      '</div>' +
      '</div>';
  }

  function bindItemControls(root) {
    if (!root) return;
    root.querySelectorAll('[data-rem]').forEach(function (b) { b.onclick = function () { removeItem(b.getAttribute('data-rem')); }; });
    root.querySelectorAll('[data-dec]').forEach(function (b) { b.onclick = function () { changeQty(b.getAttribute('data-dec'), -1); }; });
    root.querySelectorAll('[data-inc]').forEach(function (b) { b.onclick = function () { changeQty(b.getAttribute('data-inc'), 1); }; });
    root.querySelectorAll('[data-rephoto]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        var file = inp.files && inp.files[0];
        if (!file) return;
        if (ALLOWED_TYPES.indexOf(file.type) === -1 || file.size > MAX_PHOTO_BYTES) {
          inp.value = '';
          alert('Please select a JPEG, PNG, or WebP image under 5 MB.');
          return;
        }
        var reKey = inp.getAttribute('data-rephoto');
        _pendingFiles[reKey] = file;
        idbPutPhoto(reKey, file).then(function (ok) {
          if (!ok) {
            alert('Notice: Your browser could not persist this photo across page refreshes. Please keep this tab open while placing your order.');
          }
        });
        renderAll();
      });
    });
  }

  function captureDraftFromPage() {
    var n = document.getElementById('hbcPageName');
    var p = document.getElementById('hbcPagePhone');
    var e = document.getElementById('hbcPageEmail');
    var ad = document.getElementById('hbcPageAddress');
    var nt = document.getElementById('hbcPageNotes');
    var rc = document.getElementById('hbcRemindConsent');
    var cp = document.getElementById('hbcCouponInput');
    if (n) _formDraft.name = n.value;
    if (p) _formDraft.phone = p.value;
    if (_bpUser && _bpUser.email) _formDraft.email = _bpUser.email;
    else if (e) _formDraft.email = e.value;
    if (ad) _formDraft.address = ad.value;
    if (nt) _formDraft.notes = nt.value;
    if (rc) _formDraft.remindConsent = Boolean(rc.checked);
    if (cp) _couponInput = cp.value;
  }

  function normalizeItemKind(rawKind) {
    var k = String(rawKind || '').trim().toLowerCase();
    if (k === 'theme' || k === 'theme_book') return 'theme_books';
    if (k === 'divine_story') return 'divine_stories';
    if (k === 'ocean_kit') return 'ocean_kits';
    if (k === 'return_gift') return 'return_gifts';
    if (k === 'chart') return 'charts';
    return k;
  }

  function couponScopeSubtotal(couponData, items) {
    var sub = subtotalAmount(items);
    var comboInfo = computeDivineComboDiscount(items);
    var afterCombo = Math.max(0, sub - comboInfo.discount);
    if (!couponData) return { ok: false, message: 'Invalid coupon.', subtotal: 0 };
    var catScope = normalizeItemKind(couponData.category_slug);
    var prodScope = String(couponData.product_id || '').trim().toLowerCase();
    if (!catScope && !prodScope) {
      return { ok: true, message: '', subtotal: afterCombo };
    }
    var matching = (items || []).filter(function (it) {
      var k = normalizeItemKind(it.item_kind);
      var p = String(it.product_id || '').trim().toLowerCase();
      return (!catScope || k === catScope) && (!prodScope || p === prodScope);
    });
    if (!matching.length) {
      if (catScope && !prodScope) {
        return { ok: false, message: 'Coupon ' + (couponData.code || '') + ' applies only to ' + catScope.replace(/_/g, ' ') + '.', subtotal: 0 };
      }
      return { ok: false, message: 'Coupon ' + (couponData.code || '') + ' does not apply to the items in your cart.', subtotal: 0 };
    }
    var rawQual = subtotalAmount(matching);
    // Deduct exact combo savings for qualifying divine stories inside the matching subset
    var qualCombo = computeDivineComboDiscount(matching).discount;
    var qualNet = Math.max(0, Math.min(afterCombo, Math.round((rawQual - qualCombo) * 100) / 100));
    return { ok: true, message: '', subtotal: qualNet };
  }

  function couponMatchesCart(couponData, items) {
    return couponScopeSubtotal(couponData, items);
  }

  var _couponReqSeq = 0;

  async function applyCoupon(codeRaw) {
    var seq = ++_couponReqSeq;
    var code = String(codeRaw || '').trim().toUpperCase();
    _couponInput = code;
    if (!code) {
      _coupon = null; _couponMsg = 'Please enter a coupon code.'; _couponErr = true;
      renderPage(); return;
    }
    var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (!client) {
      _couponMsg = 'Coupon service temporarily unavailable.'; _couponErr = true;
      renderPage(); return;
    }
    var items = loadCart();
    var sub = subtotalAmount(items);
    var afterCombo = Math.max(0, sub - computeDivineComboDiscount(items).discount);
    var res = await client.rpc('validate_coupon', { p_code: code, p_subtotal: afterCombo });
    if (seq !== _couponReqSeq) return;
    if (res.error || !res.data || !res.data.valid) {
      _coupon = null;
      _couponMsg = (res.data && res.data.message) || (res.error && res.error.message) || 'Invalid coupon code.';
      _couponErr = true;
    } else {
      var scopeChk = couponScopeSubtotal(res.data, items);
      if (!scopeChk.ok) {
        _coupon = null;
        _couponMsg = scopeChk.message;
        _couponErr = true;
      } else if (scopeChk.subtotal < afterCombo - 0.005) {
        // Re-validate scoped coupon against qualifying subtotal only (BUG-004)
        var scopedRes = await client.rpc('validate_coupon', { p_code: code, p_subtotal: scopeChk.subtotal });
        if (seq !== _couponReqSeq) return;
        if (scopedRes.error || !scopedRes.data || !scopedRes.data.valid) {
          _coupon = null;
          _couponMsg = (scopedRes.data && scopedRes.data.message) || 'Coupon does not meet minimum order on qualifying items.';
          _couponErr = true;
        } else {
          _coupon = scopedRes.data;
          _couponMsg = 'Coupon ' + scopedRes.data.code + ' applied — saving ' + fmtINR(scopedRes.data.discount_amount) + '!';
          _couponErr = false;
          _idempotencyKey = makeIdemKey();
        }
      } else {
        _coupon = res.data;
        _couponMsg = 'Coupon ' + res.data.code + ' applied — saving ' + fmtINR(res.data.discount_amount) + '!';
        _couponErr = false;
        _idempotencyKey = makeIdemKey();
      }
    }
    renderPage();
  }

  async function revalidateCoupon(silent) {
    if (!_coupon || !_coupon.code) return;
    var seq = ++_couponReqSeq;
    var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (!client) return;
    var items = loadCart();
    var scopeChk = couponScopeSubtotal(_coupon, items);
    if (!scopeChk.ok) {
      _coupon = null;
      _couponMsg = silent ? scopeChk.message : '';
      _couponErr = true;
      renderPage();
      return;
    }
    var res = await client.rpc('validate_coupon', { p_code: _coupon.code, p_subtotal: scopeChk.subtotal });
    if (seq !== _couponReqSeq) return;
    if (res.error || !res.data || !res.data.valid) {
      _coupon = null;
      _couponMsg = silent ? ((res.data && res.data.message) || 'Coupon removed — cart subtotal changed.') : '';
      _couponErr = true;
    } else {
      _coupon = res.data;
      _couponMsg = 'Coupon ' + res.data.code + ' applied — saving ' + fmtINR(res.data.discount_amount) + '!';
      _couponErr = false;
    }
    renderPage();
  }

  async function loadMyVerifiedBeePoints(silent) {
    var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (!client || !_bpUser) {
      _bpCustomer = null;
      _redeemPts = 0;
      return;
    }
    _bpLoading = true;
    if (!silent) renderPage();
    try {
      // 1. Auto-fetch saved profile (mobile, name, billing address) from Supabase (synced with Admin CRM)
      try {
        var pr = await client.rpc('get_my_profile');
        if (!pr.error && Array.isArray(pr.data)) {
          var prow = pr.data[0] || {};
          var prevSaved = loadSavedMobile();
          var srvMob = prow.mobile ? cleanMobile(prow.mobile) : '';
          _bpMobile = srvMob;
          if (srvMob) {
            saveMobile(srvMob);
            if (!_dirtyFields.phone && (!_formDraft.phone || _formDraft.phone === prevSaved)) _formDraft.phone = srvMob;
          } else {
            try { global.localStorage.removeItem(MOB_KEY); } catch (_) { }
            if (!_dirtyFields.phone && _formDraft.phone === prevSaved) _formDraft.phone = '';
          }
          if (prow.full_name && !_dirtyFields.name) {
            _formDraft.name = String(prow.full_name).trim();
          }
          var srvAddr = prow.address ? String(prow.address).trim() : '';
          if (srvAddr) {
            try { global.localStorage.setItem(ADDR_KEY, srvAddr); } catch (_) { }
            if (!_dirtyFields.address) _formDraft.address = srvAddr;
          } else {
            try { global.localStorage.removeItem(ADDR_KEY); } catch (_) { }
            if (!_dirtyFields.address) _formDraft.address = '';
          }
        }
      } catch (_) { }

      // 2. Load verified Bee Points account linked to the signed-in Google account
      var res = await client.rpc('get_my_bee_points');
      var row = (!res.error && Array.isArray(res.data) && res.data[0]) ? res.data[0] : null;
      _bpLoading = false;
      if (row) {
        _bpCustomer = row;
        _bpErr = false;
        if (row.mobile) {
          var rowMob = cleanMobile(row.mobile);
          if (!_bpMobile && rowMob) _bpMobile = rowMob;
          if (rowMob && !_formDraft.phone) _formDraft.phone = rowMob;
        }
        var val = Math.floor(Number(row.points || 0) * PT_VALUE_INR);
        _bpMsg = 'Verified account: ' + row.name + ' · ' + Number(row.points).toLocaleString('en-IN') + ' Bee Points (worth up to ₹' + val + ' off).';
        var totals = computeTotals(loadCart());
        if (_redeemPts > totals.maxUsablePts) _redeemPts = totals.maxUsablePts;
      } else {
        _bpCustomer = null;
        _redeemPts = 0;
        _bpErr = false;
        _bpMsg = 'No Bee Points account is linked to ' + (_bpUser.email || 'your Google account') + ' yet. You will earn points after your first completed order!';
      }
    } catch (_) {
      _bpLoading = false;
      _bpCustomer = null;
      _redeemPts = 0;
      _bpMsg = 'Unable to load your verified Bee Points right now.';
      _bpErr = true;
    }
    renderPage(true);
  }

  function ensureDrawerDom() {
    if (_ready) return;
    _ready = true;

    var bd = document.createElement('div');
    bd.id = 'hbCartBackdrop';
    bd.className = 'hbc-backdrop';
    bd.addEventListener('click', closeDrawer);

    var dr = document.createElement('aside');
    dr.id = 'hbCartDrawer';
    dr.className = 'hbc-drawer';
    dr.setAttribute('role', 'dialog');
    dr.setAttribute('aria-modal', 'true');
    dr.setAttribute('aria-label', 'Shopping Cart');
    dr.innerHTML =
      '<div class="hbc-head">' +
      '<div><h3>Your Cart</h3><small id="hbcHeadCount">0 items</small></div>' +
      '<button type="button" class="hbc-close" id="hbCartCloseBtn" aria-label="Close cart">✕</button>' +
      '</div>' +
      '<div class="hbc-body" id="hbCartBody"></div>' +
      '<div class="hbc-foot" id="hbCartFoot"></div>';

    document.body.appendChild(bd);
    document.body.appendChild(dr);
    document.getElementById('hbCartCloseBtn').addEventListener('click', closeDrawer);

    var btn = document.getElementById('hbCartBtn');
    if (btn && !btn.dataset.cartBound) {
      btn.dataset.cartBound = '1';
      btn.addEventListener('click', openDrawer);
    }
  }

  function openDrawer() {
    ensureDrawerDom();
    renderDrawer();
    document.getElementById('hbCartBackdrop').classList.add('open');
    document.getElementById('hbCartDrawer').classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    var bd = document.getElementById('hbCartBackdrop');
    var dr = document.getElementById('hbCartDrawer');
    if (bd) bd.classList.remove('open');
    if (dr) dr.classList.remove('open');
    document.body.style.overflow = '';
  }

  function renderDrawer() {
    var body = document.getElementById('hbCartBody');
    var foot = document.getElementById('hbCartFoot');
    var headCnt = document.getElementById('hbcHeadCount');
    if (!body || !foot) return;

    var items = loadCart();
    var cnt = totalCount(items);
    if (headCnt) headCnt.textContent = cnt + ' item' + (cnt === 1 ? '' : 's');

    if (!items.length) {
      body.innerHTML =
        '<div class="hbc-empty">' +
        '<div style="font-size:2.4rem;margin-bottom:8px;">🛒</div>' +
        '<strong>Your cart is empty</strong>' +
        '<p>Add themed books, Divine Stories, Ocean Kits, or Return Gifts to place an order.</p>' +
        '<a href="' + basePath() + '/#themes" class="sf-btn sf-btn-primary sf-btn-sm" id="hbcEmptyExplore">Explore Themes</a>' +
        '</div>';
      foot.innerHTML = '';
      var go = document.getElementById('hbcEmptyExplore');
      if (go) go.addEventListener('click', closeDrawer);
      return;
    }

    body.innerHTML = items.map(itemRowHtml).join('');
    bindItemControls(body);

    var totals = computeTotals(items);
    foot.innerHTML =
      (totals.comboDisc > 0
        ? '<div class="hbc-total" style="font-size:0.86rem;color:var(--sf-green);margin-bottom:4px;"><span>🎉 Combo (' + esc(totals.comboSummary || 'Bundle') + ')</span><strong>−' + fmtINR(totals.comboDisc) + '</strong></div>'
        : '') +
      '<div class="hbc-total"><span>' + (totals.comboDisc > 0 ? 'Total (after combo)' : 'Subtotal') + '</span><strong>' + fmtINR(totals.afterCombo) + '</strong></div>' +
      (totals.comboHint ? '<p class="hbc-note" style="color:#6b21a8;font-weight:700;">💡 ' + esc(totals.comboHint) + '</p>' : '') +
      '<p class="hbc-note">Apply coupon codes &amp; redeem Bee Points on the full Cart page.</p>' +
      '<a href="' + basePath() + '/cart.html" class="sf-btn sf-btn-primary sf-btn-block">View Cart, Coupons &amp; Checkout →</a>' +
      '<button type="button" class="sf-btn sf-btn-outline sf-btn-sm sf-btn-block" id="hbcKeepShopping" style="margin-top:8px;">Continue Shopping</button>';
    document.getElementById('hbcKeepShopping').onclick = closeDrawer;
  }

  function renderPage(skipCapture) {
    var root = document.getElementById('hbcPageRoot');
    if (!root) return;

    if (!skipCapture) captureDraftFromPage();
    var activeEl = document.activeElement;
    var restoreFocus = null;
    if (activeEl && root.contains(activeEl) && activeEl.id) {
      restoreFocus = {
        id: activeEl.id,
        start: typeof activeEl.selectionStart === 'number' ? activeEl.selectionStart : null,
        end: typeof activeEl.selectionEnd === 'number' ? activeEl.selectionEnd : null
      };
    }
    var items = loadCart();
    if (!items.length) {
      root.innerHTML =
        '<div class="hbc-page-empty">' +
        '<div style="font-size:3rem;margin-bottom:8px;">🛒</div>' +
        '<h2 style="font-family:\'Fredoka One\',cursive;color:var(--sf-cocoa);margin:0 0 8px;">Your cart is empty</h2>' +
        '<p style="color:var(--sf-muted);font-weight:600;margin:0 0 20px;">Explore our Theme Based Books, Divine Stories, Ocean Kits, and Return Gifts.</p>' +
        '<a href="' + basePath() + '/#themes" class="sf-btn sf-btn-primary">Explore Collections</a>' +
        '</div>';
      return;
    }

    var totals = computeTotals(items);
    var couponBoxHtml = _coupon
      ? '<div class="hbc-applied-row">' +
      '<div><strong>🎟 ' + esc(_coupon.code) + '</strong> <small>−' + fmtINR(totals.couponDisc) + '</small></div>' +
      '<button type="button" class="hbc-link-btn" id="hbcRemoveCoupon">Remove</button>' +
      '</div>'
      : '<div class="hbc-inline-row">' +
      '<input type="text" id="hbcCouponInput" class="pd-input" placeholder="Enter coupon code" value="' + esc(_couponInput) + '" style="text-transform:uppercase;" />' +
      '<button type="button" id="hbcApplyCouponBtn" class="sf-btn sf-btn-outline sf-btn-sm">Apply</button>' +
      '</div>';

    var bpRedeemHtml = '';
    if (_bpCustomer && totals.maxUsablePts > 0) {
      bpRedeemHtml =
        '<div class="hbc-bp-redeem">' +
        '<div class="hbc-inline-row" style="align-items:center;">' +
        '<label for="hbcRedeemInput" style="font-size:0.8rem;font-weight:800;color:var(--sf-cocoa);white-space:nowrap;">Redeem pts</label>' +
        '<input type="number" id="hbcRedeemInput" class="pd-input" min="0" max="' + totals.maxUsablePts + '" step="1" value="' + totals.usedPts + '" style="max-width:110px;" />' +
        '<button type="button" id="hbcUseMaxPts" class="sf-btn sf-btn-honey sf-btn-sm">Use Max (' + totals.maxUsablePts + ')</button>' +
        (totals.usedPts > 0 ? '<button type="button" id="hbcClearPts" class="hbc-link-btn">Clear</button>' : '') +
        '</div>' +
        '<div class="hbc-hint">Saving <strong>' + fmtINR(totals.ptsDisc) + '</strong> (₹0.45 per point · max ' + totals.maxUsablePts + ' pts on this order)</div>' +
        '</div>';
    }

    root.innerHTML =
      '<div class="hbc-page-grid">' +
      '<section class="hbc-card">' +
      '<div class="hbc-card-head"><h2>Cart Items (' + totalCount(items) + ')</h2></div>' +
      '<div>' + items.map(itemRowHtml).join('') + '</div>' +
      '</section>' +
      '<aside class="hbc-side">' +
      // Coupon Card
      '<div class="hbc-card">' +
      '<h3 class="hbc-side-title">Apply Coupon</h3>' +
      couponBoxHtml +
      (_couponMsg ? '<div class="hbc-feedback ' + (_couponErr ? 'err' : 'ok') + '">' + esc(_couponMsg) + '</div>' : '') +
      '</div>' +
      // Bee Points Card (requires Google sign-in; mobile is auto-fetched read-only from Profile)
      '<div class="hbc-card">' +
      '<h3 class="hbc-side-title">🐝 Bee Points</h3>' +
      (_bpUser
        ? '<p class="hbc-hint" style="margin:0 0 8px;">Signed in as <strong>' + esc(_bpUser.email || '') + '</strong>.</p>' +
        '<div style="background:#fffdf6;border:1.5px solid #ede3cb;border-radius:12px;padding:9px 12px;margin:0 0 10px;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<div>' +
        '<div style="font-size:0.68rem;font-weight:800;text-transform:uppercase;letter-spacing:0.04em;color:#60727a;">Registered Mobile (Read-Only)</div>' +
        '<strong style="font-size:0.9rem;color:#263238;">' + (_bpMobile ? esc('+91 ' + _bpMobile.slice(0, 5) + ' ' + _bpMobile.slice(5)) : 'Not set in Profile') + '</strong>' +
        '</div>' +
        '<a href="' + esc(basePath() + '/profile.html') + '" style="font-size:0.74rem;font-weight:800;color:#0f766e;text-decoration:none;white-space:nowrap;">Manage in Profile →</a>' +
        '</div>' +
        '<div class="hbc-inline-row">' +
        '<button type="button" id="hbcBpFetchBtn" class="sf-btn sf-btn-outline sf-btn-sm"' + (_bpLoading ? ' disabled' : '') + '>' + (_bpLoading ? 'Checking…' : 'Refresh My Bee Points') + '</button>' +
        '</div>' +
        (_bpMsg ? '<div class="hbc-feedback ' + (_bpErr ? 'err' : 'ok') + '">' + esc(_bpMsg) + '</div>' : '') +
        bpRedeemHtml
        : '<p class="hbc-hint" style="margin:0 0 10px;">Sign in with the Google account linked to your Bee Points balance to redeem points securely at checkout. Guest checkout still works without signing in.</p>' +
        '<a href="' + esc(basePath() + '/login.html?next=cart.html') + '" class="sf-btn sf-btn-outline sf-btn-sm">Sign in with Google to Redeem</a>') +
      '</div>' +
      // Order Summary & Checkout Form
      '<div class="hbc-card">' +
      '<h3 class="hbc-side-title">Order Summary</h3>' +
      '<div class="pd-price-box" style="margin:0 0 14px;">' +
      '<div class="pd-price-row"><span>Subtotal</span><strong>' + fmtINR(totals.subtotal) + '</strong></div>' +
      (totals.comboDisc > 0 ? '<div class="pd-price-row" style="color:var(--sf-green);"><span>🎉 Combo Offer (' + esc(totals.comboSummary || 'Bundle') + ')</span><strong>−' + fmtINR(totals.comboDisc) + '</strong></div>' : '') +
      (totals.couponDisc > 0 ? '<div class="pd-price-row" style="color:var(--sf-green);"><span>Coupon (' + esc(_coupon.code) + ')</span><strong>−' + fmtINR(totals.couponDisc) + '</strong></div>' : '') +
      (totals.ptsDisc > 0 ? '<div class="pd-price-row" style="color:var(--sf-green);"><span>Bee Points (' + totals.usedPts + ' pts)</span><strong>−' + fmtINR(totals.ptsDisc) + '</strong></div>' : '') +
      '<div class="pd-price-row pd-price-total"><span>Total Payable</span><strong>' + fmtINR(totals.total) + '</strong></div>' +
      '<div class="pd-price-row" style="font-size:0.78rem;color:var(--sf-muted);padding-top:4px;"><span>Delivery Charges</span><span>Separate · varies by location</span></div>' +
      '</div>' +
      (totals.comboHint ? '<div class="hbc-feedback ok" style="margin:0 0 10px;background:#faf5ff;border-color:#e9d5ff;color:#6b21a8;">💡 ' + esc(totals.comboHint) + '</div>' : '') +
      '<div style="border-top:1px dashed #e6d7b8;margin:14px 0 12px;padding-top:12px;">' +
      '<h3 class="hbc-side-title" style="margin:0 0 8px;">Billing &amp; Delivery Address</h3>' +
      '</div>' +
      '<form id="hbcPageOrderForm" class="hbc-form" novalidate>' +
      '<input type="text" id="hbcPageName" class="pd-input" placeholder="Parent / Customer Name *" value="' + esc(_formDraft.name) + '" required />' +
      '<input type="tel" id="hbcPagePhone" class="pd-input" placeholder="10-digit Mobile Number *" maxlength="15" inputmode="tel" value="' + esc(_formDraft.phone || _bpMobile) + '" required />' +
      (_bpUser && _bpUser.email
        ? '<div>' +
        '<input type="email" id="hbcPageEmail" class="pd-input" value="' + esc(_bpUser.email) + '" readonly aria-readonly="true" style="background:#f5f5f4;color:#475569;cursor:not-allowed;" title="Fixed to your signed-in Google account" />' +
        '<div style="font-size:0.7rem;color:#64748b;font-weight:700;margin:3px 2px 0;">🔒 Fixed to your signed-in Google account</div>' +
        '</div>'
        : '<input type="email" id="hbcPageEmail" class="pd-input" placeholder="Email Address *" value="' + esc(_formDraft.email) + '" required />') +
      '<textarea id="hbcPageAddress" class="pd-textarea" placeholder="Delivery Address (House/Flat, Street, Area, City, State &amp; Pincode) *" style="min-height:76px;" required>' + esc(_formDraft.address) + '</textarea>' +
      '<textarea id="hbcPageNotes" class="pd-textarea" placeholder="Special notes (optional)" style="min-height:54px;">' + esc(_formDraft.notes) + '</textarea>' +
      '<label style="display:flex;align-items:flex-start;gap:7px;font-size:0.78rem;color:var(--sf-muted);font-weight:600;margin:2px 0;"><input type="checkbox" id="hbcRemindConsent"' + (_formDraft.remindConsent ? ' checked' : '') + ' style="margin-top:2px;" /> <span>Send me a reminder email if I leave items in my cart (optional)</span></label>' +
      '<div id="hbcPageErr" class="pd-alert-err" style="display:none;margin:0;"></div>' +
      '<button type="submit" id="hbcPageSubmitBtn" class="sf-btn sf-btn-primary sf-btn-block">Place Order · ' + fmtINR(totals.total) + '</button>' +
      '<p class="hbc-hint" style="text-align:center;margin:4px 0 0;">No online payment now. Our team confirms before dispatch.</p>' +
      '</form>' +
      '</div>' +
      '</aside>' +
      '</div>';

    bindItemControls(root);

    var applyBtn = document.getElementById('hbcApplyCouponBtn');
    if (applyBtn) {
      applyBtn.addEventListener('click', function () {
        applyCoupon(document.getElementById('hbcCouponInput').value);
      });
    }
    var remCoupon = document.getElementById('hbcRemoveCoupon');
    if (remCoupon) {
      remCoupon.addEventListener('click', function () {
        _coupon = null; _couponMsg = ''; _couponInput = ''; _idempotencyKey = makeIdemKey();
        renderPage();
      });
    }
    var bpBtn = document.getElementById('hbcBpFetchBtn');
    if (bpBtn) {
      bpBtn.addEventListener('click', function () {
        loadMyVerifiedBeePoints(false);
      });
    }
    var redeemInp = document.getElementById('hbcRedeemInput');
    if (redeemInp) {
      var applyRedeem = function () {
        var v = Math.max(0, parseInt(redeemInp.value, 10) || 0);
        _redeemPts = Math.min(v, totals.maxUsablePts);
        _idempotencyKey = makeIdemKey();
        renderPage();
      };
      redeemInp.addEventListener('change', applyRedeem);
      redeemInp.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') { ev.preventDefault(); applyRedeem(); }
      });
    }
    var useMaxBtn = document.getElementById('hbcUseMaxPts');
    if (useMaxBtn) {
      useMaxBtn.addEventListener('click', function () {
        _redeemPts = totals.maxUsablePts;
        _idempotencyKey = makeIdemKey();
        renderPage();
      });
    }
    var clearPtsBtn = document.getElementById('hbcClearPts');
    if (clearPtsBtn) {
      clearPtsBtn.addEventListener('click', function () {
        _redeemPts = 0;
        _idempotencyKey = makeIdemKey();
        renderPage();
      });
    }
    var rcChk = document.getElementById('hbcRemindConsent');
    if (rcChk) rcChk.addEventListener('change', function () { captureDraftFromPage(); syncAbandonedCart(null); });
    var abandonedTimer = null;
    ['hbcPageName', 'hbcPagePhone', 'hbcPageEmail', 'hbcPageAddress'].forEach(function (fid) {
      var el = document.getElementById(fid);
      if (!el) return;
      el.addEventListener('input', function () {
        if (fid === 'hbcPageName') _dirtyFields.name = true;
        if (fid === 'hbcPagePhone') _dirtyFields.phone = true;
        if (fid === 'hbcPageAddress') _dirtyFields.address = true;
        captureDraftFromPage();
        if (!_formDraft.remindConsent) return;
        clearTimeout(abandonedTimer);
        abandonedTimer = setTimeout(function () { syncAbandonedCart(null); }, 800);
      });
    });
    if (restoreFocus) {
      var refocus = document.getElementById(restoreFocus.id);
      if (refocus && typeof refocus.focus === 'function') {
        try {
          refocus.focus({ preventScroll: true });
          if (restoreFocus.start !== null && typeof refocus.setSelectionRange === 'function') {
            refocus.setSelectionRange(restoreFocus.start, restoreFocus.end);
          }
        } catch (_) { }
      }
    }
    var form = document.getElementById('hbcPageOrderForm');
    if (form) form.addEventListener('submit', handlePlaceOrder);
  }

  async function sendFormSubmitWithPhotos(confirmation, items, customer) {
    try {
      var fd = new FormData();
      fd.append('_subject', 'New HoneyBee Order – ' + confirmation.order_number + ' (' + fmtINR(confirmation.total_amount) + ')');
      fd.append('_template', 'table');
      fd.append('OrderNumber', confirmation.order_number);
      fd.append('CustomerName', customer.name);
      fd.append('Mobile', customer.phone);
      fd.append('Email', customer.email);
      if (confirmation.billing_address || customer.billing_address) {
        fd.append('BillingAddress', confirmation.billing_address || customer.billing_address);
      }
      fd.append('Subtotal', fmtINR(confirmation.subtotal_amount || confirmation.total_amount));
      if (Number(confirmation.combo_discount || 0) > 0) {
        fd.append('ComboDiscount', '-' + fmtINR(confirmation.combo_discount));
        if (confirmation.combo_summary) fd.append('ComboSummary', confirmation.combo_summary);
      }
      if (Number(confirmation.coupon_discount || 0) > 0) {
        fd.append('Coupon', (confirmation.coupon_code || '') + ' (-' + fmtINR(confirmation.coupon_discount) + ')');
      }
      if (Number(confirmation.points_discount || 0) > 0) {
        fd.append('BeePointsRedeemed', confirmation.points_redeemed + ' pts (-' + fmtINR(confirmation.points_discount) + ')');
      }
      fd.append('TotalAmount', fmtINR(confirmation.total_amount));
      fd.append('Status', 'Pending Confirmation');
      if (customer.notes) fd.append('Notes', customer.notes);

      var summaryLines = (confirmation.items || []).map(function (it, idx) {
        var bits = [it.product_name, 'Qty: ' + it.quantity, fmtINR(it.total_price)];
        if (it.material) bits.push('Format: ' + it.material);
        if (it.age_band) bits.push('Age: ' + it.age_band + ' yrs');
        if (it.product_type) bits.push('Edition: ' + it.product_type);
        if (it.child_name) bits.push('Child Name: ' + it.child_name);
        if (it.customization_details && typeof it.customization_details === 'object') {
          Object.keys(it.customization_details).forEach(function (ck) {
            var cv = it.customization_details[ck];
            if (cv === null || cv === undefined || cv === '' || cv === false) return;
            var label = ck.replace(/_/g, ' ');
            var valStr = Array.isArray(cv) ? cv.join(', ') : (typeof cv === 'object' ? JSON.stringify(cv) : String(cv));
            bits.push(label + ': ' + valStr);
          });
        }
        if (it.has_photo_attachment) bits.push('[Photo Attached]');
        return (idx + 1) + '. ' + bits.join(' | ');
      }).join('\n');
      fd.append('OrderItems', summaryLines);

      var attachCount = 0;
      items.forEach(function (it) {
        var file = _pendingFiles[it.cart_key];
        if (file) {
          attachCount += 1;
          var fieldName = attachCount === 1 ? 'attachment' : ('attachment' + attachCount);
          var safeLabel = (it.child_name || it.theme_slug || 'child').replace(/[^a-z0-9_-]/gi, '_');
          fd.append(fieldName, file, safeLabel + '_' + file.name);
        }
      });

      var resp = await fetch(FORMSUBMIT_URL, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: fd
      });
      if (!resp || !resp.ok) {
        return { ok: false, attachCount: attachCount, error: 'HTTP ' + (resp ? resp.status : 0) };
      }
      var parsed = null;
      try { parsed = await resp.json(); } catch (_) { }
      if (parsed && (parsed.success === false || String(parsed.success).toLowerCase() === 'false')) {
        return { ok: false, attachCount: attachCount, error: String(parsed.message || 'Email attachment rejected') };
      }
      return { ok: true, attachCount: attachCount };
    } catch (err) {
      return { ok: false, attachCount: 0, error: (err && err.message) || 'Network error' };
    }
  }

  async function triggerEdgeNotifications(orderNumber, idempotencyKey) {
    var cfg = global.HBL_CONFIG || {};
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) return;
    try {
      await fetch(cfg.SUPABASE_URL + '/functions/v1/order-notifications', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: cfg.SUPABASE_ANON_KEY,
          Authorization: 'Bearer ' + cfg.SUPABASE_ANON_KEY
        },
        body: JSON.stringify({
          order_number: orderNumber,
          idempotency_key: idempotencyKey || ''
        }),
        keepalive: true
      });
    } catch (_) { }
  }

  async function handlePlaceOrder(ev) {
    ev.preventDefault();
    if (_submitting) return;
    var errEl = document.getElementById('hbcPageErr');
    var btn = document.getElementById('hbcPageSubmitBtn');
    if (errEl) errEl.style.display = 'none';

    var name = (document.getElementById('hbcPageName').value || '').trim();
    var phone = cleanMobile(document.getElementById('hbcPagePhone').value);
    var email = (_bpUser && _bpUser.email)
      ? String(_bpUser.email).trim()
      : (document.getElementById('hbcPageEmail').value || '').trim();
    var address = (document.getElementById('hbcPageAddress').value || '').trim();
    var extraNotes = (document.getElementById('hbcPageNotes').value || '').trim();

    if (!name) { errEl.textContent = 'Please enter your full name.'; errEl.style.display = 'block'; return; }
    if (!/^[0-9]{10}$/.test(phone)) { errEl.textContent = 'Please enter a valid 10-digit mobile number.'; errEl.style.display = 'block'; return; }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errEl.textContent = 'Please enter a valid email address.'; errEl.style.display = 'block'; return; }
    if (address.length < 10) { errEl.textContent = 'Please enter your full delivery address (including city & pincode).'; errEl.style.display = 'block'; return; }
    var notes = extraNotes;

    var items = loadCart();
    if (!items.length) { errEl.textContent = 'Your cart is empty.'; errEl.style.display = 'block'; return; }

    if (_photosHydrating) {
      try { await _photosHydrating; } catch (_) { }
    }

    for (var i = 0; i < items.length; i++) {
      if (items[i].needs_photo && !_pendingFiles[items[i].cart_key]) {
        errEl.textContent = 'Please re-select the child photo for "' + items[i].title + '" in your cart before placing the order.';
        errEl.style.display = 'block';
        return;
      }
    }

    var client = global.HBLAuth ? global.HBLAuth.getClient() : null;
    if (!client) { errEl.textContent = 'Order service temporarily unavailable. Please refresh.'; errEl.style.display = 'block'; return; }

    // Only seed localStorage mobile for guests; never overwrite a signed-in user's locked Profile mobile
    if (!_bpUser && !_bpMobile) saveMobile(phone);
    var totals = computeTotals(items);
    _submitting = true;
    btn.disabled = true;
    btn.textContent = 'Placing order…';

    try {
      // Upload child photos to private 'child-photos' bucket for signed-in users
      // (Admin Orders & My Orders display them via short-lived signed URLs;
      //  FormSubmit still attaches photos as backup & for guest orders.)
      var uploadedPhotoPaths = {};
      var authUser = _bpUser;
      if (!authUser && global.HBLAuth && global.HBLAuth.getUser) {
        try { authUser = await global.HBLAuth.getUser(); } catch (_) { }
      }
      if (authUser && authUser.id) {
        for (var u = 0; u < items.length; u++) {
          var uit = items[u];
          var ufile = _pendingFiles[uit.cart_key];
          if (!ufile) continue;
          try {
            var safeExt = (String(ufile.name || '').split('.').pop() || 'jpg').replace(/[^a-z0-9]/gi, '').slice(0, 8) || 'jpg';
            var safeSlug = String(uit.child_name || uit.theme_slug || uit.product_slug || 'photo').replace(/[^a-z0-9_-]/gi, '_').slice(0, 32) || 'photo';
            var storagePath = authUser.id + '/' + Date.now() + '_' + u + '_' + safeSlug + '.' + safeExt.toLowerCase();
            var upRes = await client.storage.from('child-photos').upload(storagePath, ufile, {
              contentType: ufile.type || 'image/jpeg',
              upsert: false
            });
            if (!upRes.error && upRes.data && upRes.data.path) {
              uploadedPhotoPaths[uit.cart_key] = upRes.data.path;
            }
          } catch (_) {
            // Non-blocking: FormSubmit attachment still delivers the photo
          }
        }
      }

      var rpcItems = items.map(function (it) {
        var uploadedPath = uploadedPhotoPaths[it.cart_key] || null;
        if (it.item_kind === 'theme' || it.item_kind === 'theme_books') {
          return {
            item_kind: 'theme_books',
            product_id: it.product_id || null,
            product_slug: it.product_slug || it.theme_slug || null,
            theme_slug: it.theme_slug || it.product_slug || null,
            variation_id: it.variation_id || null,
            age_group_id: it.age_group_id || null,
            age_group_slug: it.age_group_slug || it.age_band || null,
            age_band: it.age_band || it.age_group_slug || null,
            material: it.material || null,
            product_type: it.product_type || 'standard',
            child_name: it.product_type === 'customized' ? (it.child_name || null) : null,
            selected_image_url: it.selected_image_url || it.image_url || null,
            child_photo_path: uploadedPath,
            has_photo_attachment: Boolean((it.needs_photo && _pendingFiles[it.cart_key]) || uploadedPath),
            quantity: Number(it.quantity) || 1
          };
        }
        return {
          item_kind: it.item_kind,
          product_id: it.product_id || null,
          product_slug: it.product_slug || it.legacy_item_id || null,
          legacy_item_id: it.legacy_item_id || it.product_slug || null,
          variation_id: it.variation_id || null,
          product_type: it.product_type || (it.child_name ? 'customized' : 'standard'),
          child_name: it.child_name || null,
          selected_image_url: it.selected_image_url || it.image_url || null,
          child_photo_path: uploadedPath,
          has_photo_attachment: Boolean(_pendingFiles[it.cart_key] || uploadedPath),
          quantity: Number(it.quantity) || 1,
          customization_details: it.customization_details || {}
        };
      });

      var attr = (global.HBLTracker && global.HBLTracker.getAttribution) ? global.HBLTracker.getAttribution() : {};
      var res = await client.rpc('create_store_order', {
        p_idempotency_key: _idempotencyKey,
        p_customer: {
          name: name,
          email: email,
          phone: phone,
          billing_address: address,
          notes: notes,
          coupon_code: _coupon ? _coupon.code : '',
          redeem_points: totals.usedPts
        },
        p_items: rpcItems,
        p_attribution: {
          traffic_source: attr.traffic_source || 'Direct',
          utm_source: attr.utm_source || '',
          utm_medium: attr.utm_medium || '',
          utm_campaign: attr.utm_campaign || '',
          landing_page: attr.landing_page || ''
        }
      });

      if (res.error || !res.data || !res.data.order_number) {
        throw new Error((res.error && res.error.message) || 'Could not place order.');
      }

      var confirmation = res.data;
      var orderIdemKey = _idempotencyKey;
      var photoItems = items.filter(function (it) { return Boolean(_pendingFiles[it.cart_key]); });
      var missingStorageUploads = photoItems.filter(function (it) { return !uploadedPhotoPaths[it.cart_key]; });
      var formSubmitOk = false;

      if (!confirmation.duplicate) {
        var settled = await Promise.allSettled([
          sendFormSubmitWithPhotos(confirmation, items, { name: name, email: email, phone: phone, notes: notes }),
          triggerEdgeNotifications(confirmation.order_number, orderIdemKey)
        ]);
        var fsRes = settled[0];
        formSubmitOk = Boolean(fsRes && fsRes.status === 'fulfilled' && fsRes.value && fsRes.value.ok === true);
      }

      var photoDeliveryWarning = !confirmation.duplicate && missingStorageUploads.length > 0 && !formSubmitOk;
      var photoDeliveryStatus = 'none';
      if (photoItems.length > 0) {
        if (photoDeliveryWarning) {
          photoDeliveryStatus = 'failed';
        } else if (missingStorageUploads.length === 0) {
          photoDeliveryStatus = 'stored';
        } else {
          photoDeliveryStatus = 'emailed';
        }
      }

      confirmation.photo_delivery_status = photoDeliveryStatus;
      confirmation.photo_delivery_warning = photoDeliveryWarning;
      confirmation.unconfirmed_photo_items = photoDeliveryWarning
        ? missingStorageUploads.map(function (it) { return it.title || it.product_slug || 'Customized item'; })
        : [];

      try { global.sessionStorage.setItem('hbl_last_order', JSON.stringify(confirmation)); } catch (_) { }
      syncAbandonedCart(confirmation.order_number);

      if (photoDeliveryWarning && global.HBLTracker && global.HBLTracker.notifyTelegram) {
        global.HBLTracker.notifyTelegram('order_failed', {
          error: 'Child photo delivery failed for order ' + confirmation.order_number + ' (' + missingStorageUploads.length + ' item(s)). Customer prompted on confirmation page.',
          item_count: missingStorageUploads.length
        }, { keepalive: true });
      }

      if (global.HBLTracker) {
        if (typeof global.gtag === 'function') {
          try {
            global.gtag('event', 'order_placed', {
              value: Number(confirmation.total_amount || 0),
              currency: 'INR',
              item_count: totalCount(items)
            });
          } catch (_) { }
        }
        if (typeof global.fbq === 'function') {
          try {
            global.fbq('track', 'Contact', {
              content_name: 'Order ' + confirmation.order_number,
              content_category: 'order'
            });
          } catch (_) { }
        }
      }

      if (!photoDeliveryWarning) {
        _pendingFiles = {};
        idbClearPhotos();
      }
      _coupon = null; _couponMsg = ''; _couponInput = '';
      _redeemPts = 0;
      _submitting = false;
      _idempotencyKey = makeIdemKey();
      saveCart([]);

      global.location.href = basePath() + '/order-confirmation?order=' + encodeURIComponent(confirmation.order_number);
    } catch (err) {
      if (global.HBLTracker && global.HBLTracker.notifyTelegram) {
        global.HBLTracker.notifyTelegram('order_failed', {
          error: (err && err.message) || 'Unknown checkout failure',
          item_count: totalCount(items)
        }, { keepalive: true });
      }
      errEl.textContent = (err && err.message) || 'Something went wrong. Please try again.';
      errEl.style.display = 'block';
      btn.disabled = false;
      btn.textContent = 'Place Order · ' + fmtINR(totals.total);
      _submitting = false;
    }
  }

  global.HBLCart = {
    addItem: addItem,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    getItems: loadCart,
    getCount: function () { return totalCount(loadCart()); }
  };

  async function boot() {
    ensureDrawerDom();
    updateBadge();
    loadBundleRules();
    hydratePendingPhotos();

    if (document.getElementById('hbcPageRoot')) {
      var savedMob = loadSavedMobile();
      if (savedMob) {
        _bpMobile = savedMob;
        _formDraft.phone = savedMob;
      }
      try {
        var cachedAddr = (global.localStorage.getItem(ADDR_KEY) || '').trim();
        if (cachedAddr) _formDraft.address = cachedAddr;
      } catch (_) { }
      // Pre-fill signed-in user name & email and load verified Bee Points
      if (global.HBLAuth && global.HBLAuth.getUser) {
        try {
          var user = await global.HBLAuth.getUser();
          if (user) {
            _bpUser = user;
            var meta = user.user_metadata || {};
            if (!_formDraft.name) _formDraft.name = meta.full_name || meta.name || '';
            if (!_formDraft.email) _formDraft.email = user.email || '';
          }
        } catch (_) { }
      }
      renderPage();
      var cartItemsNow = loadCart();
      if (cartItemsNow.length && global.HBLTracker) {
        var subNow = subtotalAmount(cartItemsNow);
        global.HBLTracker.track('checkout_started', {
          dedupeKey: 'checkout_started_page',
          metadata: { item_count: totalCount(cartItemsNow), subtotal: subNow }
        });
        if (global.HBLTracker.notifyTelegram) {
          global.HBLTracker.notifyTelegram('checkout_started', {
            item_count: totalCount(cartItemsNow),
            subtotal: subNow
          });
        }
      }
      if (_bpUser) {
        loadMyVerifiedBeePoints(true);
      }
      // QA-Audit V2 BUG-035: Keep signed-in user & Bee Points synced across tabs
      if (global.HBLAuth && typeof global.HBLAuth.onAuthChange === 'function') {
        global.HBLAuth.onAuthChange(function (nextUser) {
          var prevId = _bpUser && _bpUser.id;
          var nextId = nextUser && nextUser.id;
          if (prevId === nextId) return;
          _bpUser = nextUser || null;
          if (!_bpUser) {
            _bpBalance = 0;
            _bpPointsLoaded = false;
            _redeemPts = 0;
            _bpMsg = '';
            _bpErr = false;
            renderPage();
          } else {
            loadMyVerifiedBeePoints(true);
          }
        });
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
