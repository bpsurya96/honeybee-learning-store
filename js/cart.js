/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning Store (v2) — Cart Drawer & Order Email
   • No online payment — saves order in Supabase (server-side
     pricing & atomic stock) + sends FormSubmit email notice.
   • Google Sign-In required only when clicking Place Order.
   • Child photos uploaded ONLY to private Supabase bucket
     (<uid>/...). Never sent in email/analytics/localStorage.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var CART_KEY = 'hbl_v2_cart';
  var _pendingFiles = {}; // in-memory Map<cartItemKey, File> (never persisted to localStorage)
  var _uploadingKeys = {};
  var _drawerReady = false;
  var _showCheckout = false;
  var _lastOrderSuccess = null;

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
    } catch (_) {}
    updateCartBadge(items);
  }

  function totalCount(items) {
    return items.reduce(function (sum, it) { return sum + (Number(it.quantity) || 1); }, 0);
  }

  function totalAmount(items) {
    return items.reduce(function (sum, it) { return sum + (Number(it.unit_price_inr) || 0) * (Number(it.quantity) || 1); }, 0);
  }

  function updateCartBadge(items) {
    items = items || loadCart();
    var btn = global.document.getElementById('hbCartBtn');
    var countEl = global.document.getElementById('hbCartCount');
    var count = totalCount(items);
    if (btn) btn.style.display = 'inline-flex';
    if (countEl) countEl.textContent = String(count);
  }

  function trackSafe(eventName, meta) {
    try {
      if (global.HBLTracker && typeof global.HBLTracker.track === 'function') {
        global.HBLTracker.track(eventName, { metadata: meta || {} });
      }
    } catch (_) {}
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function makeItemKey(item) {
    if (item.item_kind === 'book_variant') {
      return 'bv:' + item.variant_id + ':' + (item.child_name || '') + ':' + (item.photo_token || '');
    }
    return (item.item_kind || 'legacy') + ':' + (item.legacy_item_id || item.title);
  }

  function addItem(item, pendingFile) {
    var items = loadCart();
    var minQty = item.item_kind === 'return_gift' ? 10 : 1;
    item.quantity = Math.max(minQty, Number(item.quantity) || minQty);
    item.cart_key = item.cart_key || makeItemKey(item);

    // Avoid duplicating exact same non-photo item; customized items with distinct photo keep own row
    var existingIdx = items.findIndex(function (x) { return x.cart_key === item.cart_key; });
    if (existingIdx !== -1 && !pendingFile && item.book_type !== 'customized') {
      items[existingIdx].quantity += item.quantity;
    } else {
      items.push(item);
    }

    if (pendingFile) {
      _pendingFiles[item.cart_key] = pendingFile;
    }

    _lastOrderSuccess = null;
    saveCart(items);
    trackSafe('cart_updated', {
      action: 'add',
      item_kind: item.item_kind,
      age_band: item.age_band || undefined,
      book_type: item.book_type || undefined,
      cart_count: totalCount(items)
    });
    openDrawer();
  }

  function removeItem(cartKey) {
    var items = loadCart().filter(function (x) { return x.cart_key !== cartKey; });
    delete _pendingFiles[cartKey];
    saveCart(items);
    renderDrawer();
  }

  function updateQty(cartKey, delta) {
    var items = loadCart();
    var it = items.find(function (x) { return x.cart_key === cartKey; });
    if (!it) return;
    var minQty = it.item_kind === 'return_gift' ? 10 : 1;
    var next = (Number(it.quantity) || minQty) + delta;
    if (next < minQty) return;
    it.quantity = Math.min(500, next);
    saveCart(items);
    renderDrawer();
  }

  function ensureDrawerDom() {
    if (_drawerReady) return;
    _drawerReady = true;

    var backdrop = global.document.createElement('div');
    backdrop.className = 'hbl-cart-backdrop';
    backdrop.id = 'hblCartBackdrop';
    backdrop.addEventListener('click', closeDrawer);

    var drawer = global.document.createElement('aside');
    drawer.className = 'hbl-cart-drawer';
    drawer.id = 'hblCartDrawer';
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    drawer.setAttribute('aria-label', 'Shopping Cart');
    drawer.innerHTML =
      '<div class="hbl-cart-head">' +
        '<h3>Your Cart 🛒</h3>' +
        '<button type="button" class="hbl-cart-close" id="hblCartCloseBtn" aria-label="Close cart">✕</button>' +
      '</div>' +
      '<div class="hbl-cart-body" id="hblCartBody"></div>' +
      '<div class="hbl-cart-foot" id="hblCartFoot"></div>';

    global.document.body.appendChild(backdrop);
    global.document.body.appendChild(drawer);
    global.document.getElementById('hblCartCloseBtn').addEventListener('click', closeDrawer);

    var headerBtn = global.document.getElementById('hbCartBtn');
    if (headerBtn && !headerBtn.dataset.cartBound) {
      headerBtn.dataset.cartBound = '1';
      headerBtn.addEventListener('click', openDrawer);
    }
  }

  function openDrawer() {
    ensureDrawerDom();
    renderDrawer();
    global.document.getElementById('hblCartBackdrop').classList.add('open');
    global.document.getElementById('hblCartDrawer').classList.add('open');
    global.document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    var bd = global.document.getElementById('hblCartBackdrop');
    var dr = global.document.getElementById('hblCartDrawer');
    if (bd) bd.classList.remove('open');
    if (dr) dr.classList.remove('open');
    global.document.body.style.overflow = '';
  }

  async function renderDrawer() {
    var bodyEl = global.document.getElementById('hblCartBody');
    var footEl = global.document.getElementById('hblCartFoot');
    if (!bodyEl || !footEl) return;

    if (_lastOrderSuccess) {
      bodyEl.innerHTML =
        '<div style="text-align:center;padding:24px 10px;">' +
          '<div style="font-size:3rem;margin-bottom:8px;">🎉</div>' +
          '<h4 style="font-family:Fredoka One,cursive;font-size:1.5rem;color:#1a6b3c;margin:0 0 8px;">Order Placed!</h4>' +
          '<p style="color:#4b5563;font-size:0.9rem;margin:0 0 12px;">Thank you! We received your order and sent a notification email to HoneyBee Learning. <strong>No payment was taken online.</strong></p>' +
          '<div style="display:inline-block;background:#e8f5e9;color:#1a6b3c;font-weight:900;padding:8px 18px;border-radius:999px;margin-bottom:14px;">' + esc(_lastOrderSuccess.order_ref) + '</div>' +
          '<div style="font-size:0.95rem;font-weight:800;color:#4a2511;margin-bottom:14px;">Total: ₹' + Number(_lastOrderSuccess.total_inr).toLocaleString('en-IN') + '</div>' +
          '<p style="font-size:0.8rem;color:#64748b;margin:0 0 16px;">Email status: <strong>' + esc(_lastOrderSuccess.email_status) + '</strong></p>' +
          '<div style="display:flex;flex-direction:column;gap:8px;">' +
            '<a href="my-orders.html" class="v2-btn-primary" style="width:100%;">View My Orders</a>' +
            '<a href="https://wa.me/' + esc((global.HBL_CONFIG && global.HBL_CONFIG.WHATSAPP_NUMBER) || '918883624873') + '?text=' + encodeURIComponent('Hi HoneyBee Learning! I just placed order ' + _lastOrderSuccess.order_ref + ' (Total ₹' + _lastOrderSuccess.total_inr + ').') + '" target="_blank" rel="noopener" class="v2-btn-secondary" style="width:100%;">Message Us on WhatsApp 💬</a>' +
          '</div>' +
        '</div>';
      footEl.innerHTML = '<button type="button" class="v2-btn-secondary" style="width:100%;" id="hblCartContinueBtn">Continue Browsing</button>';
      global.document.getElementById('hblCartContinueBtn').onclick = function () { _lastOrderSuccess = null; closeDrawer(); };
      return;
    }

    var items = loadCart();
    if (!items.length) {
      bodyEl.innerHTML =
        '<div style="text-align:center;padding:40px 16px;color:#64748b;">' +
          '<div style="font-size:2.6rem;margin-bottom:10px;">🛒</div>' +
          '<p style="font-weight:800;color:#4a2511;margin:0 0 6px;">Your cart is empty</p>' +
          '<p style="font-size:0.88rem;margin:0 0 16px;">Pick a theme, age group, and book type to get started!</p>' +
          '<a href="index.html#book-builder" class="v2-btn-primary" id="hblCartEmptyGo">Build a Book</a>' +
        '</div>';
      footEl.innerHTML = '';
      var go = global.document.getElementById('hblCartEmptyGo');
      if (go) go.addEventListener('click', closeDrawer);
      return;
    }

    bodyEl.innerHTML = items.map(function (it) {
      var metaParts = [];
      if (it.age_band) metaParts.push(it.age_band + ' years');
      if (it.book_type) metaParts.push(it.book_type === 'customized' ? 'Customized' : 'Standard');
      if (it.item_kind === 'return_gift') metaParts.push('Min 10 sets');
      var persNote = '';
      if (it.child_name) {
        var photoState = it.child_photo_path
          ? '🔒 Uploaded'
          : (_pendingFiles[it.cart_key] ? '⏳ Ready to upload on order' : '⚠️ Re-select photo');
        persNote = '<div style="font-size:0.76rem;color:#be185d;font-weight:700;margin-top:3px;">Name: ' + esc(it.child_name) + (it.book_type === 'customized' ? ' · ' + photoState : '') + '</div>';
      }
      var img = it.image_url ? '<img class="hbl-cart-item-img" src="' + esc(it.image_url) + '" alt="" onerror="this.src=\'images/logo/logo.png\'" />' : '<div class="hbl-cart-item-img" style="display:flex;align-items:center;justify-content:center;font-size:1.5rem;">' + esc(it.emoji || '📚') + '</div>';
      return '<div class="hbl-cart-item">' +
        img +
        '<div class="hbl-cart-item-info">' +
          '<div style="display:flex;justify-content:space-between;gap:8px;">' +
            '<div class="hbl-cart-item-title">' + esc(it.title) + '</div>' +
            '<button type="button" data-remove="' + esc(it.cart_key) + '" aria-label="Remove item" style="border:none;background:none;color:#b91c1c;font-weight:900;cursor:pointer;padding:0;">✕</button>' +
          '</div>' +
          '<div class="hbl-cart-item-meta">' + esc(metaParts.join(' · ') || 'HoneyBee Learning') + '</div>' +
          persNote +
          '<div class="hbl-cart-qty-row">' +
            '<div class="hbl-qty-ctrl">' +
              '<button type="button" data-dec="' + esc(it.cart_key) + '" aria-label="Decrease quantity">−</button>' +
              '<span>' + Number(it.quantity) + '</span>' +
              '<button type="button" data-inc="' + esc(it.cart_key) + '" aria-label="Increase quantity">+</button>' +
            '</div>' +
            '<div style="font-weight:900;color:#1a6b3c;">₹' + (Number(it.unit_price_inr) * Number(it.quantity)).toLocaleString('en-IN') + '</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    bodyEl.querySelectorAll('[data-remove]').forEach(function (b) {
      b.onclick = function () { removeItem(b.getAttribute('data-remove')); };
    });
    bodyEl.querySelectorAll('[data-dec]').forEach(function (b) {
      b.onclick = function () { updateQty(b.getAttribute('data-dec'), -1); };
    });
    bodyEl.querySelectorAll('[data-inc]').forEach(function (b) {
      b.onclick = function () { updateQty(b.getAttribute('data-inc'), 1); };
    });

    var user = (global.HBLAuth && global.HBLAuth.isConfigured()) ? await global.HBLAuth.getUser() : null;
    var subtotal = totalAmount(items);

    var footerHtml =
      '<div class="hbl-cart-total-row">' +
        '<span>Estimated Total</span>' +
        '<span>₹' + subtotal.toLocaleString('en-IN') + '</span>' +
      '</div>' +
      '<div style="font-size:0.76rem;color:#64748b;margin-bottom:10px;">No online payment. We confirm delivery &amp; payment by email/WhatsApp.</div>';

    if (!_showCheckout) {
      footerHtml += '<button type="button" class="v2-btn-primary" style="width:100%;" id="hblProceedOrderBtn">Proceed to Place Order →</button>';
      footEl.innerHTML = footerHtml;
      global.document.getElementById('hblProceedOrderBtn').onclick = function () {
        _showCheckout = true;
        renderDrawer();
      };
      return;
    }

    if (!global.HBLAuth || !global.HBLAuth.isConfigured()) {
      footerHtml +=
        '<div class="hbl-cart-checkout-form">' +
          '<div style="background:#eff6ff;border:1.5px solid #bfdbfe;color:#1e40af;border-radius:12px;padding:10px 12px;font-size:0.82rem;font-weight:700;">' +
            '⚙️ Preview mode: Connect your new Supabase project in <code>js/supabase-config.js</code> to enable Google Sign-In, private photo uploads &amp; order submission.' +
          '</div>' +
          '<button type="button" class="v2-btn-secondary" style="width:100%;" id="hblBackCartBtn">← Back to Cart</button>' +
        '</div>';
      footEl.innerHTML = footerHtml;
      global.document.getElementById('hblBackCartBtn').onclick = function () { _showCheckout = false; renderDrawer(); };
      return;
    }

    if (!user) {
      footerHtml +=
        '<div class="hbl-cart-checkout-form">' +
          '<div style="background:#fffaf0;border:1.5px solid #fde68a;color:#78350f;border-radius:12px;padding:12px;font-size:0.84rem;font-weight:700;">' +
            '🔑 Sign in with Google to place your order &amp; securely upload any child personalization photo.' +
          '</div>' +
          '<button type="button" class="v2-btn-primary" style="width:100%;" id="hblCartGoogleBtn">Continue with Google →</button>' +
          '<button type="button" class="v2-btn-secondary" style="width:100%;" id="hblBackCartBtn">← Back to Cart</button>' +
        '</div>';
      footEl.innerHTML = footerHtml;
      global.document.getElementById('hblCartGoogleBtn').onclick = function () {
        global.HBLAuth.signInWithGoogle('index.html#open-cart');
      };
      global.document.getElementById('hblBackCartBtn').onclick = function () { _showCheckout = false; renderDrawer(); };
      return;
    }

    var meta = user.user_metadata || {};
    var preName = meta.full_name || meta.name || '';
    footerHtml +=
      '<form class="hbl-cart-checkout-form" id="hblPlaceOrderForm">' +
        '<div style="font-size:0.8rem;color:#1a6b3c;font-weight:800;">Signed in as ' + esc(user.email) + '</div>' +
        '<input type="text" id="coName" class="v2-input" placeholder="Full Name *" value="' + esc(preName) + '" required />' +
        '<input type="tel" id="coMobile" class="v2-input" placeholder="10-digit WhatsApp / Mobile *" maxlength="10" required />' +
        '<textarea id="coAddress" class="v2-input" rows="2" placeholder="Delivery Address & Pincode *" required></textarea>' +
        '<input type="text" id="coNotes" class="v2-input" placeholder="Notes (optional — party date, special request)" />' +
        '<p id="coError" class="v2-error" style="display:none;"></p>' +
        '<button type="submit" class="v2-btn-primary" style="width:100%;" id="coSubmitBtn">Place Order (No Payment) ✅</button>' +
        '<button type="button" class="v2-btn-secondary" style="width:100%;" id="hblBackCartBtn">← Back to Cart</button>' +
      '</form>';
    footEl.innerHTML = footerHtml;
    global.document.getElementById('hblBackCartBtn').onclick = function () { _showCheckout = false; renderDrawer(); };
    global.document.getElementById('hblPlaceOrderForm').addEventListener('submit', handlePlaceOrder);
  }

  async function uploadPrivatePhoto(client, uid, file) {
    var allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (allowed.indexOf(file.type) === -1) {
      throw new Error('Only JPEG, PNG, or WebP photos are supported.');
    }
    if (file.size > 5 * 1024 * 1024) {
      throw new Error('Child photo must be under 5 MB.');
    }
    var ext = file.type === 'image/png' ? 'png' : (file.type === 'image/webp' ? 'webp' : 'jpg');
    var path = uid + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
    var up = await client.storage.from('child-photos').upload(path, file, {
      contentType: file.type,
      upsert: false
    });
    if (up.error) throw up.error;
    return path;
  }

  async function handlePlaceOrder(e) {
    e.preventDefault();
    var errEl = global.document.getElementById('coError');
    var btn = global.document.getElementById('coSubmitBtn');
    errEl.style.display = 'none';

    var name = (global.document.getElementById('coName').value || '').trim();
    var mobile = (global.document.getElementById('coMobile').value || '').replace(/[^0-9]/g, '');
    var address = (global.document.getElementById('coAddress').value || '').trim();
    var notes = (global.document.getElementById('coNotes').value || '').trim();

    if (!name || mobile.length !== 10 || !address) {
      errEl.textContent = 'Please enter your name, a valid 10-digit mobile number, and delivery address.';
      errEl.style.display = 'block';
      return;
    }

    var client = global.HBLAuth.getClient();
    var user = await global.HBLAuth.getUser();
    if (!client || !user) {
      errEl.textContent = 'Please sign in with Google first.';
      errEl.style.display = 'block';
      return;
    }

    btn.disabled = true;
    btn.textContent = 'Placing order...';

    try {
      var items = loadCart();

      // Upload any pending private child photos ONCE (avoid re-uploading on retry!)
      for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (it.book_type === 'customized' && !it.child_photo_path) {
          var pending = _pendingFiles[it.cart_key];
          if (!pending) {
            throw new Error('Please re-select the child photo for "' + it.title + '" before placing your order.');
          }
          if (_uploadingKeys[it.cart_key]) continue;
          _uploadingKeys[it.cart_key] = true;
          try {
            it.child_photo_path = await uploadPrivatePhoto(client, user.id, pending);
            delete _pendingFiles[it.cart_key];
            saveCart(items);
          } finally {
            delete _uploadingKeys[it.cart_key];
          }
        }
      }

      var rpcItems = items.map(function (it) {
        return {
          item_kind: it.item_kind,
          variant_id: it.variant_id || null,
          legacy_item_id: it.legacy_item_id || null,
          quantity: Number(it.quantity) || 1,
          child_name: it.child_name || null,
          child_photo_path: it.child_photo_path || null,
          personalization_notes: it.personalization_notes || null
        };
      });

      var attr = (global.HBLTracker && global.HBLTracker.getAttribution) ? global.HBLTracker.getAttribution() : {};

      var res = await client.rpc('place_order', {
        p_customer: {
          name: name,
          mobile: mobile,
          address: address,
          notes: notes
        },
        p_items: rpcItems,
        p_attribution: {
          traffic_source: attr.traffic_source || 'Direct',
          utm_campaign: attr.utm_campaign || ''
        }
      });

      if (res.error) throw res.error;
      var order = res.data;

      // Send email notification via FormSubmit AJAX (NEVER send photo binary or signed URLs!)
      var emailStatus = 'failed';
      try {
        var endpoint = (global.HBL_CONFIG && global.HBL_CONFIG.ORDER_EMAIL_ENDPOINT) || 'https://formsubmit.co/ajax/honeybeelearning.co@gmail.com';
        var itemLines = (order.items || []).map(function (li) {
          return li.title + ' x' + li.quantity + ' = ₹' + li.line_total_inr + (li.has_photo ? ' [Private photo in Admin Orders]' : '');
        }).join('\n');
        var emailRes = await global.fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            _subject: 'New Order ' + order.order_ref + ' — HoneyBee Learning (₹' + order.total_inr + ')',
            OrderRef: order.order_ref,
            CustomerName: name,
            CustomerEmail: order.customer_email,
            Mobile: mobile,
            Address: address,
            TotalINR: '₹' + order.total_inr,
            Items: itemLines,
            Notes: notes || 'None',
            AdminNote: 'Open Admin Dashboard → Orders (after Google Sign-In) to view any private child cover photos.'
          })
        });
        emailStatus = emailRes.ok ? 'sent' : 'failed';
      } catch (_) {
        emailStatus = 'failed';
      }

      try {
        await client.rpc('mark_order_email_status', {
          p_order_id: order.order_id,
          p_status: emailStatus
        });
      } catch (_) {}

      trackSafe('order_placed', {
        order_ref: order.order_ref,
        item_count: totalCount(items),
        total_inr: order.total_inr
      });

      _lastOrderSuccess = {
        order_ref: order.order_ref,
        total_inr: order.total_inr,
        email_status: emailStatus
      };
      _showCheckout = false;
      saveCart([]);
      renderDrawer();
    } catch (err) {
      errEl.textContent = (err && err.message) ? err.message : 'Could not place order. Please try again.';
      errEl.style.display = 'block';
      btn.disabled = false;
      btn.textContent = 'Place Order (No Payment) ✅';
    }
  }

  global.HBLCart = {
    addItem: addItem,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    getItems: loadCart,
    uploadPrivatePhoto: uploadPrivatePhoto
  };

  function boot() {
    ensureDrawerDom();
    updateCartBadge();
    if (global.location.hash === '#open-cart') {
      _showCheckout = true;
      openDrawer();
    }
  }

  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
