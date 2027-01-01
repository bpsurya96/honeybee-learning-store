/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Shared Admin Portal Core Runtime
   Auth guard, layout chrome, notifications, drawer, confirm modal,
   CSV export, formatting & utility helpers.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var _readyCallbacks = [];
  var _state = {
    booted: false,
    user: null,
    role: 'admin',
    isOwner: false,
    admins: []
  };
  var _confirmResolver = null;
  var _toastTimer = null;

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  function url(path) {
    var p = String(path || '');
    return basePath() + (p.startsWith('/') ? p : '/' + p);
  }

  function client() {
    return global.HBLAuth ? global.HBLAuth.getClient() : null;
  }

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function fmtINR(val) {
    return '₹' + Number(val || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }

  function fmtNum(val) {
    return Number(val || 0).toLocaleString('en-IN');
  }

  function fmtDate(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (_) {
      return String(iso);
    }
  }

  function fmtDateTime(iso) {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
    } catch (_) {
      return String(iso);
    }
  }

  function fmtDuration(sec) {
    var s = Math.max(0, Math.round(Number(sec || 0)));
    if (s < 60) return s + 's';
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + 'm ' + (r < 10 ? '0' : '') + r + 's';
  }

  function debounce(fn, ms) {
    var t;
    return function () {
      var args = arguments;
      var ctx = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(ctx, args); }, ms || 220);
    };
  }

  function toast(msg, kind) {
    var el = document.getElementById('hbaToast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'hba-toast show' + (kind === 'err' || kind === true ? ' err' : (kind === 'ok' ? ' ok' : ''));
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function () { el.className = 'hba-toast'; }, 3400);
  }

  function statusBadge(status) {
    var st = String(status || '').toLowerCase();
    var label = st.replace(/_/g, ' ') || '—';
    var cls = '';
    if (['completed', 'confirmed', 'approved', 'paid', 'sent', 'active', 'earn', 'ready', 'payment_confirmed', 'packed', 'shipped', 'delivered'].indexOf(st) !== -1) cls = 'green';
    else if (['pending', 'processing', 'sending', 'adjust', 'order_received', 'production_started', 'in_production', 'quality_check', 'packing', 'awaiting', 'on_hold'].indexOf(st) !== -1) cls = 'amber';
    else if (['unpaid'].indexOf(st) !== -1) cls = 'blue';
    else if (['cancelled', 'rejected', 'failed', 'refunded', 'redeem', 'reversal', 'expired'].indexOf(st) !== -1) cls = 'red';
    return '<span class="hba-badge ' + cls + '">' + esc(label) + '</span>';
  }

  function confirmAction(opts) {
    opts = opts || {};
    var modal = document.getElementById('hbaConfirmModal');
    if (!modal) return Promise.resolve(global.confirm(opts.message || 'Are you sure?'));
    if (_confirmResolver) {
      var prev = _confirmResolver;
      _confirmResolver = null;
      prev(false);
    }
    document.getElementById('hbaConfirmTitle').textContent = opts.title || 'Confirm action';
    document.getElementById('hbaConfirmMessage').textContent = opts.message || 'Are you sure you want to continue?';
    var okBtn = document.getElementById('hbaConfirmOk');
    okBtn.textContent = opts.confirmText || 'Confirm';
    okBtn.className = 'hba-btn ' + (opts.danger === false ? 'hba-btn-primary' : 'hba-btn-danger');
    modal.style.display = 'flex';
    return new Promise(function (resolve) { _confirmResolver = resolve; });
  }

  function resolveConfirm(val) {
    var modal = document.getElementById('hbaConfirmModal');
    if (modal) modal.style.display = 'none';
    if (_confirmResolver) {
      var r = _confirmResolver;
      _confirmResolver = null;
      r(Boolean(val));
    }
  }

  function openDrawer(opts) {
    opts = opts || {};
    document.getElementById('hbaDrawerTitle').textContent = opts.title || 'Details';
    document.getElementById('hbaDrawerSubtitle').textContent = opts.subtitle || '';
    document.getElementById('hbaDrawerBody').innerHTML = opts.bodyHtml || '';
    var dr = document.getElementById('hbaDrawer');
    if (dr) dr.classList.toggle('is-wide', Boolean(opts.wide));
    var foot = document.getElementById('hbaDrawerFoot');
    if (opts.footerHtml) {
      foot.innerHTML = opts.footerHtml;
      foot.style.display = 'flex';
    } else {
      foot.innerHTML = '';
      foot.style.display = 'none';
    }
    document.getElementById('hbaDrawerBackdrop').style.display = 'block';
    dr.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }

  function closeDrawer() {
    var bd = document.getElementById('hbaDrawerBackdrop');
    var dr = document.getElementById('hbaDrawer');
    if (bd) bd.style.display = 'none';
    if (dr) {
      dr.style.display = 'none';
      dr.classList.remove('is-wide');
    }
    document.body.style.overflow = '';
  }

  function csvExport(filename, headers, rows) {
    function cell(v) {
      var s = String(v == null ? '' : v);
      // Neutralize spreadsheet formula injection (CSV Injection)
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      if (/[",\n\r]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
      return s;
    }
    var lines = [headers.map(cell).join(',')];
    rows.forEach(function (r) { lines.push(r.map(cell).join(',')); });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 300);
  }

  function showGate(mode, msg) {
    var map = {
      loading: 'hbaLoadingGate',
      login: 'hbaLoginGate',
      denied: 'hbaDeniedGate',
      setup: 'hbaSetupGate',
      app: 'hbaApp'
    };
    Object.keys(map).forEach(function (k) {
      var el = document.getElementById(map[k]);
      if (!el) return;
      el.style.display = k === mode ? (k === 'app' ? 'flex' : 'flex') : 'none';
    });
    if (mode === 'denied' && msg) {
      var m = document.getElementById('hbaDeniedMsg');
      if (m) m.textContent = msg;
    }
  }

  async function loadNotifications() {
    var c = client();
    var listEl = document.getElementById('hbaNotifList');
    var badgeEl = document.getElementById('hbaNotifBadge');
    if (!c || !listEl) return;

    try {
      var res = await c.rpc('get_v2_dashboard_summary', { p_days: 30 });
      if (res.error || !res.data) {
        listEl.innerHTML = '<p class="hba-muted-sm">No notifications available.</p>';
        return;
      }
      var d = res.data;
      var items = [];
      if (d.pending_orders > 0) items.push({ label: 'Pending orders to review', count: d.pending_orders, href: url('/admin/orders#pending'), cls: 'amber' });
      if (d.failed_notifications > 0) items.push({ label: 'Failed email / Telegram notifications', count: d.failed_notifications, href: url('/admin/settings#telegram'), cls: 'red' });
      if (d.pending_reviews > 0) items.push({ label: 'Reviews awaiting moderation', count: d.pending_reviews, href: url('/admin/reviews'), cls: 'purple' });
      if ((d.low_stock_variants || 0) + (d.out_of_stock_variants || 0) > 0) {
        items.push({ label: 'Low / out-of-stock variants', count: (d.low_stock_variants || 0) + (d.out_of_stock_variants || 0), href: url('/admin/inventory#stock'), cls: 'red' });
      }
      var total = items.reduce(function (s, it) { return s + Number(it.count || 0); }, 0);
      if (badgeEl) {
        badgeEl.textContent = total > 99 ? '99+' : String(total);
        badgeEl.style.display = total > 0 ? 'inline-flex' : 'none';
      }
      listEl.innerHTML = items.length
        ? items.map(function (it) {
            return '<a class="hba-notif-item" href="' + esc(it.href) + '"><span>' + esc(it.label) + '</span><span class="hba-badge ' + it.cls + '">' + esc(it.count) + '</span></a>';
          }).join('')
        : '<p class="hba-muted-sm" style="padding:8px;">All caught up — no pending alerts.</p>';
    } catch (_) {
      listEl.innerHTML = '<p class="hba-muted-sm">Unable to load notifications.</p>';
    }
  }

  function bindChrome() {
    // Submenu toggles
    document.querySelectorAll('[data-submenu-toggle]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var group = btn.closest('.hba-nav-group');
        if (!group) return;
        var open = group.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });
    });

    // Mobile sidebar drawer
    var sidebar = document.getElementById('hbaSidebar');
    var backdrop = document.getElementById('hbaSidebarBackdrop');
    var openBtn = document.getElementById('hbaSidebarOpen');
    var closeBtn = document.getElementById('hbaSidebarClose');
    function setSidebar(open) {
      if (sidebar) sidebar.classList.toggle('open', open);
      if (backdrop) backdrop.classList.toggle('open', open);
    }
    if (openBtn) openBtn.addEventListener('click', function () { setSidebar(true); });
    if (closeBtn) closeBtn.addEventListener('click', function () { setSidebar(false); });
    if (backdrop) backdrop.addEventListener('click', function () { setSidebar(false); });
    document.querySelectorAll('.hba-submenu-link').forEach(function (link) {
      link.addEventListener('click', function () { setSidebar(false); });
    });

    // Popovers (Notifications & Profile)
    var notifBtn = document.getElementById('hbaNotifBtn');
    var notifMenu = document.getElementById('hbaNotifMenu');
    var profBtn = document.getElementById('hbaProfileBtn');
    var profMenu = document.getElementById('hbaProfileMenu');
    function closePopovers() {
      if (notifMenu) notifMenu.style.display = 'none';
      if (profMenu) profMenu.style.display = 'none';
      if (notifBtn) notifBtn.setAttribute('aria-expanded', 'false');
      if (profBtn) profBtn.setAttribute('aria-expanded', 'false');
    }
    if (notifBtn && notifMenu) {
      notifBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var show = notifMenu.style.display === 'none';
        closePopovers();
        notifMenu.style.display = show ? 'block' : 'none';
        notifBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
      });
    }
    if (profBtn && profMenu) {
      profBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var show = profMenu.style.display === 'none';
        closePopovers();
        profMenu.style.display = show ? 'block' : 'none';
        profBtn.setAttribute('aria-expanded', show ? 'true' : 'false');
      });
    }
    document.addEventListener('click', closePopovers);

    // Confirm modal & drawer controls
    var cClose = document.getElementById('hbaConfirmClose');
    var cCancel = document.getElementById('hbaConfirmCancel');
    var cOk = document.getElementById('hbaConfirmOk');
    if (cClose) cClose.addEventListener('click', function () { resolveConfirm(false); });
    if (cCancel) cCancel.addEventListener('click', function () { resolveConfirm(false); });
    if (cOk) cOk.addEventListener('click', function () { resolveConfirm(true); });

    var dClose = document.getElementById('hbaDrawerClose');
    var dBack = document.getElementById('hbaDrawerBackdrop');
    if (dClose) dClose.addEventListener('click', closeDrawer);
    if (dBack) dBack.addEventListener('click', closeDrawer);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var modal = document.getElementById('hbaConfirmModal');
        if (modal && modal.style.display !== 'none') {
          resolveConfirm(false);
          return;
        }
        closePopovers();
        closeDrawer();
      }
    });

    // Auth buttons
    var googleBtn = document.getElementById('hbaGoogleSignInBtn');
    if (googleBtn) {
      googleBtn.addEventListener('click', function () {
        var errEl = document.getElementById('hbaLoginErr');
        if (errEl) errEl.style.display = 'none';
        googleBtn.disabled = true;
        var returnTo = (global.location.pathname || '/admin').replace(/^\/+/, '') + (global.location.search || '') + (global.location.hash || '');
        global.HBLAuth.signInWithGoogle(returnTo).catch(function (err) {
          googleBtn.disabled = false;
          if (errEl) {
            errEl.textContent = (err && err.message) || 'Sign-in failed.';
            errEl.style.display = 'block';
          }
        });
      });
    }
    document.querySelectorAll('[data-hba-logout]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        global.HBLAuth.signOut('admin');
      });
    });
  }

  function highlightActiveSublink() {
    var hash = (global.location.hash || '').replace(/^#/, '');
    document.querySelectorAll('.hba-submenu-link').forEach(function (a) {
      var href = a.getAttribute('href') || '';
      var parts = href.split('#');
      var linkPath = parts[0].replace(/\/$/, '');
      var curPath = global.location.pathname.replace(/\/$/, '').replace(/\.html$/, '');
      var match = (linkPath === curPath) && hash && parts[1] === hash;
      a.classList.toggle('active', Boolean(match));
    });
  }

  function onReady(cb) {
    if (typeof cb !== 'function') return;
    if (_state.booted) cb(_state);
    else _readyCallbacks.push(cb);
  }

  async function boot() {
    bindChrome();
    global.addEventListener('hashchange', highlightActiveSublink);

    if (!global.HBLAuth || !global.HBLAuth.isConfigured()) {
      showGate('setup');
      return;
    }

    var user = await global.HBLAuth.getUser();
    if (!user) {
      showGate('login');
      return;
    }

    var c = client();
    var chk = await c.rpc('is_hbl_admin');
    if (chk.error) {
      showGate('denied', 'Could not verify admin access due to a network or server error (' + (chk.error.message || 'Please retry') + '). Refresh the page to try again.');
      return;
    }
    if (!chk.data) {
      showGate('denied', 'Signed in as ' + user.email + ', which is not an active admin in public.admin_allowlist.');
      return;
    }

    if (global.HBLAuth.onAuthChange && !_state.authWatchBound) {
      _state.authWatchBound = true;
      global.HBLAuth.onAuthChange(function (event, session) {
        if (event === 'SIGNED_OUT' || !session || !session.user) {
          _state.user = null;
          _state.booted = false;
          closeDrawer();
          showGate('login');
        }
      });
    }

    // Load admin profile & directory (RLS allows active admins to read directory)
    var [ownerRes, listRes] = await Promise.all([
      c.rpc('is_hbl_owner'),
      c.from('admin_allowlist').select('email, role, display_name, is_active').order('role', { ascending: false })
    ]);
    _state.user = user;
    _state.isOwner = Boolean(!ownerRes.error && ownerRes.data);
    _state.admins = (!listRes.error && Array.isArray(listRes.data)) ? listRes.data : [];
    var me = _state.admins.find(function (a) { return String(a.email).toLowerCase() === String(user.email).toLowerCase(); });
    _state.role = me ? me.role : (_state.isOwner ? 'owner' : 'admin');

    var meta = user.user_metadata || {};
    var displayName = (me && me.display_name) || meta.full_name || meta.name || user.email.split('@')[0];
    var nameEl = document.getElementById('hbaProfileName');
    var roleEl = document.getElementById('hbaProfileRole');
    var emailEl = document.getElementById('hbaProfileEmail');
    var avEl = document.getElementById('hbaProfileAvatar');
    if (nameEl) nameEl.textContent = displayName;
    if (roleEl) roleEl.textContent = _state.role;
    if (emailEl) emailEl.textContent = user.email;
    if (avEl) avEl.textContent = String(displayName || 'A').charAt(0).toUpperCase();

    _state.booted = true;
    showGate('app');
    highlightActiveSublink();
    loadNotifications();

    _readyCallbacks.forEach(function (cb) {
      try { cb(_state); } catch (e) { console.error(e); }
    });
  }

  function warnIfTruncated(target, count, limit, label) {
    var el = typeof target === 'string' ? document.getElementById(target) : target;
    if (!el) return;
    var parent = el.parentElement || el;
    var key = 'data-trunc-warn-' + String(label || 'rows').replace(/[^a-z0-9]/gi, '_').toLowerCase();
    var existing = parent.querySelector('[' + key + ']');
    if (existing) existing.remove();
    if (Number(count) >= Number(limit)) {
      var banner = document.createElement('div');
      banner.setAttribute(key, '1');
      banner.className = 'hba-alert warn';
      banner.style.margin = '0 0 12px';
      banner.textContent = 'Showing first ' + limit + ' ' + label + ' (results may be truncated). Narrow filters or export/archive older records.';
      parent.insertBefore(banner, el);
    }
  }

  global.HBLAdmin = {
    onReady: onReady,
    client: client,
    url: url,
    esc: esc,
    fmtINR: fmtINR,
    fmtNum: fmtNum,
    fmtDate: fmtDate,
    fmtDateTime: fmtDateTime,
    fmtDuration: fmtDuration,
    debounce: debounce,
    toast: toast,
    statusBadge: statusBadge,
    confirm: confirmAction,
    openDrawer: openDrawer,
    closeDrawer: closeDrawer,
    csvExport: csvExport,
    warnIfTruncated: warnIfTruncated,
    refreshNotifications: loadNotifications,
    getState: function () { return _state; }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
