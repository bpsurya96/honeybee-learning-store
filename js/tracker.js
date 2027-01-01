/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Privacy-Safe First-Party Analytics Tracker
   Persists journey, visit, product & campaign events to Supabase
   and mirrors relevant events to GA4 / Meta Pixel.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var cfg = global.HBL_CONFIG || {};
  var SUPABASE_URL = cfg.SUPABASE_URL || '';
  var SUPABASE_ANON_KEY = cfg.SUPABASE_ANON_KEY || '';

  var KEY_VISITOR_ID = 'hbl_vid';
  var KEY_FIRST_SEEN = 'hbl_first_seen';
  var KEY_LAST_SESSION_END = 'hbl_last_sess_ts';
  var KEY_SESSION_ID = 'hbl_sid';
  var KEY_SESSION_TS = 'hbl_sid_ts';
  var KEY_SESSION_START = 'hbl_sid_start';
  var KEY_SESSION_ATTR = 'hbl_attr';
  var KEY_SESSION_DEDUPE = 'hbl_ev_dedupe';
  var KEY_OPT_OUT = 'hbl_tracking_optout';
  var KEY_QUEUE = 'hbl_event_queue';
  var KEY_ERR_COUNT = 'hbl_err_alert_cnt';

  var SESSION_TIMEOUT_MS = 30 * 60 * 1000;
  var HEARTBEAT_MIN_MS = 5000;
  var MAX_QUEUE_LEN = 25;
  var MAX_ERR_ALERTS_PER_SESSION = 3;

  var pageLoadId = Math.random().toString(36).slice(2, 10);
  var lastHeartbeatAt = 0;
  var memoryDedupe = new Set();
  var _cachedAuthToken = '';

  function safeStorage(storage, fn, fallback) {
    try {
      return fn(storage);
    } catch (_) {
      return fallback;
    }
  }

  function genId() {
    if (global.crypto && typeof global.crypto.randomUUID === 'function') {
      return global.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = (Math.random() * 16) | 0;
      var v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function isOptedOut() {
    if (global.navigator && global.navigator.doNotTrack === '1') return true;
    if (global.doNotTrack === '1') return true;
    return safeStorage(global.localStorage, function (s) {
      return s.getItem(KEY_OPT_OUT) === '1';
    }, false);
  }

  function setOptOut(disabled) {
    safeStorage(global.localStorage, function (s) {
      if (disabled) {
        s.setItem(KEY_OPT_OUT, '1');
        s.removeItem(KEY_QUEUE);
      } else {
        s.removeItem(KEY_OPT_OUT);
      }
    });
    var gaId = (cfg && cfg.GA4_MEASUREMENT_ID) || global.GA4_MEASUREMENT_ID || '';
    if (disabled && gaId) {
      global['ga-disable-' + gaId] = true;
    }
  }

  function isAdminOrExcludedPage() {
    var path = (global.location && global.location.pathname || '').toLowerCase();
    return path.indexOf('/admin') !== -1 || path.endsWith('admin.html');
  }

  function getOrCreateVisitor() {
    var now = Date.now();
    var vid = safeStorage(global.localStorage, function (s) {
      var existing = s.getItem(KEY_VISITOR_ID);
      if (!existing) {
        existing = genId();
        s.setItem(KEY_VISITOR_ID, existing);
        s.setItem(KEY_FIRST_SEEN, String(now));
      }
      return existing;
    }, genId());

    var firstSeen = safeStorage(global.localStorage, function (s) {
      return Number(s.getItem(KEY_FIRST_SEEN) || now);
    }, now);

    var lastSessEnd = safeStorage(global.localStorage, function (s) {
      return Number(s.getItem(KEY_LAST_SESSION_END) || 0);
    }, 0);

    return {
      visitorId: vid,
      firstSeen: firstSeen,
      hadPriorSession: lastSessEnd > 0 && (now - firstSeen > 60000)
    };
  }

  function getOrCreateSession(visitorInfo) {
    var now = Date.now();
    var existingSid = safeStorage(global.sessionStorage, function (s) {
      return s.getItem(KEY_SESSION_ID);
    }, null);
    var lastTs = safeStorage(global.sessionStorage, function (s) {
      return Number(s.getItem(KEY_SESSION_TS) || 0);
    }, 0);

    var isNewSession = !existingSid || (now - lastTs > SESSION_TIMEOUT_MS);
    var sid = isNewSession ? genId() : existingSid;
    var startTs = isNewSession ? now : safeStorage(global.sessionStorage, function (s) {
      return Number(s.getItem(KEY_SESSION_START) || now);
    }, now);

    safeStorage(global.sessionStorage, function (s) {
      s.setItem(KEY_SESSION_ID, sid);
      s.setItem(KEY_SESSION_TS, String(now));
      if (isNewSession) {
        s.setItem(KEY_SESSION_START, String(startTs));
        s.removeItem(KEY_SESSION_DEDUPE);
      }
    });

    if (isNewSession) {
      safeStorage(global.localStorage, function (s) {
        s.setItem(KEY_LAST_SESSION_END, String(now));
      });
    }

    return {
      sessionId: sid,
      isNewSession: isNewSession,
      startTs: startTs,
      isReturning: Boolean(visitorInfo.hadPriorSession)
    };
  }

  function normalizePath(pathname) {
    if (!pathname) return '/';
    return pathname.replace(/\/+$/, '') || '/';
  }

  function getAttribution() {
    var existing = safeStorage(global.sessionStorage, function (s) {
      var raw = s.getItem(KEY_SESSION_ATTR);
      return raw ? JSON.parse(raw) : null;
    }, null);

    var params = new URLSearchParams(global.location ? global.location.search : '');
    var utmSource = (params.get('utm_source') || '').trim();
    var utmMedium = (params.get('utm_medium') || '').trim();
    var utmCampaign = (params.get('utm_campaign') || '').trim();
    var utmContent = (params.get('utm_content') || '').trim();
    var utmTerm = (params.get('utm_term') || '').trim();
    var hasUtm = Boolean(utmSource || utmMedium || utmCampaign);

    if (existing && !hasUtm) {
      return existing;
    }

    var referrer = (global.document && global.document.referrer) || '';
    var refDomain = '';
    try {
      if (referrer) {
        var u = new URL(referrer);
        refDomain = u.hostname.replace(/^www\./, '').toLowerCase();
      }
    } catch (_) {
      refDomain = '';
    }

    var currentHost = (global.location && global.location.hostname || '').replace(/^www\./, '').toLowerCase();
    var isSelfReferral = refDomain && (
      refDomain === currentHost ||
      refDomain.indexOf('honeybeelearning') !== -1 ||
      refDomain === 'bpsurya96.github.io'
    );
    if (isSelfReferral) {
      referrer = '';
      refDomain = '';
    }

    var source = 'Direct';
    var srcLower = utmSource.toLowerCase();
    var medLower = utmMedium.toLowerCase();

    if (hasUtm) {
      if (srcLower.indexOf('chatgpt') !== -1 || srcLower.indexOf('openai') !== -1) source = 'ChatGPT Search';
      else if (srcLower.indexOf('perplexity') !== -1) source = 'Perplexity AI';
      else if (srcLower.indexOf('gemini') !== -1) source = 'Gemini AI';
      else if (srcLower.indexOf('claude') !== -1) source = 'Claude AI';
      else if (srcLower.indexOf('copilot') !== -1) source = 'Copilot AI';
      else if (srcLower.indexOf('insta') !== -1 || srcLower === 'ig') source = 'Instagram';
      else if (srcLower.indexOf('face') !== -1 || srcLower === 'fb') source = 'Facebook';
      else if (srcLower.indexOf('whats') !== -1 || srcLower === 'wa') source = 'Referral';
      else if (srcLower.indexOf('google') !== -1) source = (medLower === 'cpc' || medLower === 'paid') ? 'Google Ads' : 'Google Search';
      else if (medLower === 'social') source = 'Social Media';
      else source = 'Campaign';
    } else if (refDomain) {
      if (refDomain.indexOf('chatgpt.com') !== -1 || refDomain.indexOf('openai.com') !== -1) source = 'ChatGPT Search';
      else if (refDomain.indexOf('perplexity.ai') !== -1) source = 'Perplexity AI';
      else if (refDomain.indexOf('gemini.google.com') !== -1) source = 'Gemini AI';
      else if (refDomain.indexOf('claude.ai') !== -1) source = 'Claude AI';
      else if (refDomain.indexOf('copilot.microsoft.com') !== -1) source = 'Copilot AI';
      else if (refDomain.indexOf('google.') !== -1 || refDomain === 'google.com') source = 'Google Search';
      else if (refDomain.indexOf('bing.com') !== -1) source = 'Bing Search';
      else if (refDomain.indexOf('instagram.com') !== -1) source = 'Instagram';
      else if (refDomain.indexOf('facebook.com') !== -1 || refDomain === 'fb.me') source = 'Facebook';
      
      else if (
        refDomain.indexOf('youtube.com') !== -1 ||
        refDomain === 'youtu.be' ||
        refDomain.indexOf('pinterest.') !== -1 ||
        refDomain === 't.co' ||
        refDomain === 'x.com' ||
        refDomain.indexOf('linkedin.com') !== -1
      ) source = 'Social Media';
      else source = 'Referral';
    }

    var attr = {
      landing_page: normalizePath(global.location ? global.location.pathname : '/'),
      referrer: referrer ? referrer.slice(0, 300) : '',
      referrer_domain: refDomain || '',
      traffic_source: source,
      utm_source: utmSource || '',
      utm_medium: utmMedium || '',
      utm_campaign: utmCampaign || '',
      utm_content: utmContent || '',
      utm_term: utmTerm || ''
    };

    safeStorage(global.sessionStorage, function (s) {
      s.setItem(KEY_SESSION_ATTR, JSON.stringify(attr));
    });

    return attr;
  }

  function getDeviceDetails() {
    var ua = (global.navigator && global.navigator.userAgent) || '';
    var width = global.innerWidth || 1024;

    var deviceType = 'Desktop';
    if (/ipad|tablet|(android(?!.*mobile))|silk/i.test(ua) || (width > 640 && width <= 1024 && 'ontouchend' in global.document)) {
      deviceType = 'Tablet';
    } else if (/mobi|iphone|ipod|android.*mobile|windows phone|blackberry/i.test(ua) || width <= 640) {
      deviceType = 'Mobile';
    }

    var browser = 'Other';
    if (/Instagram/i.test(ua)) browser = 'Instagram In-App';
    else if (/FBAN|FBAV/i.test(ua)) browser = 'Facebook In-App';
    
    else if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
    else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
    else if (/Firefox\//i.test(ua)) browser = 'Firefox';
    else if (/Chrome\/|CriOS\//i.test(ua)) browser = 'Chrome';
    else if (/Safari\//i.test(ua)) browser = 'Safari';

    var os = 'Other';
    if (/Android/i.test(ua)) os = 'Android';
    else if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Windows/i.test(ua)) os = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/CrOS/i.test(ua)) os = 'ChromeOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    var tz = '';
    try {
      tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (_) {
      tz = '';
    }

    var regionHint = tz || '';
    if (tz === 'Asia/Kolkata' || tz === 'Asia/Calcutta') regionHint = 'India (IST)';
    else if (tz.indexOf('Asia/') === 0) regionHint = tz.replace('Asia/', '') + ' (Asia)';
    else if (tz.indexOf('America/') === 0) regionHint = 'Americas (' + tz.split('/')[1] + ')';
    else if (tz.indexOf('Europe/') === 0) regionHint = 'Europe (' + tz.split('/')[1] + ')';

    return {
      device_type: deviceType,
      browser: browser,
      os: os,
      timezone: tz,
      region_hint: regionHint || 'Unknown'
    };
  }

  function hasDedupeKey(dedupeKey) {
    if (!dedupeKey) return false;
    if (memoryDedupe.has(dedupeKey)) return true;
    var list = safeStorage(global.sessionStorage, function (s) {
      var raw = s.getItem(KEY_SESSION_DEDUPE);
      return raw ? JSON.parse(raw) : [];
    }, []);
    return Array.isArray(list) && list.indexOf(dedupeKey) !== -1;
  }

  function markDedupeKey(dedupeKey) {
    if (!dedupeKey) return;
    memoryDedupe.add(dedupeKey);
    safeStorage(global.sessionStorage, function (s) {
      var raw = s.getItem(KEY_SESSION_DEDUPE);
      var list = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(list)) list = [];
      if (list.indexOf(dedupeKey) === -1) {
        list.push(dedupeKey);
        if (list.length > 80) list = list.slice(-80);
        s.setItem(KEY_SESSION_DEDUPE, JSON.stringify(list));
      }
    });
  }

  function enqueuePayload(payload) {
    safeStorage(global.localStorage, function (s) {
      var raw = s.getItem(KEY_QUEUE);
      var q = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(q)) q = [];
      if (q.some(function (item) { return item.p_event_id === payload.p_event_id; })) return;
      q.push(payload);
      if (q.length > MAX_QUEUE_LEN) q = q.slice(-MAX_QUEUE_LEN);
      s.setItem(KEY_QUEUE, JSON.stringify(q));
    });
  }

  function getAuthToken() {
    if (_cachedAuthToken) return _cachedAuthToken;
    try {
      var auth = global.HBLAuth;
      if (auth && auth.getClient) {
        // Best effort synchronous read from Supabase localStorage key pattern
        var rawKeys = Object.keys(global.localStorage || {});
        for (var i = 0; i < rawKeys.length; i++) {
          if (/-auth-token$/.test(rawKeys[i])) {
            var parsed = JSON.parse(global.localStorage.getItem(rawKeys[i]) || '{}');
            if (parsed && parsed.access_token) {
              var exp = Number(parsed.expires_at || 0);
              if (exp > 0 && exp <= Math.floor(Date.now() / 1000)) continue;
              return parsed.access_token;
            }
          }
        }
      }
    } catch (_) {}
    return '';
  }

  function postRpc(rpcName, payload, useKeepAlive) {
    if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return Promise.resolve({ ok: false, retryable: false });
    var url = SUPABASE_URL + '/rest/v1/rpc/' + rpcName;
    var token = getAuthToken() || SUPABASE_ANON_KEY;
    var headers = {
      'Content-Type': 'application/json',
      'apikey': SUPABASE_ANON_KEY,
      'Authorization': 'Bearer ' + token
    };
    return global.fetch(url, {
      method: 'POST',
      headers: headers,
      body: JSON.stringify(payload),
      keepalive: Boolean(useKeepAlive)
    }).then(function (res) {
      return { ok: res.ok, retryable: res.status >= 500 || res.status === 429 };
    }).catch(function () {
      return { ok: false, retryable: true };
    });
  }

  function getSessionId() {
    return safeStorage(global.sessionStorage, function (s) {
      return s.getItem(KEY_SESSION_ID) || '';
    }, '');
  }

  /**
   * Non-blocking helper to send allowlisted real-time monitoring events
   * to the trusted `telegram-notify` Edge Function. Never throws or blocks UX.
   */
  function notifyTelegram(eventType, metadata, opts) {
    try {
      if (!eventType || !SUPABASE_URL || !SUPABASE_ANON_KEY) return;
      opts = opts || {};
      var token = opts.accessToken || getAuthToken() || SUPABASE_ANON_KEY;
      var payload = {
        action: 'event',
        event_type: eventType,
        session_id: getSessionId() || undefined,
        page: opts.page || normalizePath(global.location ? global.location.pathname : '/'),
        metadata: metadata || {}
      };
      global.fetch(SUPABASE_URL + '/functions/v1/telegram-notify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_ANON_KEY,
          'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify(payload),
        keepalive: opts.keepalive !== false
      }).catch(function () {});
    } catch (_) {}
  }

  function reportClientError(errMessage) {
    try {
      var msg = String(errMessage || '').trim();
      if (!msg || /ResizeObserver|Script error\.?$/i.test(msg)) return;
      var cnt = safeStorage(global.sessionStorage, function (s) {
        return parseInt(s.getItem(KEY_ERR_COUNT) || '0', 10) || 0;
      }, 0);
      if (cnt >= MAX_ERR_ALERTS_PER_SESSION) return;
      safeStorage(global.sessionStorage, function (s) {
        s.setItem(KEY_ERR_COUNT, String(cnt + 1));
      });
      var safeMsg = msg.replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED]').slice(0, 260);
      track('client_error', { metadata: { message: safeMsg }, keepalive: true });
      notifyTelegram('client_error', { error: safeMsg }, { keepalive: true });
    } catch (_) {}
  }

  function flushQueue() {
    if (isOptedOut() || isAdminOrExcludedPage()) return;
    if (global.navigator && global.navigator.onLine === false) return;
    var q = safeStorage(global.localStorage, function (s) {
      var raw = s.getItem(KEY_QUEUE);
      return raw ? JSON.parse(raw) : [];
    }, []);
    if (!Array.isArray(q) || !q.length) return;

    safeStorage(global.localStorage, function (s) {
      s.removeItem(KEY_QUEUE);
    });

    q.forEach(function (item) {
      postRpc('record_analytics_event', item, false).then(function (result) {
        if (!result.ok && result.retryable) enqueuePayload(item);
      });
    });
  }

  function forwardToThirdParty(eventName, opts) {
    try {
      if (typeof global.gtag === 'function' && eventName !== 'page_view') {
        global.gtag('event', eventName, {
          event_category: opts.productCategory || 'engagement',
          event_label: opts.productName || opts.pagePath || eventName,
          product_id: opts.productId || undefined
        });
      }
      if (typeof global.fbq === 'function') {
        if (eventName === 'product_details_viewed' || eventName === 'product_view' || eventName === 'theme_view') {
          global.fbq('track', 'ViewContent', {
            content_ids: opts.productId ? [String(opts.productId)] : [],
            content_name: opts.productName || '',
            content_category: opts.productCategory || ''
          });
        } else if (eventName === 'order_form_submitted' || eventName === 'order_created' || eventName === 'order_placed') {
          global.fbq('track', 'Contact', {
            content_name: opts.productName || 'Submit Order',
            content_category: opts.productCategory || 'enquiry'
          });
        } else if (eventName !== 'page_view' && eventName !== 'website_opened') {
          global.fbq('trackCustom', eventName, {
            product_id: opts.productId || '',
            product_name: opts.productName || ''
          });
        }
      }
    } catch (_) {}
  }

  /**
   * Track an analytics event safely & non-blockingly.
   * @param {string} eventName
   * @param {object} [opts]
   */
  function track(eventName, opts) {
    try {
      if (!eventName || isOptedOut() || isAdminOrExcludedPage()) return;
      opts = opts || {};

      var visitorInfo = getOrCreateVisitor();
      var sessionInfo = getOrCreateSession(visitorInfo);
      var attr = getAttribution();
      var device = getDeviceDetails();

      if (opts.dedupeKey && hasDedupeKey(opts.dedupeKey)) {
        return;
      }
      if (opts.dedupeKey) {
        markDedupeKey(opts.dedupeKey);
      }

      var eventId = opts.eventId || (opts.dedupeKey
        ? (sessionInfo.sessionId + ':' + opts.dedupeKey)
        : (sessionInfo.sessionId + ':' + eventName + ':' + Date.now() + ':' + Math.random().toString(36).slice(2, 7)));

      var durationSec = Math.max(0, Math.round((Date.now() - sessionInfo.startTs) / 1000));
      var pagePath = opts.pagePath || normalizePath(global.location ? global.location.pathname : '/');

      var payload = {
        p_event_id: eventId,
        p_session_id: sessionInfo.sessionId,
        p_visitor_id: visitorInfo.visitorId,
        p_event_name: eventName,
        p_is_returning: sessionInfo.isReturning,
        p_page_path: pagePath,
        p_page_title: (global.document && global.document.title || '').slice(0, 140),
        p_landing_page: attr.landing_page,
        p_referrer: attr.referrer,
        p_referrer_domain: attr.referrer_domain,
        p_traffic_source: attr.traffic_source,
        p_utm_source: attr.utm_source,
        p_utm_medium: attr.utm_medium,
        p_utm_campaign: attr.utm_campaign,
        p_utm_content: attr.utm_content,
        p_utm_term: attr.utm_term,
        p_device_type: device.device_type,
        p_browser: device.browser,
        p_os: device.os,
        p_timezone: device.timezone,
        p_region_hint: device.region_hint,
        p_duration_seconds: durationSec,
        p_product_id: opts.productId ? String(opts.productId) : null,
        p_product_name: opts.productName ? String(opts.productName).slice(0, 160) : null,
        p_product_category: opts.productCategory ? String(opts.productCategory).slice(0, 80) : null,
        p_metadata: opts.metadata || {}
      };

      forwardToThirdParty(eventName, opts);

      postRpc('record_analytics_event', payload, Boolean(opts.keepalive)).then(function (result) {
        if (!result.ok && result.retryable) enqueuePayload(payload);
      });
    } catch (_) {
      // Never impact the customer-facing site
    }
  }

  function sendHeartbeat() {
    try {
      if (isOptedOut() || isAdminOrExcludedPage()) return;
      var now = Date.now();
      if (now - lastHeartbeatAt < HEARTBEAT_MIN_MS) return;
      lastHeartbeatAt = now;

      var sid = safeStorage(global.sessionStorage, function (s) {
        return s.getItem(KEY_SESSION_ID);
      }, null);
      var startTs = safeStorage(global.sessionStorage, function (s) {
        return Number(s.getItem(KEY_SESSION_START) || now);
      }, now);
      if (!sid) return;

      safeStorage(global.sessionStorage, function (s) {
        s.setItem(KEY_SESSION_TS, String(now));
      });

      var durationSec = Math.max(0, Math.round((now - startTs) / 1000));
      var pagePath = normalizePath(global.location ? global.location.pathname : '/');
      postRpc('update_analytics_heartbeat', {
        p_session_id: sid,
        p_exit_page: pagePath,
        p_duration_seconds: durationSec
      }, true);
    } catch (_) {}
  }

  function bindGlobalListeners() {
    // Duration heartbeats on page hide / visibility change
    global.document.addEventListener('visibilitychange', function () {
      if (global.document.visibilityState === 'hidden') {
        sendHeartbeat();
      }
    });
    global.addEventListener('pagehide', sendHeartbeat, { passive: true });

    // Throttled critical JS error monitoring (max 3 per session, zero secrets)
    global.addEventListener('error', function (ev) {
      if (ev && ev.message) reportClientError(ev.message);
    });
    global.addEventListener('unhandledrejection', function (ev) {
      var reason = ev && ev.reason;
      if (reason) reportClientError(reason.message || String(reason));
    });

    // Keep cached auth token fresh for session-to-user attribution
    if (global.HBLAuth && global.HBLAuth.onAuthChange) {
      global.HBLAuth.onAuthChange(function (_user, session) {
        _cachedAuthToken = (session && session.access_token) || '';
      });
    }
  }

  function initPageTracking() {
    if (isOptedOut() || isAdminOrExcludedPage()) return;

    flushQueue();

    var visitorInfo = getOrCreateVisitor();
    var sessionInfo = getOrCreateSession(visitorInfo);
    var path = normalizePath(global.location ? global.location.pathname : '/').toLowerCase();

    // 1. Website opened (once per session)
    track('website_opened', {
      dedupeKey: 'website_opened',
      pagePath: path
    });

    // 2. Generic page view
    track('page_view', {
      dedupeKey: 'pv_' + path + '_' + pageLoadId,
      pagePath: path
    });

    // 3. Specific page milestone events
    if (path === '/' || path === '/index.html' || path === '/index') {
      track('home_page_viewed', {
        dedupeKey: 'home_page_viewed',
        pagePath: path
      });
    } else if (path.indexOf('reviews') !== -1 || path.indexOf('write-review') !== -1) {
      track('review_page_visited', {
        dedupeKey: 'review_page_visited_' + path,
        pagePath: path
      });
    } else if (path.indexOf('bee-points') !== -1) {
      track('bee_points_page_visited', {
        dedupeKey: 'bee_points_page_visited',
        pagePath: path
      });
    } else if (path.indexOf('ocean-kits') !== -1) {
      track('product_category_viewed', {
        productCategory: 'Ocean Learning Kits',
        dedupeKey: 'cat_ocean_kits',
        pagePath: path
      });
    } else if (path.indexOf('divine-stories') !== -1) {
      track('product_category_viewed', {
        productCategory: 'Story Books',
        dedupeKey: 'cat_story_books',
        pagePath: path
      });
    } else if (path.indexOf('return-gifts') !== -1) {
      track('product_category_viewed', {
        productCategory: 'Return Gifts',
        dedupeKey: 'cat_return_gifts',
        pagePath: path
      });
    } else if (/\/products(\.html|\/)?$/i.test(path)) {
      var catParam = new URLSearchParams(global.location.search).get('category') || 'All Products';
      track('product_category_viewed', {
        productCategory: catParam,
        dedupeKey: 'cat_products_' + catParam,
        pagePath: path
      });
    }
  }

  global.HBLTracker = {
    track: track,
    notifyTelegram: notifyTelegram,
    getSessionId: getSessionId,
    isOptedOut: isOptedOut,
    setOptOut: setOptOut,
    getAttribution: getAttribution,
    sendHeartbeat: sendHeartbeat
  };

  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', function () {
      bindGlobalListeners();
      initPageTracking();
    });
  } else {
    bindGlobalListeners();
    initPageTracking();
  }
})(window);
