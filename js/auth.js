/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning Store (v2) — Shared Supabase & Google Auth
   Google OAuth only. Real authorization is enforced by Supabase
   RLS & server-side RPCs (client allowlist check is UI-only).
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var RETURN_KEY = 'hbl_v2_auth_return';
  var _client = null;
  var _listeners = [];

  function getConfig() {
    return global.HBL_CONFIG || {};
  }

  function isConfigured() {
    var cfg = getConfig();
    var url = String(cfg.SUPABASE_URL || '').trim();
    var key = String(cfg.SUPABASE_ANON_KEY || '').trim();
    return Boolean(url && key && url.indexOf('YOUR_') === -1 && key.indexOf('YOUR_') === -1);
  }

  function getClient() {
    if (_client) return _client;
    if (!isConfigured()) return null;
    if (!global.supabase || typeof global.supabase.createClient !== 'function') return null;
    var cfg = getConfig();
    try {
      _client = global.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      });
      _client.auth.onAuthStateChange(function (event, session) {
        var user = session ? session.user : null;
        updateHeaderAuthUI(user);
        // Track real login / registration transitions once per session (non-spammy)
        if (event === 'SIGNED_IN' && user && global.HBLTracker) {
          try {
            var flagKey = 'hbl_tg_signin_' + user.id;
            if (!global.sessionStorage.getItem(flagKey)) {
              global.sessionStorage.setItem(flagKey, '1');
              var createdMs = user.created_at ? new Date(user.created_at).getTime() : 0;
              var isNewUser = createdMs > 0 && (Date.now() - createdMs) < 120000;
              var evName = isNewUser ? 'registration' : 'login';
              var attr = global.HBLTracker.getAttribution ? global.HBLTracker.getAttribution() : {};
              global.HBLTracker.track(evName, { dedupeKey: evName + '_' + user.id, keepalive: true });
              global.HBLTracker.notifyTelegram(evName, {
                traffic_source: attr.traffic_source || 'Direct'
              }, { accessToken: session.access_token, keepalive: true });
            }
          } catch (_) {}
        }
        _listeners.forEach(function (fn) {
          try { fn(user, session); } catch (_) {}
        });
      });
    } catch (e) {
      console.warn('Supabase client init failed:', e);
      return null;
    }
    return _client;
  }

  function getSiteBase() {
    if (typeof global.HBL_BASE_PATH === 'string') {
      return global.HBL_BASE_PATH.replace(/\/+$/, '');
    }
    var p = (global.location && global.location.pathname) || '/';
    // QA-Audit V2 BUG-036: Match /admin path segment boundary (do not match /products/admin-test)
    var m = p.match(/^(.*?)\/admin(?:\/|$|\.html$)/);
    if (m && m[1]) return m[1].replace(/\/+$/, '');
    return '';
  }

  function currentPagePath() {
    var p = (global.location && global.location.pathname) || '/';
    var base = getSiteBase();
    if (base && p.indexOf(base) === 0) p = p.slice(base.length) || '/';
    var rel = p.replace(/^\/+/, '');
    if (/^login(\.html|\/)?$/i.test(rel)) return '';
    return rel + ((global.location && global.location.search) || '') + ((global.location && global.location.hash) || '');
  }

  function buildLoginUrl() {
    var base = getSiteBase();
    var next = currentPagePath();
    return base + '/login.html' + (next ? ('?next=' + encodeURIComponent(next)) : '');
  }

  function sanitizeReturnPath(raw) {
    var fallback = 'index.html';
    if (!raw || typeof raw !== 'string') return fallback;
    var trimmed = raw.trim();
    // Allow only relative same-site paths (block backslashes, control chars, protocol-relative, and any URI scheme)
    if (/[\\\u0000-\u001f]/.test(trimmed)) return fallback;
    if (/^(https?:)?\/\//i.test(trimmed) || /^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return fallback;
    var cleaned = trimmed.replace(/^\/+/, '');
    if (!cleaned || /^login(\.html|\/)?(\?|#|$)/i.test(cleaned)) return fallback;
    return cleaned;
  }

  function consumeReturnPath() {
    try {
      var val = global.sessionStorage.getItem(RETURN_KEY);
      if (val) global.sessionStorage.removeItem(RETURN_KEY);
      return val ? sanitizeReturnPath(val) : '';
    } catch (_) {
      return '';
    }
  }

  function isAdminEmail(email) {
    if (!email) return false;
    var list = (getConfig().ADMIN_EMAILS || []).map(function (e) { return String(e).toLowerCase().trim(); });
    return list.indexOf(String(email).toLowerCase().trim()) !== -1;
  }

  function isAdmin(user) {
    return Boolean(user && user.email && isAdminEmail(user.email));
  }

  async function getSession() {
    var client = getClient();
    if (!client) return null;
    try {
      var res = await client.auth.getSession();
      return (res && res.data) ? res.data.session : null;
    } catch (_) {
      return null;
    }
  }

  async function getUser() {
    var session = await getSession();
    return session ? session.user : null;
  }

  async function signInWithGoogle(returnTo) {
    var client = getClient();
    if (!client) {
      throw new Error('Supabase v2 project is not configured yet. Add your new SUPABASE_URL and SUPABASE_ANON_KEY in js/supabase-config.js.');
    }
    var defaultNext = (global.location.pathname || '/index.html').replace(/^\/+/, '') + (global.location.search || '') + (global.location.hash || '');
    var safeNext = sanitizeReturnPath(returnTo || defaultNext);
    try {
      global.sessionStorage.setItem(RETURN_KEY, safeNext);
    } catch (_) {}

    var base = getSiteBase();
    var redirectUrl = global.location.origin + base + '/login.html';
    var res = await client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: redirectUrl,
        queryParams: {
          prompt: 'select_account'
        }
      }
    });
    if (res.error) {
      if (global.HBLTracker && global.HBLTracker.notifyTelegram) {
        global.HBLTracker.notifyTelegram('auth_error', { error: res.error.message || 'OAuth sign-in failed' });
      }
      throw res.error;
    }
    return res.data;
  }

  async function signOut(redirectTo) {
    var client = getClient();
    if (client) {
      try {
        var sess = await getSession();
        if (sess && sess.user && global.HBLTracker) {
          try { global.sessionStorage.removeItem('hbl_tg_signin_' + sess.user.id); } catch (_) {}
          global.HBLTracker.track('logout', { keepalive: true });
          global.HBLTracker.notifyTelegram('logout', {}, { accessToken: sess.access_token, keepalive: true });
        }
        await client.auth.signOut();
      } catch (_) {}
    }
    // QA-Audit V2 BUG-036: Clear cached customer PII from browser storage on sign-out
    try {
      global.localStorage.removeItem('hbl_saved_mobile');
      global.localStorage.removeItem('hbl_saved_address');
      global.sessionStorage.removeItem('hbl_last_order');
    } catch (_) {}
    updateHeaderAuthUI(null);
    if (redirectTo) {
      var safe = sanitizeReturnPath(redirectTo);
      var base = getSiteBase();
      global.location.href = (base ? base : '') + '/' + safe;
    }
  }

  function onAuthChange(cb) {
    if (typeof cb === 'function') _listeners.push(cb);
  }

  function updateHeaderAuthUI(user) {
    var base = getSiteBase();
    var signInLink = global.document.getElementById('hbAuthLink');
    var profileDd = global.document.getElementById('hbProfileDd');
    var profileName = global.document.getElementById('hbProfileName');
    var profileEmail = global.document.getElementById('hbProfileEmail');
    var headerAdmin = global.document.getElementById('hbHeaderAdminLink');
    var drawerAuth = global.document.getElementById('hbDrawerAuthLink');
    var drawerProfile = global.document.getElementById('hbDrawerProfileLinks');
    var drawerAdmin = global.document.getElementById('hbDrawerAdminLink');

    if (user && user.email) {
      var meta = user.user_metadata || {};
      var full = String(meta.full_name || meta.name || user.email.split('@')[0] || 'User').trim();
      var shortName = full.split(/\s+/)[0].slice(0, 14);
      var initial = (full.charAt(0) || 'U').toUpperCase();
      var admin = isAdmin(user);
      var profileBtn = global.document.getElementById('hbProfileBtn');

      if (signInLink) signInLink.style.display = 'none';
      if (profileDd) profileDd.style.display = 'block';
      if (profileName) profileName.textContent = initial;
      if (profileBtn) {
        profileBtn.setAttribute('aria-label', shortName + ' — Account menu');
        profileBtn.setAttribute('title', shortName + ' (' + user.email + ')');
      }
      if (profileEmail) profileEmail.textContent = user.email;
      if (headerAdmin) headerAdmin.style.display = admin ? 'flex' : 'none';
      if (drawerAuth) drawerAuth.style.display = 'none';
      if (drawerProfile) drawerProfile.style.display = 'block';
      if (drawerAdmin) drawerAdmin.style.display = admin ? 'block' : 'none';
    } else {
      var loginHref = buildLoginUrl();
      if (signInLink) { signInLink.style.display = 'inline-flex'; signInLink.href = loginHref; }
      if (profileDd) profileDd.style.display = 'none';
      if (drawerAuth) { drawerAuth.style.display = 'block'; drawerAuth.href = loginHref; }
      if (drawerProfile) drawerProfile.style.display = 'none';
      // Ensure footer / inline login links without an explicit ?next= preserve the current page
      if (currentPagePath()) {
        global.document.querySelectorAll('a[href$="/login.html"], a[href="login.html"]').forEach(function (a) {
          if (a.getAttribute('href').indexOf('next=') === -1) a.href = loginHref;
        });
      }
    }
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  global.HBLAuth = {
    isConfigured: isConfigured,
    getClient: getClient,
    getSession: getSession,
    getUser: getUser,
    isAdmin: isAdmin,
    signInWithGoogle: signInWithGoogle,
    signOut: signOut,
    onAuthChange: onAuthChange,
    sanitizeReturnPath: sanitizeReturnPath,
    consumeReturnPath: consumeReturnPath,
    buildLoginUrl: buildLoginUrl,
    updateHeaderAuthUI: updateHeaderAuthUI
  };

  function boot() {
    getUser().then(function (u) {
      updateHeaderAuthUI(u);
    });
  }

  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
