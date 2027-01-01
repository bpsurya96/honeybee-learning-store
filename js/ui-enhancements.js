/* ═══════════════════════════════════════════════════════════════════════════
   HoneyBee Learning — Presentation-Only UI Micro-Interactions
   STRICTLY VISUAL: observes existing DOM updates & user clicks only.
   Never alters cart logic, storage, pricing, IDs, or checkout behavior.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var prefersReduced = function () {
    return global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  };

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  /* ─── 1. Sticky Header Elevation on Scroll ─── */
  function initHeaderScroll() {
    var header = document.querySelector('.hb-top-header');
    if (!header) return;
    var ticking = false;
    function update() {
      header.classList.toggle('is-scrolled', global.scrollY > 12);
      ticking = false;
    }
    global.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        global.requestAnimationFrame(update);
      }
    }, { passive: true });
    update();
  }

  /* ─── 2. Non-Blocking Confirmation Toast ─── */
  var _toastTimer = null;
  function showToast(message, showCartLink) {
    var wrap = document.getElementById('hbToastWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'hbToastWrap';
      wrap.className = 'hb-toast-wrap';
      wrap.setAttribute('aria-live', 'polite');
      wrap.setAttribute('role', 'status');
      document.body.appendChild(wrap);
    }

    // Replace existing toast so rapid adds stay crisp
    wrap.innerHTML = '';
    var toast = document.createElement('div');
    toast.className = 'hb-toast';

    var icon = document.createElement('span');
    icon.className = 'hb-toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '✓';
    toast.appendChild(icon);

    var txt = document.createElement('span');
    txt.textContent = message;
    toast.appendChild(txt);

    if (showCartLink && !/\/cart(\.html)?$/i.test(global.location.pathname)) {
      var link = document.createElement('a');
      link.href = basePath() + '/cart.html';
      link.className = 'hb-toast-link';
      link.textContent = 'View Cart →';
      toast.appendChild(link);
    }

    wrap.appendChild(toast);

    if (_toastTimer) clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function () {
      toast.classList.add('is-leaving');
      setTimeout(function () {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 200);
    }, 2400);
  }

  /* ─── 3. Cart Badge Bounce & Wiggle on Count Increase ─── */
  function triggerCartBounce() {
    if (prefersReduced()) return;
    var els = [
      document.getElementById('hbCartCount'),
      document.getElementById('hbMobileCartCount'),
      document.getElementById('hbCartLink')
    ];
    els.forEach(function (el) {
      if (!el) return;
      el.classList.remove('is-bouncing');
      // Force reflow to restart animation smoothly
      void el.offsetWidth;
      el.classList.add('is-bouncing');
      setTimeout(function () { el.classList.remove('is-bouncing'); }, 460);
    });
  }

  var _lastCartCount = null;
  var _pendingAddBtn = null;
  var _pendingAddTimer = null;

  function clearPendingAddBtn() {
    if (_pendingAddTimer) { clearTimeout(_pendingAddTimer); _pendingAddTimer = null; }
    _pendingAddBtn = null;
  }

  function flashConfirmedAddBtn() {
    var btn = _pendingAddBtn;
    clearPendingAddBtn();
    if (!btn || !btn.isConnected || btn.disabled) return;
    btn.classList.add('hb-btn-added');
    setTimeout(function () {
      if (btn) btn.classList.remove('hb-btn-added');
    }, 650);
  }

  function initCartObserver() {
    var countEl = document.getElementById('hbCartCount');
    if (!countEl) return;
    var booted = false;

    function parseNum(el) {
      var n = parseInt(String(el.textContent || '').trim(), 10);
      return isNaN(n) ? 0 : n;
    }

    _lastCartCount = parseNum(countEl);
    // Short boot window so localStorage badge hydration never triggers a toast,
    // while fast early user clicks still receive immediate feedback.
    setTimeout(function () {
      _lastCartCount = parseNum(countEl);
      booted = true;
    }, 250);

    var observer = new MutationObserver(function () {
      var next = parseNum(countEl);
      if (booted && _lastCartCount !== null && next > _lastCartCount) {
        triggerCartBounce();
        flashConfirmedAddBtn();
        var diff = next - _lastCartCount;
        showToast(diff > 1 ? ('Added ' + diff + ' items to cart') : 'Added to cart', true);
      }
      _lastCartCount = next;
    });

    observer.observe(countEl, { childList: true, characterData: true, subtree: true });
  }

  /* ─── 4. Tactile Visual Feedback ONLY After Confirmed Cart Increase ─── */
  function initAddButtonFeedback() {
    document.addEventListener('click', function (ev) {
      var target = ev.target && ev.target.closest
        ? ev.target.closest('[data-quick-add], [data-ds-add], [data-okm-add], [data-ch-add], [data-rg-add], [data-add-cart], #pdAddCartBtn, #colCartBtn, #rgbAddCartBtn')
        : null;
      if (!target || target.disabled) return;

      // Do NOT flash success here — wait for actual cart count increase so
      // failed/blocked adds never show false success feedback.
      clearPendingAddBtn();
      _pendingAddBtn = target;
      _pendingAddTimer = setTimeout(clearPendingAddBtn, 450);
    }, { capture: true, passive: true });
  }

  /* ─── 5. Smooth Gallery Image Transition on Product Detail ─── */
  function initGalleryTransition() {
    document.addEventListener('click', function (ev) {
      var thumb = ev.target && ev.target.closest ? ev.target.closest('[data-pd-thumb]') : null;
      if (!thumb || prefersReduced()) return;
      var mainImg = document.getElementById('pdMainImg');
      if (!mainImg) return;
      mainImg.classList.remove('hb-img-switching');
      void mainImg.offsetWidth;
      mainImg.classList.add('hb-img-switching');
      setTimeout(function () { mainImg.classList.remove('hb-img-switching'); }, 350);
    }, { passive: true });
  }

  /* ─── 6. Subtle Quantity Change Pop in Cart ─── */
  function initQtyFeedback() {
    document.addEventListener('click', function (ev) {
      var btn = ev.target && ev.target.closest ? ev.target.closest('[data-inc], [data-dec]') : null;
      if (!btn || prefersReduced()) return;
      var key = btn.getAttribute('data-inc') || btn.getAttribute('data-dec');
      if (!key) return;
      // Wait for existing cart re-render tick, then pop the updated qty number
      setTimeout(function () {
        var matching = document.querySelectorAll('[data-inc="' + CSS.escape(key) + '"]');
        matching.forEach(function (incBtn) {
          var span = incBtn.parentElement && incBtn.parentElement.querySelector('span');
          if (!span) return;
          span.classList.remove('is-popping');
          void span.offsetWidth;
          span.classList.add('is-popping');
          setTimeout(function () { span.classList.remove('is-popping'); }, 260);
        });
      }, 20);
    }, { passive: true });
  }

  /* ─── 7. Progressive Section Reveal (Respects Reduced Motion) ─── */
  function initScrollReveal() {
    if (prefersReduced() || !('IntersectionObserver' in global)) return;
    var sections = document.querySelectorAll(
      'main.sf-compact-home > section:not(#heroCarousel):not(.hb-trust-strip), .tb-matcher-sec, .tb-section, .ds-section, .okm-section, .ch-section, .rg-section, .rgc-section, .ab-body > section'
    );
    if (!sections.length) return;

    var vh = global.innerHeight || 800;
    var targets = [];
    sections.forEach(function (sec) {
      var rect = sec.getBoundingClientRect();
      // Only animate sections initially below the fold so above-the-fold stays instant
      if (rect.top > vh * 0.92) {
        sec.classList.add('hb-reveal');
        targets.push(sec);
      }
    });
    if (!targets.length) return;

    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          io.unobserve(entry.target);
        }
      });
    }, { threshold: 0.04, rootMargin: '0px 0px -16px 0px' });

    targets.forEach(function (el) { io.observe(el); });

    // Safety fallback: ensure no section can ever remain stuck hidden
    setTimeout(function () {
      targets.forEach(function (el) {
        if (!el.classList.contains('is-visible')) {
          el.classList.add('is-visible');
          io.unobserve(el);
        }
      });
    }, 2000);
  }

  function boot() {
    initHeaderScroll();
    initCartObserver();
    initAddButtonFeedback();
    initGalleryTransition();
    initQtyFeedback();
    initScrollReveal();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
