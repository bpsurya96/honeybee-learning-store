/* ═══════════════════════════════════════════════════════════════════════════
   HoneyBee Learning — Admin Business & Customer Analytics Controller
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var cfg = global.HBL_CONFIG || {};
  var SUPABASE_URL = cfg.SUPABASE_URL || 'https://hoxeqhzremcmgwcdatdf.supabase.co';
  var SUPABASE_ANON_KEY = cfg.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImhveGVxaHpyZW1jbWd3Y2RhdGRmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ5Njc2OTAsImV4cCI6MjA5MDU0MzY5MH0.8gEX7jmH8JuJJ5KyzJ6dzcDp2gFj0EsmJh4HP-Je6pE';
  var ADMIN_EMAIL = (cfg.ADMIN_EMAIL || 'bpsurya96@gmail.com').toLowerCase();
  var ALLOWED_ADMIN_EMAILS = Array.isArray(cfg.ADMIN_EMAILS)
    ? cfg.ADMIN_EMAILS.map(function (e) { return String(e).toLowerCase(); })
    : [ADMIN_EMAIL, 'honeybeelearning@gmail.com', 'natcha@honeybeelearning.co'];

  var supabaseClient = null;
  try {
    if (global.supabase && SUPABASE_URL && SUPABASE_ANON_KEY) {
      supabaseClient = global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
    }
  } catch (e) {
    console.error('Supabase init error:', e);
  }

  // ─── OCEAN KITS CATALOG (matches ocean-kits.astro & index.astro) ───
  var OCEAN_KITS_CATALOG = [
    { id: 'kit-starter', title: 'Ocean Starter Learning Kit', price: 340, category: 'Ocean Learning Kits' },
    { id: 'kit-skill', title: 'Ocean Skill Builder Kit', price: 440, category: 'Ocean Learning Kits' },
    { id: 'kit-brain', title: 'Ocean Brain Booster Kit', price: 600, category: 'Ocean Learning Kits' },
    { id: 'kit-genius', title: 'Ocean Genius Puzzle Kit', price: 650, category: 'Ocean Learning Kits' }
  ];

  // ─── DASHBOARD STATE ───
  var state = {
    activeTab: 'overview',
    datePreset: '7d',
    comparePreset: 'prev_period',
    customStart: null,
    customEnd: null,
    schemaReady: {
      analytics: false,
      transactions: false,
      orders: false,
      crm: false,
      reviews: false,
      settings: false
    },
    catalog: [],
    staticReviews: { text: [], photos: [], videos: [], instagram: [] },
    dynamicReviews: [],
    customers: [],
    orders: [],
    bpSummary: null,
    overview: null,
    dailySeries: [],
    productStats: [],
    marketingStats: null,
    sessionsPage: { total: 0, rows: [], page: 0, limit: 25 },
    eventsPage: { total: 0, rows: [], page: 0, limit: 30 },
    bpPage: 0,
    bpTxState: { total: 0, rows: [], page: 0, limit: 15 },
    productsPage: 0,
    customersPage: 0,
    reviewsPage: 0,
    revealMobiles: false,
    editCustomerId: null,
    deleteCustomerId: null,
    autoRefreshTimer: null
  };

  var TAB_META = {
    overview: { title: 'Business Overview', sub: 'Key business KPIs, period comparisons & store performance' },
    visits: { title: 'Customer Visits', sub: 'Sessions, visitor types, devices, browsers & traffic details' },
    journey: { title: 'Customer Journey', sub: 'Conversion funnel and all 11 tracked website milestones' },
    products: { title: 'Product Analytics', sub: 'Product & category views, personalisation, enquiries & ratings' },
    customers: { title: 'Customer Insights', sub: 'Legitimate profiles from Bee Points, orders & reviews' },
    marketing: { title: 'Marketing Analytics', sub: 'Traffic sources, referral channels & UTM campaign attribution' },
    orders: { title: 'Order Management CRM', sub: 'Create & track orders, costs, net profit, shipping & customer reviews' },
    'bee-points': { title: 'Bee Points & Orders', sub: 'Loyalty accounts, confirmed orders, points issued & redeemed' },
    reviews: { title: 'Reviews & Feedback', sub: 'Submitted reviews moderation, ratings distribution & trends' },
    activity: { title: 'Recent Activity', sub: 'Chronological event feed (updated on load / manual or 30s poll)' },
    settings: { title: 'Settings & Diagnostics', sub: 'Supabase schema health, integrations & CSV exports' }
  };

  // ─── HELPERS ───
  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function formatNum(n) {
    return Number(n || 0).toLocaleString('en-IN');
  }

  function formatCurrency(n) {
    return '₹' + Math.round(Number(n || 0)).toLocaleString('en-IN');
  }

  function formatDuration(sec) {
    sec = Math.max(0, Math.round(Number(sec || 0)));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    return m > 0 ? (m + 'm ' + s + 's') : (s + 's');
  }

  function formatDateTime(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-IN', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit'
    });
  }

  function formatDateShort(iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function maskMobile(m) {
    if (!m) return '—';
    var s = String(m).trim();
    if (state.revealMobiles || s.length < 6) return s;
    return s.slice(0, 2) + '••••' + s.slice(-4);
  }

  function pctChange(cur, prev) {
    cur = Number(cur || 0);
    prev = Number(prev || 0);
    if (prev === 0 && cur === 0) return { text: '0%', cls: 'flat' };
    if (prev === 0) return { text: '+100%', cls: 'up' };
    var diff = ((cur - prev) / prev) * 100;
    var sign = diff > 0 ? '+' : '';
    var cls = diff > 0.5 ? 'up' : (diff < -0.5 ? 'down' : 'flat');
    return { text: sign + diff.toFixed(1) + '%', cls: cls };
  }

  function startOfDay(d) {
    var x = new Date(d);
    x.setHours(0, 0, 0, 0);
    return x;
  }

  function addDays(d, days) {
    var x = new Date(d);
    x.setDate(x.getDate() + days);
    return x;
  }

  function getDateBounds() {
    var now = new Date();
    var todayStart = startOfDay(now);
    var tomorrowStart = addDays(todayStart, 1);
    var start, end;

    if (state.datePreset === 'today') {
      start = todayStart;
      end = tomorrowStart;
    } else if (state.datePreset === 'yesterday') {
      start = addDays(todayStart, -1);
      end = todayStart;
    } else if (state.datePreset === '30d') {
      start = addDays(todayStart, -29);
      end = tomorrowStart;
    } else if (state.datePreset === 'custom' && state.customStart && state.customEnd) {
      start = startOfDay(new Date(state.customStart));
      end = addDays(startOfDay(new Date(state.customEnd)), 1);
    } else {
      // default 7d
      start = addDays(todayStart, -6);
      end = tomorrowStart;
    }

    var spanMs = Math.max(86400000, end.getTime() - start.getTime());
    var prevStart, prevEnd;

    if (state.comparePreset === 'prev_day') {
      prevEnd = start;
      prevStart = addDays(start, -1);
    } else if (state.comparePreset === 'prev_7d') {
      prevEnd = start;
      prevStart = addDays(start, -7);
    } else if (state.comparePreset === 'prev_30d') {
      prevEnd = start;
      prevStart = addDays(start, -30);
    } else if (state.comparePreset === 'prev_month') {
      prevStart = new Date(start.getFullYear(), start.getMonth() - 1, 1);
      prevEnd = new Date(start.getFullYear(), start.getMonth(), 1);
    } else {
      prevEnd = start;
      prevStart = new Date(start.getTime() - spanMs);
    }

    return {
      startIso: start.toISOString(),
      endIso: end.toISOString(),
      prevStartIso: prevStart.toISOString(),
      prevEndIso: prevEnd.toISOString()
    };
  }

  function setSyncStatus(text, isWarn) {
    var pill = document.getElementById('syncStatusPill');
    var label = document.getElementById('syncStatusText');
    if (pill) pill.classList.toggle('warn', Boolean(isWarn));
    if (label) label.textContent = text;
  }

  function isMissingRelationErr(err) {
    if (!err) return false;
    var msg = String(err.message || err.details || '');
    return err.code === '42P01' || err.code === 'PGRST202' || err.code === '42883' ||
           msg.indexOf('does not exist') !== -1 || msg.indexOf('Could not find the function') !== -1;
  }

  // ─── AUTHENTICATION ───
  function isAuthorizedEmail(user) {
    var email = (user && user.email ? user.email : '').toLowerCase();
    return ALLOWED_ADMIN_EMAILS.indexOf(email) !== -1;
  }

  async function initAuth() {
    if (!supabaseClient) {
      showLoginError('Supabase client failed to initialize.');
      return;
    }

    var res = await supabaseClient.auth.getSession();
    var session = res && res.data ? res.data.session : null;
    if (session && isAuthorizedEmail(session.user)) {
      enterDashboard();
    } else if (session) {
      await supabaseClient.auth.signOut();
      showLoginError('This account is not authorized for HoneyBee Admin.');
    }

    supabaseClient.auth.onAuthStateChange(function (_event, newSession) {
      if (newSession && isAuthorizedEmail(newSession.user)) {
        enterDashboard();
      } else {
        document.getElementById('adminShell').classList.remove('active');
        document.getElementById('loginScreen').style.display = 'flex';
      }
    });
  }

  function showLoginError(msg) {
    var el = document.getElementById('loginError');
    if (!el) return;
    el.textContent = msg;
    el.style.display = 'block';
  }

  async function handleLogin(e) {
    e.preventDefault();
    var username = document.getElementById('loginUsername').value.trim();
    var password = document.getElementById('loginPassword').value;
    var errEl = document.getElementById('loginError');
    var btn = document.getElementById('loginBtn');
    errEl.style.display = 'none';
    btn.disabled = true;
    btn.textContent = 'Signing in...';

    try {
      if (!supabaseClient) throw new Error('Supabase client unavailable.');
      var email = username.indexOf('@') !== -1 ? username : ADMIN_EMAIL;
      var authRes = await supabaseClient.auth.signInWithPassword({ email: email, password: password });
      if (authRes.error) throw authRes.error;
      if (!authRes.data || !authRes.data.session || !isAuthorizedEmail(authRes.data.session.user)) {
        await supabaseClient.auth.signOut();
        throw new Error('Unauthorized admin account.');
      }
      enterDashboard();
    } catch (err) {
      showLoginError((err && err.message) ? err.message : 'Login failed.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In 🔑';
    }
  }

  async function handleLogout() {
    if (state.autoRefreshTimer) {
      clearInterval(state.autoRefreshTimer);
      state.autoRefreshTimer = null;
    }
    if (supabaseClient) await supabaseClient.auth.signOut();
    document.getElementById('adminShell').classList.remove('active');
    document.getElementById('loginScreen').style.display = 'flex';
    document.getElementById('loginPassword').value = '';
  }

  var dashboardInitialized = false;
  async function enterDashboard() {
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('adminShell').classList.add('active');
    if (!dashboardInitialized) {
      dashboardInitialized = true;
      bindUiEvents();
      updateUtmBuilder();
      await loadStaticCatalogAndReviews();
    }
    await refreshAll();
  }

  // ─── LOAD STATIC CATALOG & REVIEWS ───
  async function loadStaticCatalogAndReviews() {
    try {
      var results = await Promise.allSettled([
        fetch('data/products_activity.json').then(function (r) { return r.json(); }),
        fetch('data/products_reusable.json').then(function (r) { return r.json(); }),
        fetch('data/products_other.json').then(function (r) { return r.json(); }),
        fetch('data/products_stories.json').then(function (r) { return r.json(); }),
        fetch('data/return-gifts.json').then(function (r) { return r.json(); }),
        fetch('data/reviews.json').then(function (r) { return r.json(); })
      ]);

      var activity = results[0].status === 'fulfilled' && Array.isArray(results[0].value) ? results[0].value : [];
      var reusable = results[1].status === 'fulfilled' && Array.isArray(results[1].value) ? results[1].value : [];
      var other = results[2].status === 'fulfilled' && Array.isArray(results[2].value) ? results[2].value : [];
      var stories = results[3].status === 'fulfilled' && Array.isArray(results[3].value) ? results[3].value : [];
      var gifts = results[4].status === 'fulfilled' && Array.isArray(results[4].value) ? results[4].value : [];
      var rev = results[5].status === 'fulfilled' && results[5].value ? results[5].value : { text: [], photos: [], videos: [] };

      var items = [];
      activity.forEach(function (p) {
        var isOcean = p.title && p.title.toLowerCase().indexOf('ocean') !== -1;
        items.push({ id: String(p.id), title: p.title, price: Number(p.price || 0), category: isOcean ? 'Ocean Learning Kits' : 'Activity Books' });
      });
      reusable.forEach(function (p) {
        items.push({ id: String(p.id), title: p.title, price: Number(p.price || 0), category: 'Reusable Books' });
      });
      other.forEach(function (p) {
        items.push({ id: String(p.id), title: p.title, price: Number(p.price || 0), category: 'Other Learning' });
      });
      stories.forEach(function (p) {
        items.push({ id: String(p.id), title: p.title, price: Number(p.price || 0), category: 'Story Books' });
      });
      OCEAN_KITS_CATALOG.forEach(function (k) { items.push(k); });
      gifts.forEach(function (g) {
        items.push({ id: String(g.id), title: g.name, price: Number(g.price || 0), category: 'Return Gifts' });
      });

      state.catalog = items;
      state.staticReviews = rev;
      populateTxProductSelect();
    } catch (e) {
      console.warn('Static catalog load error:', e);
    }
  }

  function populateTxProductSelect() {
    var sel = document.getElementById('txProductSelect');
    if (!sel) return;
    sel.innerHTML = '<option value="">— General / Custom Order —</option>' +
      state.catalog.map(function (p) {
        return '<option value="' + escapeHtml(p.id) + '" data-price="' + p.price + '" data-cat="' + escapeHtml(p.category) + '">' +
          escapeHtml(p.title) + ' (₹' + p.price + ')</option>';
      }).join('');
  }

  // ─── REFRESH ALL DATA ───
  async function refreshAll() {
    var btn = document.getElementById('refreshBtn');
    if (btn) { btn.disabled = true; btn.textContent = '⏳ Loading...'; }
    setSyncStatus('Syncing...', false);

    var bounds = getDateBounds();

    await Promise.all([
      loadBeePointsData(),
      loadAnalyticsMetrics(bounds),
      loadDynamicReviews(),
      (global.HBLOrderCRM && typeof global.HBLOrderCRM.loadOrders === 'function')
        ? global.HBLOrderCRM.loadOrders()
        : Promise.resolve()
    ]);

    await Promise.all([
      loadDailySeries(bounds),
      loadProductAnalytics(bounds),
      loadMarketingStats(bounds),
      loadSessionsPage(bounds),
      loadActivityPage(bounds),
      loadBpTransactionsPage(bounds)
    ]);

    renderAllViews();
    updateSchemaBanner();
    checkSystemHealth();

    var timeStr = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    setSyncStatus(state.schemaReady.analytics ? ('Synced · ' + timeStr) : 'Partial (Migration Needed)', !state.schemaReady.analytics);
    var actNote = document.getElementById('activityLastSyncedNote');
    if (actNote) actNote.textContent = 'Last synced at ' + timeStr + ' (Supabase polling — not live push)';

    if (btn) { btn.disabled = false; btn.textContent = '🔄 Refresh'; }
  }

  async function loadBeePointsData() {
    if (!supabaseClient) return;
    try {
      var custRes = await supabaseClient
        .from('bee_points_customers')
        .select('*')
        .order('points', { ascending: false });
      if (!custRes.error) {
        state.customers = custRes.data || [];
      }

      var sumRes = await supabaseClient.rpc('get_bee_points_summary');
      if (sumRes.error && isMissingRelationErr(sumRes.error)) {
        state.schemaReady.transactions = false;
        state.bpSummary = null;
      } else {
        state.schemaReady.transactions = !sumRes.error;
        state.bpSummary = (!sumRes.error && sumRes.data) ? sumRes.data : null;
      }

      var ordRes = await supabaseClient
        .from('customer_orders')
        .select('*')
        .order('ordered_at', { ascending: false })
        .limit(300);
      if (ordRes.error && isMissingRelationErr(ordRes.error)) {
        state.schemaReady.orders = false;
        state.orders = [];
      } else {
        state.schemaReady.orders = !ordRes.error;
        state.orders = ordRes.data || [];
      }
    } catch (e) {
      console.warn('Bee Points load warning:', e);
    }
  }

  async function loadAnalyticsMetrics(bounds) {
    if (!supabaseClient) return;
    var res = await supabaseClient.rpc('get_admin_overview_metrics', {
      p_start: bounds.startIso,
      p_end: bounds.endIso,
      p_prev_start: bounds.prevStartIso,
      p_prev_end: bounds.prevEndIso
    });
    if (res.error) {
      if (isMissingRelationErr(res.error)) state.schemaReady.analytics = false;
      state.overview = null;
    } else {
      state.schemaReady.analytics = true;
      state.overview = res.data;
    }
  }

  async function loadDailySeries(bounds) {
    if (!supabaseClient || !state.schemaReady.analytics) { state.dailySeries = []; return; }
    var tz = 'Asia/Kolkata';
    try {
      tz = (Intl && Intl.DateTimeFormat().resolvedOptions().timeZone) || 'Asia/Kolkata';
    } catch (_e) {}
    var res = await supabaseClient.rpc('get_admin_daily_series', {
      p_start: bounds.startIso,
      p_end: bounds.endIso,
      p_tz: tz
    });
    state.dailySeries = (!res.error && Array.isArray(res.data)) ? res.data : [];
  }

  async function loadBpTransactionsPage(bounds) {
    if (!supabaseClient || !state.schemaReady.transactions) {
      state.bpTxState.rows = [];
      state.bpTxState.total = 0;
      renderBpTransactionsTable();
      return;
    }
    var b = bounds || getDateBounds();
    var typeFilter = (document.getElementById('bpTxTypeFilter') || {}).value || 'all';
    var search = ((document.getElementById('bpTxSearch') || {}).value || '').trim();
    var res = await supabaseClient.rpc('get_bee_points_transactions_page', {
      p_start: b.startIso,
      p_end: b.endIso,
      p_tx_type: typeFilter,
      p_search: search,
      p_limit: state.bpTxState.limit,
      p_offset: state.bpTxState.page * state.bpTxState.limit
    });
    if (!res.error && res.data) {
      state.bpTxState.total = Number(res.data.total || 0);
      state.bpTxState.rows = res.data.rows || [];
    } else {
      state.bpTxState.total = 0;
      state.bpTxState.rows = [];
    }
    renderBpTransactionsTable();
  }

  async function loadProductAnalytics(bounds) {
    if (!supabaseClient || !state.schemaReady.analytics) { state.productStats = []; return; }
    var res = await supabaseClient.rpc('get_admin_product_stats', {
      p_start: bounds.startIso,
      p_end: bounds.endIso
    });
    state.productStats = (!res.error && Array.isArray(res.data)) ? res.data : [];
  }

  async function loadMarketingStats(bounds) {
    if (!supabaseClient || !state.schemaReady.analytics) { state.marketingStats = null; return; }
    var res = await supabaseClient.rpc('get_admin_marketing_stats', {
      p_start: bounds.startIso,
      p_end: bounds.endIso
    });
    state.marketingStats = (!res.error && res.data) ? res.data : null;
  }

  async function loadDynamicReviews() {
    if (!supabaseClient) return;
    var res = await supabaseClient
      .from('customer_reviews')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);
    if (res.error && isMissingRelationErr(res.error)) {
      state.schemaReady.reviews = false;
      state.dynamicReviews = [];
    } else {
      state.schemaReady.reviews = !res.error;
      state.dynamicReviews = res.data || [];
    }
  }

  async function loadSessionsPage(boundsOverride) {
    if (!supabaseClient || !state.schemaReady.analytics) {
      state.sessionsPage.total = 0;
      state.sessionsPage.rows = [];
      renderVisitsTable();
      return;
    }
    var bounds = boundsOverride || getDateBounds();
    var res = await supabaseClient.rpc('get_admin_sessions_page', {
      p_start: bounds.startIso,
      p_end: bounds.endIso,
      p_search: (document.getElementById('visitsSearch') || {}).value || '',
      p_device: (document.getElementById('visitsDeviceFilter') || {}).value || 'all',
      p_source: (document.getElementById('visitsSourceFilter') || {}).value || 'all',
      p_visitor_type: (document.getElementById('visitsVisitorFilter') || {}).value || 'all',
      p_limit: state.sessionsPage.limit,
      p_offset: state.sessionsPage.page * state.sessionsPage.limit
    });
    if (!res.error && res.data) {
      state.sessionsPage.total = Number(res.data.total || 0);
      state.sessionsPage.rows = Array.isArray(res.data.rows) ? res.data.rows : [];
    }
    renderVisitsTable();
  }

  async function loadActivityPage(boundsOverride) {
    if (!supabaseClient || !state.schemaReady.analytics) {
      state.eventsPage.total = 0;
      state.eventsPage.rows = [];
      renderActivityTable();
      return;
    }
    var bounds = boundsOverride || getDateBounds();
    var res = await supabaseClient.rpc('get_admin_events_page', {
      p_start: bounds.startIso,
      p_end: bounds.endIso,
      p_event_name: (document.getElementById('activityTypeFilter') || {}).value || 'all',
      p_search: (document.getElementById('activitySearch') || {}).value || '',
      p_limit: state.eventsPage.limit,
      p_offset: state.eventsPage.page * state.eventsPage.limit
    });
    if (!res.error && res.data) {
      state.eventsPage.total = Number(res.data.total || 0);
      state.eventsPage.rows = Array.isArray(res.data.rows) ? res.data.rows : [];
    }
    renderActivityTable();
  }

  function updateSchemaBanner() {
    var banner = document.getElementById('schemaSetupBanner');
    if (!banner) return;
    banner.style.display = state.schemaReady.analytics ? 'none' : 'flex';
  }

  // ─── RENDER ALL SECTIONS ───
  function renderAllViews() {
    renderOverview();
    renderVisitsKpisAndCharts();
    renderVisitsTable();
    renderJourney();
    renderProductAnalytics();
    renderCustomersDirectory();
    renderMarketing();
    renderBeePoints();
    renderReviews();
    renderActivityTable();
    if (global.HBLOrderCRM && typeof global.HBLOrderCRM.renderAll === 'function') {
      global.HBLOrderCRM.renderAll();
    }
  }

  // 1. OVERVIEW
  function renderOverview() {
    var grid = document.getElementById('overviewKpiGrid');
    if (!grid) return;

    var cur = (state.overview && state.overview.current) || null;
    var prev = (state.overview && state.overview.previous) || null;
    var hasAnalytics = Boolean(cur);

    var bpCustomers = state.customers || [];
    var bpAllOrders = bpCustomers.reduce(function (s, c) { return s + Number(c.total_orders || 0); }, 0);
    var bpAllSpent = bpCustomers.reduce(function (s, c) { return s + Number(c.total_spent || 0); }, 0);
    var bpOutstanding = bpCustomers.reduce(function (s, c) { return s + Number(c.points || 0); }, 0);

    var confirmedOrders = cur ? Number(cur.confirmed_orders || 0) : null;
    var confirmedRev = cur ? Number(cur.confirmed_revenue || 0) : null;
    var prevOrders = prev ? Number(prev.confirmed_orders || 0) : 0;
    var prevRev = prev ? Number(prev.confirmed_revenue || 0) : 0;
    var aov = (confirmedOrders && confirmedOrders > 0) ? (confirmedRev / confirmedOrders) : null;
    var prevAov = (prevOrders > 0) ? (prevRev / prevOrders) : 0;

    var staticRevTotal = (state.staticReviews.text || []).length +
      (state.staticReviews.photos || []).length +
      (state.staticReviews.videos || []).length;

    var cards = [
      {
        label: 'Website Visits (Sessions)', icon: '👣',
        val: hasAnalytics ? formatNum(cur.sessions) : 'Unavailable',
        unavail: !hasAnalytics,
        delta: hasAnalytics ? pctChange(cur.sessions, prev.sessions) : null,
        foot: hasAnalytics ? ('Avg ' + formatDuration(cur.avg_duration_sec)) : 'Requires SQL migration'
      },
      {
        label: 'Unique Visitors', icon: '🧑',
        val: hasAnalytics ? formatNum(cur.unique_visitors) : 'Unavailable',
        unavail: !hasAnalytics,
        delta: hasAnalytics ? pctChange(cur.unique_visitors, prev.unique_visitors) : null,
        foot: hasAnalytics ? (cur.avg_pages_per_session + ' pages / visit') : 'Requires SQL migration'
      },
      {
        label: 'New Visitors', icon: '✨',
        val: hasAnalytics ? formatNum(cur.new_visitors) : 'Unavailable',
        unavail: !hasAnalytics,
        delta: hasAnalytics ? pctChange(cur.new_visitors, prev.new_visitors) : null,
        foot: 'First-time browsers'
      },
      {
        label: 'Returning Visitors', icon: '🔁',
        val: hasAnalytics ? formatNum(cur.returning_visitors) : 'Unavailable',
        unavail: !hasAnalytics,
        delta: hasAnalytics ? pctChange(cur.returning_visitors, prev.returning_visitors) : null,
        foot: 'Repeat visitors'
      },
      {
        label: 'Total Page Views', icon: '📄',
        val: hasAnalytics ? formatNum(cur.page_views) : 'Unavailable',
        unavail: !hasAnalytics,
        delta: hasAnalytics ? pctChange(cur.page_views, prev.page_views) : null,
        foot: 'Across all pages'
      },
      {
        label: 'Product Views', icon: '📚',
        val: hasAnalytics ? formatNum(cur.product_views) : 'Unavailable',
        unavail: !hasAnalytics,
        delta: hasAnalytics ? pctChange(cur.product_views, prev.product_views) : null,
        foot: 'Product detail opens'
      },
      {
        label: 'WhatsApp Enquiries', icon: '💬',
        val: hasAnalytics ? formatNum(cur.whatsapp_enquiries) : 'Unavailable',
        unavail: !hasAnalytics,
        delta: hasAnalytics ? pctChange(cur.whatsapp_enquiries, prev.whatsapp_enquiries) : null,
        foot: 'Enquiry clicks (not orders)'
      },
      {
        label: 'Confirmed Orders', icon: '📦',
        val: state.schemaReady.orders && cur ? formatNum(confirmedOrders) : 'Unavailable',
        unavail: !(state.schemaReady.orders && cur),
        delta: (state.schemaReady.orders && cur) ? pctChange(confirmedOrders, prevOrders) : null,
        foot: 'Bee Points all-time: ' + formatNum(bpAllOrders)
      },
      {
        label: 'Confirmed Revenue', icon: '💰',
        val: (state.schemaReady.orders && cur && confirmedOrders > 0) ? formatCurrency(confirmedRev) : (state.schemaReady.orders && cur ? '₹0' : 'Unavailable'),
        unavail: !(state.schemaReady.orders && cur),
        delta: (state.schemaReady.orders && cur) ? pctChange(confirmedRev, prevRev) : null,
        foot: 'Bee Points all-time: ' + formatCurrency(bpAllSpent)
      },
      {
        label: 'Average Order Value', icon: '🧾',
        val: aov !== null ? formatCurrency(aov) : 'Unavailable',
        unavail: aov === null,
        delta: (aov !== null && prevAov > 0) ? pctChange(aov, prevAov) : null,
        foot: aov !== null ? 'From verified Order Ledger' : 'No confirmed orders in range'
      },
      {
        label: 'Reviews Received', icon: '⭐',
        val: state.schemaReady.reviews && cur ? formatNum(cur.reviews_received) : 'Unavailable',
        unavail: !(state.schemaReady.reviews && cur),
        delta: (state.schemaReady.reviews && cur) ? pctChange(cur.reviews_received, prev.reviews_received) : null,
        foot: staticRevTotal + ' published in reviews.json'
      },
      {
        label: 'Bee Points (Period / Outst.)', icon: '🍯',
        val: state.schemaReady.transactions && cur
          ? ('+' + formatNum(cur.points_issued) + ' / -' + formatNum(cur.points_redeemed))
          : (formatNum(bpOutstanding) + ' bal'),
        unavail: false,
        delta: (state.schemaReady.transactions && cur) ? pctChange(cur.points_issued, prev.points_issued) : null,
        foot: 'Outstanding across ' + bpCustomers.length + ' accounts'
      }
    ];

    grid.innerHTML = cards.map(function (c) {
      return '<div class="hbl-kpi-card">' +
        '<div class="hbl-kpi-top"><span class="hbl-kpi-label">' + escapeHtml(c.label) + '</span>' +
        '<span class="hbl-kpi-icon">' + c.icon + '</span></div>' +
        '<div class="hbl-kpi-value ' + (c.unavail ? 'unavailable' : '') + '">' + escapeHtml(c.val) + '</div>' +
        '<div class="hbl-kpi-foot"><span>' + escapeHtml(c.foot) + '</span>' +
        (c.delta ? '<span class="hbl-delta ' + c.delta.cls + '">' + escapeHtml(c.delta.text) + '</span>' : '') +
        '</div></div>';
    }).join('');

    renderTrendChart();
    renderMiniFunnel();
    renderTopProductsMini();
    renderTrafficMini();
  }

  function renderTrendChart() {
    var box = document.getElementById('overviewTrendChart');
    if (!box) return;
    var rows = state.dailySeries || [];
    if (!rows.length) {
      box.innerHTML = '<div class="hbl-empty"><div class="hbl-empty-icon">📈</div>No daily trend data yet for this period.</div>';
      return;
    }

    var w = Math.max(480, rows.length * 44);
    var h = 210;
    var padL = 36, padR = 16, padT = 18, padB = 34;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    var maxY = 1;
    rows.forEach(function (r) {
      maxY = Math.max(maxY, Number(r.sessions || 0), Number(r.product_views || 0), Number(r.whatsapp_enquiries || 0));
    });

    function ptX(i) {
      return rows.length === 1 ? padL + plotW / 2 : padL + (i / (rows.length - 1)) * plotW;
    }
    function ptY(val) {
      return padT + plotH - (Number(val || 0) / maxY) * plotH;
    }
    function buildPath(field) {
      return rows.map(function (r, i) {
        return (i === 0 ? 'M' : 'L') + ptX(i).toFixed(1) + ',' + ptY(r[field]).toFixed(1);
      }).join(' ');
    }

    var xLabels = rows.map(function (r, i) {
      var step = rows.length > 14 ? Math.ceil(rows.length / 8) : 1;
      if (i % step !== 0 && i !== rows.length - 1) return '';
      var lbl = String(r.day).slice(5);
      return '<text x="' + ptX(i).toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle" font-size="10" fill="#6e6258">' + escapeHtml(lbl) + '</text>';
    }).join('');

    box.innerHTML =
      '<div style="display:flex;gap:14px;font-size:0.78rem;font-weight:800;margin-bottom:8px;">' +
      '<span style="color:#f4a227;">● Visits</span>' +
      '<span style="color:#1d5fa7;">● Product Views</span>' +
      '<span style="color:#1e5e3a;">● WhatsApp Enquiries</span>' +
      '</div>' +
      '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;min-width:440px;height:210px;display:block;">' +
      '<line x1="' + padL + '" y1="' + (padT + plotH) + '" x2="' + (w - padR) + '" y2="' + (padT + plotH) + '" stroke="#eadfce"/>' +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (padT + plotH) + '" stroke="#eadfce"/>' +
      '<text x="' + (padL - 6) + '" y="' + (padT + 8) + '" text-anchor="end" font-size="10" fill="#6e6258">' + maxY + '</text>' +
      '<text x="' + (padL - 6) + '" y="' + (padT + plotH) + '" text-anchor="end" font-size="10" fill="#6e6258">0</text>' +
      '<path d="' + buildPath('sessions') + '" fill="none" stroke="#f4a227" stroke-width="2.5"/>' +
      '<path d="' + buildPath('product_views') + '" fill="none" stroke="#1d5fa7" stroke-width="2.2"/>' +
      '<path d="' + buildPath('whatsapp_enquiries') + '" fill="none" stroke="#1e5e3a" stroke-width="2.5"/>' +
      xLabels +
      '</svg>';
  }

  function renderMiniFunnel() {
    var box = document.getElementById('overviewFunnelMini');
    if (!box) return;
    if (!state.overview || !state.overview.current) {
      box.innerHTML = '<div class="hbl-empty">Unavailable until analytics tracking tables are installed.</div>';
      return;
    }
    var c = state.overview.current;
    var stages = [
      { label: 'Website Visitors', count: Number(c.sessions || 0) },
      { label: 'Product Views', count: Number(c.product_view_sessions || 0) },
      { label: 'Personalisation Started', count: Number(c.personalisation_sessions || 0) },
      { label: 'WhatsApp Enquiries', count: Number(c.whatsapp_sessions || 0) },
      { label: 'Confirmed Orders', count: Number(c.confirmed_orders || 0) }
    ];
    var top = Math.max(1, stages[0].count);
    box.innerHTML = '<div class="hbl-bar-list">' + stages.map(function (s, idx) {
      var pct = idx === 0 ? 100 : (stages[0].count > 0 ? Math.round((s.count / top) * 100) : 0);
      return '<div class="hbl-bar-row">' +
        '<div class="hbl-bar-meta"><span>' + escapeHtml(s.label) + '</span><span>' + formatNum(s.count) + ' (' + pct + '%)</span></div>' +
        '<div class="hbl-bar-track"><div class="hbl-bar-fill" style="width:' + Math.min(100, pct) + '%"></div></div>' +
        '</div>';
    }).join('') + '</div>';
  }

  function renderTopProductsMini() {
    var box = document.getElementById('overviewTopProducts');
    if (!box) return;
    var merged = getMergedProductStats().filter(function (p) { return p.views > 0 || p.enquiries > 0; });
    merged.sort(function (a, b) { return (b.views + b.enquiries * 3) - (a.views + a.enquiries * 3); });
    if (!merged.length) {
      box.innerHTML = '<div class="hbl-empty">No product view or enquiry events recorded in this period yet.</div>';
      return;
    }
    box.innerHTML = '<div class="hbl-bar-list">' + merged.slice(0, 5).map(function (p) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f4efe4;gap:10px;">' +
        '<div style="min-width:0;"><div style="font-weight:800;font-size:0.86rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escapeHtml(p.title) + '</div>' +
        '<div style="font-size:0.74rem;color:var(--hbl-muted);">' + escapeHtml(p.category) + '</div></div>' +
        '<div style="display:flex;gap:6px;flex-shrink:0;">' +
        '<span class="hbl-pill blue">' + p.views + ' views</span>' +
        '<span class="hbl-pill green">' + p.enquiries + ' WA</span>' +
        '</div></div>';
    }).join('') + '</div>';
  }

  function renderTrafficMini() {
    var box = document.getElementById('overviewTrafficMini');
    if (!box) return;
    var sources = (state.marketingStats && state.marketingStats.sources) || [];
    if (!sources.length) {
      box.innerHTML = '<div class="hbl-empty">No traffic source sessions recorded in this period yet.</div>';
      return;
    }
    var maxV = Math.max(1, sources[0].visits || 1);
    box.innerHTML = '<div class="hbl-bar-list">' + sources.slice(0, 6).map(function (s) {
      var pct = Math.round((s.visits / maxV) * 100);
      return '<div class="hbl-bar-row">' +
        '<div class="hbl-bar-meta"><span>' + escapeHtml(s.source) + '</span><span>' + formatNum(s.visits) + ' visits · ' + formatNum(s.whatsapp_enquiries) + ' enquiries</span></div>' +
        '<div class="hbl-bar-track"><div class="hbl-bar-fill" style="width:' + pct + '%"></div></div>' +
        '</div>';
    }).join('') + '</div>';
  }

  // 2. CUSTOMER VISITS
  function renderBarList(elId, items, emptyText) {
    var el = document.getElementById(elId);
    if (!el) return;
    if (!items || !items.length) {
      el.innerHTML = '<div class="hbl-empty" style="padding:18px;">' + escapeHtml(emptyText || 'No data yet') + '</div>';
      return;
    }
    var total = items.reduce(function (s, i) { return s + Number(i.count || 0); }, 0) || 1;
    el.innerHTML = items.map(function (i) {
      var pct = Math.round((Number(i.count || 0) / total) * 100);
      return '<div class="hbl-bar-row">' +
        '<div class="hbl-bar-meta"><span>' + escapeHtml(i.label || 'Unknown') + '</span><span>' + formatNum(i.count) + ' (' + pct + '%)</span></div>' +
        '<div class="hbl-bar-track"><div class="hbl-bar-fill" style="width:' + pct + '%"></div></div>' +
        '</div>';
    }).join('');
  }

  function renderVisitsKpisAndCharts() {
    var grid = document.getElementById('visitsKpiGrid');
    if (grid) {
      var cur = state.overview && state.overview.current;
      var has = Boolean(cur);
      var kpis = [
        { label: 'Total Visits', val: has ? formatNum(cur.sessions) : 'Unavailable', icon: '👣' },
        { label: 'Unique Visitors', val: has ? formatNum(cur.unique_visitors) : 'Unavailable', icon: '🧑' },
        { label: 'First-Time vs Returning', val: has ? (cur.new_visitors + ' / ' + cur.returning_visitors) : 'Unavailable', icon: '🔁' },
        { label: 'Avg Session Duration', val: has ? formatDuration(cur.avg_duration_sec) : 'Unavailable', icon: '⏱️' },
        { label: 'Pages / Session', val: has ? String(cur.avg_pages_per_session || 0) : 'Unavailable', icon: '📄' }
      ];
      grid.innerHTML = kpis.map(function (k) {
        return '<div class="hbl-kpi-card"><div class="hbl-kpi-top"><span class="hbl-kpi-label">' + k.label + '</span><span class="hbl-kpi-icon">' + k.icon + '</span></div>' +
          '<div class="hbl-kpi-value ' + (!has ? 'unavailable' : '') + '">' + escapeHtml(k.val) + '</div></div>';
      }).join('');
    }

    var m = state.marketingStats || {};
    renderBarList('visitsDeviceChart', m.devices || [], 'No device data');
    var browserOs = []
      .concat((m.browsers || []).map(function (b) { return { label: 'Browser: ' + b.label, count: b.count }; }))
      .concat((m.os || []).map(function (o) { return { label: 'OS: ' + o.label, count: o.count }; }));
    renderBarList('visitsBrowserOsChart', browserOs.slice(0, 8), 'No browser/OS data');
    renderBarList('visitsRegionChart', m.regions || [], 'No region hint data');
  }

  function renderVisitsTable() {
    var tbody = document.getElementById('visitsTableBody');
    var pag = document.getElementById('visitsPagination');
    if (!tbody) return;

    var rows = state.sessionsPage.rows || [];
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="8"><div class="hbl-empty"><div class="hbl-empty-icon">👣</div>' +
        (state.schemaReady.analytics ? 'No visitor sessions match your filters.' : 'Run SQL migration to begin recording visitor sessions.') +
        '</div></td></tr>';
      if (pag) pag.innerHTML = '';
      return;
    }

    tbody.innerHTML = rows.map(function (s) {
      var pages = Array.isArray(s.pages_visited) ? s.pages_visited : [];
      var pagesPreview = pages.slice(0, 3).join(' → ') + (pages.length > 3 ? (' (+' + (pages.length - 3) + ' more)') : '');
      var utm = [s.utm_source, s.utm_medium, s.utm_campaign].filter(Boolean).join(' / ');
      return '<tr>' +
        '<td>' + escapeHtml(formatDateTime(s.started_at)) + '</td>' +
        '<td><span class="hbl-pill ' + (s.is_returning ? 'purple' : 'green') + '">' + (s.is_returning ? 'Returning' : 'New') + '</span></td>' +
        '<td><code>' + escapeHtml(s.landing_page || '/') + '</code></td>' +
        '<td><strong>' + Number(s.page_count || 1) + '</strong> <span style="font-size:0.75rem;color:var(--hbl-muted);" title="' + escapeHtml(pages.join(' → ')) + '">' + escapeHtml(pagesPreview) + '</span></td>' +
        '<td>' + escapeHtml(formatDuration(s.duration_seconds)) + '</td>' +
        '<td><strong>' + escapeHtml(s.traffic_source || 'Direct') + '</strong>' +
        (s.referrer_domain ? '<div style="font-size:0.73rem;color:var(--hbl-muted);">ref: ' + escapeHtml(s.referrer_domain) + '</div>' : '') +
        (utm ? '<div style="font-size:0.73rem;color:var(--hbl-blue);">utm: ' + escapeHtml(utm) + '</div>' : '') +
        '</td>' +
        '<td>' + escapeHtml(s.device_type) + '<div style="font-size:0.73rem;color:var(--hbl-muted);">' + escapeHtml((s.browser || '') + ' · ' + (s.os || '')) + '</div></td>' +
        '<td>' + escapeHtml(s.timezone || 'Unknown') + (s.region_hint && s.region_hint !== s.timezone ? '<div style="font-size:0.72rem;color:var(--hbl-muted);">Est: ' + escapeHtml(s.region_hint) + '</div>' : '') + '</td>' +
        '</tr>';
    }).join('');

    renderPagination(pag, state.sessionsPage.total, state.sessionsPage.page, state.sessionsPage.limit, function (nextPage) {
      state.sessionsPage.page = nextPage;
      loadSessionsPage();
    });
  }

  // 3. CUSTOMER JOURNEY
  function renderJourney() {
    var funnelEl = document.getElementById('journeyFunnelContainer');
    var tableEl = document.getElementById('journeyMilestonesBody');
    var c = state.overview && state.overview.current;

    if (funnelEl) {
      if (!c) {
        funnelEl.innerHTML = '<div class="hbl-empty">Journey funnel requires the analytics SQL migration.</div>';
      } else {
        var stages = [
          { name: '1. Website Visitors', sub: 'Unique sessions opened', count: Number(c.sessions || 0) },
          { name: '2. Product Views', sub: 'Sessions viewing a product page', count: Number(c.product_view_sessions || 0) },
          { name: '3. Personalisation Started', sub: 'Sessions customising a book or gift', count: Number(c.personalisation_sessions || 0) },
          { name: '4. WhatsApp Enquiries', sub: 'Sessions clicking WhatsApp order CTA', count: Number(c.whatsapp_sessions || 0) },
          { name: '5. Confirmed Orders', sub: 'Verified orders recorded in Order Ledger', count: Number(c.confirmed_orders || 0) }
        ];
        var base = Math.max(1, stages[0].count);
        funnelEl.innerHTML = stages.map(function (st, idx) {
          var widthPct = stages[0].count > 0 ? Math.max(4, Math.round((st.count / base) * 100)) : 0;
          var stepRate = idx === 0
            ? '100%'
            : (stages[idx - 1].count > 0 ? ((st.count / stages[idx - 1].count) * 100).toFixed(1) + '% from prev' : '0%');
          return '<div class="hbl-funnel-step">' +
            '<div><div class="hbl-funnel-name">' + escapeHtml(st.name) + '</div><div class="hbl-funnel-sub">' + escapeHtml(st.sub) + '</div></div>' +
            '<div class="hbl-funnel-bar-bg"><div class="hbl-funnel-bar-fill" style="width:' + Math.min(100, widthPct) + '%">' + formatNum(st.count) + '</div></div>' +
            '<div class="hbl-funnel-rate">' + escapeHtml(stepRate) + '</div>' +
            '</div>';
        }).join('');
      }
    }

    if (tableEl) {
      var milestones = [
        ['Website opened', 'website_opened', c ? c.website_opened : null],
        ['Home page viewed', 'home_page_viewed', c ? c.home_page_viewed : null],
        ['Product category viewed', 'product_category_viewed', c ? c.category_viewed : null],
        ['Product details viewed', 'product_details_viewed', c ? c.product_views : null],
        ['Product personalisation started', 'personalisation_started', c ? c.personalisation_started : null],
        ['Product personalisation completed', 'personalisation_completed', c ? c.personalisation_completed : null],
        ['WhatsApp order button clicked', 'whatsapp_order_clicked', c ? c.whatsapp_enquiries : null],
        ['Review page visited', 'review_page_visited', c ? c.review_page_visited : null],
        ['Review submitted', 'review_submitted', c ? c.review_submitted_events : null],
        ['Bee Points page visited', 'bee_points_page_visited', c ? c.bee_points_page_visited : null],
        ['Bee Points lookup performed', 'bee_points_lookup_performed', c ? c.bee_points_lookup_performed : null]
      ];
      var opened = c ? Math.max(1, Number(c.website_opened || c.sessions || 0)) : 1;
      tableEl.innerHTML = milestones.map(function (m, i) {
        var val = m[2];
        var pct = (c && val !== null) ? ((Number(val) / opened) * 100).toFixed(1) + '%' : '—';
        return '<tr>' +
          '<td>' + (i + 1) + '</td>' +
          '<td><strong>' + escapeHtml(m[0]) + '</strong></td>' +
          '<td><code>' + escapeHtml(m[1]) + '</code></td>' +
          '<td>' + (val !== null ? '<strong>' + formatNum(val) + '</strong>' : '<span style="color:var(--hbl-muted);">Unavailable</span>') + '</td>' +
          '<td>' + escapeHtml(pct) + '</td>' +
          '</tr>';
      }).join('');
    }
  }

  // 4. PRODUCT ANALYTICS
  function getCategoryReviewSummary() {
    var map = {};
    function add(cat, rating) {
      var key = cat === 'divine' || cat === 'Divineseries' ? 'Story Books'
        : cat === 'return-gift' ? 'Return Gifts'
        : cat === 'reusable' ? 'Reusable Books'
        : cat === 'activity' ? 'Activity Books'
        : cat;
      if (!map[key]) map[key] = { sum: 0, count: 0 };
      map[key].sum += Number(rating || 5);
      map[key].count += 1;
    }
    (state.staticReviews.text || []).forEach(function (r) { add(r.category, r.stars); });
    (state.staticReviews.photos || []).forEach(function (r) { add(r.category, r.stars); });
    (state.staticReviews.videos || []).forEach(function (r) { add(r.category, r.stars); });
    (state.dynamicReviews || []).forEach(function (r) { if (r.status !== 'rejected') add(r.category, r.overall_rating); });
    return map;
  }

  function getMergedProductStats() {
    var statMap = {};
    (state.productStats || []).forEach(function (s) {
      statMap[String(s.product_id)] = s;
    });
    var revMap = getCategoryReviewSummary();
    var seen = {};
    var rows = state.catalog.map(function (item) {
      seen[item.id] = true;
      var s = statMap[item.id] || {};
      var views = Number(s.views || 0);
      var enquiries = Number(s.whatsapp_enquiries || 0);
      var conv = views > 0 ? (enquiries / views) * 100 : 0;
      var rev = revMap[item.category];
      return {
        id: item.id,
        title: item.title,
        category: item.category,
        price: item.price,
        views: views,
        uniqueVisitors: Number(s.unique_visitors || 0),
        personalisation: Number(s.personalisation_attempts || 0),
        enquiries: enquiries,
        orders: Number(s.confirmed_orders || 0),
        revenue: Number(s.confirmed_revenue || 0),
        convRate: conv,
        catRating: rev ? ((rev.sum / rev.count).toFixed(1) + '★ (' + rev.count + ')') : '—'
      };
    });

    (state.productStats || []).forEach(function (s) {
      var sid = String(s.product_id || '');
      if (!sid || seen[sid]) return;
      var views = Number(s.views || 0);
      var enquiries = Number(s.whatsapp_enquiries || 0);
      rows.push({
        id: sid,
        title: s.product_name || sid,
        category: s.product_category || 'Other Learning',
        price: 0,
        views: views,
        uniqueVisitors: Number(s.unique_visitors || 0),
        personalisation: Number(s.personalisation_attempts || 0),
        enquiries: enquiries,
        orders: Number(s.confirmed_orders || 0),
        revenue: Number(s.confirmed_revenue || 0),
        convRate: views > 0 ? (enquiries / views) * 100 : 0,
        catRating: '—'
      });
    });

    return rows;
  }

  function renderProductAnalytics() {
    var all = getMergedProductStats();
    var categories = ['Activity Books', 'Reusable Books', 'Story Books', 'Ocean Learning Kits', 'Return Gifts', 'Other Learning'];

    var catGrid = document.getElementById('categoryPerformanceGrid');
    if (catGrid) {
      catGrid.innerHTML = categories.map(function (cat) {
        var items = all.filter(function (p) { return p.category === cat; });
        var views = items.reduce(function (s, p) { return s + p.views; }, 0);
        var enq = items.reduce(function (s, p) { return s + p.enquiries; }, 0);
        var ord = items.reduce(function (s, p) { return s + p.orders; }, 0);
        var conv = views > 0 ? ((enq / views) * 100).toFixed(1) + '%' : '0%';
        return '<div class="hbl-kpi-card">' +
          '<div class="hbl-kpi-top"><span class="hbl-kpi-label">' + escapeHtml(cat) + '</span><span class="hbl-pill amber">' + items.length + ' items</span></div>' +
          '<div class="hbl-kpi-value">' + formatNum(views) + ' <span style="font-size:0.85rem;font-family:Nunito;color:var(--hbl-muted);">views</span></div>' +
          '<div class="hbl-kpi-foot"><span>' + formatNum(enq) + ' WA enquiries · ' + formatNum(ord) + ' orders</span><span class="hbl-pill green">' + conv + '</span></div>' +
          '</div>';
      }).join('');
    }

    var popEl = document.getElementById('popularProductsList');
    if (popEl) {
      var pop = all.filter(function (p) { return p.views > 0 || p.enquiries > 0; })
        .sort(function (a, b) { return (b.enquiries * 3 + b.views) - (a.enquiries * 3 + a.views); })
        .slice(0, 5);
      popEl.innerHTML = pop.length ? pop.map(function (p) {
        return '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f4efe4;gap:8px;">' +
          '<span style="font-weight:700;font-size:0.85rem;">' + escapeHtml(p.title) + '</span>' +
          '<span class="hbl-pill green">' + p.views + ' views · ' + p.enquiries + ' WA</span></div>';
      }).join('') : '<div class="hbl-empty">No product activity recorded in this period.</div>';
    }

    var lowEl = document.getElementById('lowConversionProductsList');
    if (lowEl) {
      var low = all.filter(function (p) { return p.views >= 3 && p.convRate < 15; })
        .sort(function (a, b) { return b.views - a.views; })
        .slice(0, 5);
      lowEl.innerHTML = low.length ? low.map(function (p) {
        return '<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid #f4efe4;gap:8px;">' +
          '<span style="font-weight:700;font-size:0.85rem;">' + escapeHtml(p.title) + '</span>' +
          '<span class="hbl-pill amber">' + p.views + ' views · ' + p.enquiries + ' WA (' + p.convRate.toFixed(1) + '%)</span></div>';
      }).join('') : '<div class="hbl-empty">No high-view / low-enquiry outliers detected yet.</div>';
    }

    renderProductsTable(all);
  }

  function renderProductsTable(precomputed) {
    var tbody = document.getElementById('productsTableBody');
    var pag = document.getElementById('productsPagination');
    if (!tbody) return;

    var rows = precomputed || getMergedProductStats();
    var q = ((document.getElementById('productSearchFilter') || {}).value || '').trim().toLowerCase();
    var cat = (document.getElementById('productCategoryFilter') || {}).value || 'all';
    var sort = (document.getElementById('productSortFilter') || {}).value || 'views_desc';

    var filtered = rows.filter(function (p) {
      var mCat = (cat === 'all' || p.category === cat);
      var mQ = !q || p.title.toLowerCase().indexOf(q) !== -1 || p.id.toLowerCase().indexOf(q) !== -1;
      return mCat && mQ;
    });

    filtered.sort(function (a, b) {
      if (sort === 'enquiries_desc') return b.enquiries - a.enquiries || b.views - a.views;
      if (sort === 'orders_desc') return b.orders - a.orders || b.enquiries - a.enquiries;
      if (sort === 'conv_desc') return b.convRate - a.convRate || b.views - a.views;
      if (sort === 'name_asc') return a.title.localeCompare(b.title);
      return b.views - a.views || b.enquiries - a.enquiries;
    });

    var limit = 15;
    var maxPage = Math.max(0, Math.ceil(filtered.length / limit) - 1);
    if (state.productsPage > maxPage) state.productsPage = maxPage;
    var slice = filtered.slice(state.productsPage * limit, (state.productsPage + 1) * limit);

    tbody.innerHTML = slice.length ? slice.map(function (p) {
      return '<tr>' +
        '<td><strong>' + escapeHtml(p.title) + '</strong><div style="font-size:0.72rem;color:var(--hbl-muted);">ID: ' + escapeHtml(p.id) + '</div></td>' +
        '<td><span class="hbl-pill amber">' + escapeHtml(p.category) + '</span></td>' +
        '<td>' + (p.price ? formatCurrency(p.price) : '—') + '</td>' +
        '<td><strong>' + formatNum(p.views) + '</strong></td>' +
        '<td>' + formatNum(p.uniqueVisitors) + '</td>' +
        '<td>' + formatNum(p.personalisation) + '</td>' +
        '<td><strong>' + formatNum(p.enquiries) + '</strong></td>' +
        '<td>' + (state.schemaReady.orders ? formatNum(p.orders) : '<span style="color:var(--hbl-muted);">Unavailable</span>') + '</td>' +
        '<td><span class="hbl-pill ' + (p.convRate >= 10 ? 'green' : 'gray') + '">' + p.convRate.toFixed(1) + '%</span></td>' +
        '<td>' + escapeHtml(p.catRating) + '</td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="10"><div class="hbl-empty">No matching products found.</div></td></tr>';

    renderPagination(pag, filtered.length, state.productsPage, limit, function (next) {
      state.productsPage = next;
      renderProductsTable();
    });
  }

  // 5. CUSTOMER INSIGHTS
  function getUnifiedCustomers() {
    var map = {};
    (state.customers || []).forEach(function (c) {
      var key = c.mobile || c.id;
      map[key] = {
        id: c.id,
        name: c.name,
        mobile: c.mobile,
        firstDate: c.created_at,
        lastDate: c.updated_at || c.created_at,
        ordersCount: Number(c.total_orders || 0),
        totalSpent: Number(c.total_spent || 0),
        points: Number(c.points || 0),
        notes: c.notes || '',
        orders: [],
        transactions: [],
        reviews: []
      };
    });

    (state.orders || []).forEach(function (o) {
      var key = o.customer_mobile || o.customer_id;
      if (!key) return;
      if (!map[key]) {
        map[key] = {
          id: key, name: o.customer_name, mobile: o.customer_mobile || '',
          firstDate: o.ordered_at, lastDate: o.ordered_at,
          ordersCount: 0, totalSpent: 0, points: 0, notes: '',
          orders: [], transactions: [], reviews: []
        };
      }
      map[key].orders.push(o);
      if (o.ordered_at && (!map[key].lastDate || new Date(o.ordered_at) > new Date(map[key].lastDate))) {
        map[key].lastDate = o.ordered_at;
      }
    });

    (state.dynamicReviews || []).forEach(function (r) {
      var key = r.phone || ('rev:' + r.name.toLowerCase());
      if (r.phone && map[r.phone]) {
        map[r.phone].reviews.push(r);
      } else if (map[key]) {
        map[key].reviews.push(r);
      } else {
        var found = Object.values(map).find(function (c) {
          return c.name.toLowerCase() === String(r.name || '').toLowerCase();
        });
        if (found) found.reviews.push(r);
      }
    });

    return Object.values(map);
  }

  function renderCustomersDirectory() {
    var tbody = document.getElementById('customersTableBody');
    var pag = document.getElementById('customersPagination');
    if (!tbody) return;

    var q = ((document.getElementById('customersSearch') || {}).value || '').trim().toLowerCase();
    var all = getUnifiedCustomers().filter(function (c) {
      return !q || c.name.toLowerCase().indexOf(q) !== -1 ||
        String(c.mobile || '').indexOf(q) !== -1 ||
        (c.notes && c.notes.toLowerCase().indexOf(q) !== -1);
    });

    all.sort(function (a, b) { return b.totalSpent - a.totalSpent || b.points - a.points; });

    var limit = 20;
    var maxPage = Math.max(0, Math.ceil(all.length / limit) - 1);
    if (state.customersPage > maxPage) state.customersPage = maxPage;
    var slice = all.slice(state.customersPage * limit, (state.customersPage + 1) * limit);

    tbody.innerHTML = slice.length ? slice.map(function (c) {
      return '<tr>' +
        '<td><strong>' + escapeHtml(c.name) + '</strong><div style="font-size:0.72rem;color:var(--hbl-muted);">ID: ' + escapeHtml(String(c.id).slice(0, 8)) + '</div></td>' +
        '<td><code>' + escapeHtml(maskMobile(c.mobile)) + '</code></td>' +
        '<td>' + escapeHtml(formatDateShort(c.firstDate)) + '</td>' +
        '<td>' + escapeHtml(formatDateShort(c.lastDate)) + '</td>' +
        '<td>' + formatNum(c.ordersCount) + '</td>' +
        '<td><strong>' + formatCurrency(c.totalSpent) + '</strong></td>' +
        '<td><span class="hbl-pill amber">' + formatNum(c.points) + ' 🐝</span></td>' +
        '<td>' + formatNum(c.reviews.length) + '</td>' +
        '<td><button type="button" class="hbl-btn hbl-btn-sm" onclick="window.HBLAdmin.openCustomerProfile(\'' + escapeHtml(String(c.mobile || c.id)) + '\')">View Profile</button></td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="9"><div class="hbl-empty">No customers found.</div></td></tr>';

    renderPagination(pag, all.length, state.customersPage, limit, function (next) {
      state.customersPage = next;
      renderCustomersDirectory();
    });
  }

  function renderProfileModalContent(cust, orders, txs, isLoading) {
    var ordersHtml = isLoading
      ? '<li style="color:var(--hbl-muted);">Loading customer orders…</li>'
      : (orders && orders.length
          ? orders.map(function (o) {
              return '<li><strong>' + escapeHtml(o.order_ref) + '</strong> — ' + escapeHtml(o.product_name || 'Custom Order') +
                ' · ' + formatCurrency(o.order_amount) + ' (' + escapeHtml(formatDateShort(o.ordered_at)) + ')</li>';
            }).join('')
          : '<li style="color:var(--hbl-muted);">No itemized orders in Order Ledger yet (Summary shows ' + cust.ordersCount + ' orders, ' + formatCurrency(cust.totalSpent) + ').</li>');

    var txHtml = isLoading
      ? '<li style="color:var(--hbl-muted);">Loading Bee Points ledger…</li>'
      : (txs && txs.length
          ? txs.map(function (t) {
              var badgeCls = t.tx_type === 'redeem' || t.tx_type === 'refund' || t.tx_type === 'reversal' ? 'red' : (t.tx_type === 'expired' ? 'amber' : (t.tx_type === 'earn' ? 'green' : 'blue'));
              return '<li><span class="hbl-pill ' + badgeCls + '">' + escapeHtml(t.tx_type) + '</span> ' +
                (t.points_delta > 0 ? '+' : '') + formatNum(t.points_delta) + ' pts — ' + escapeHtml(t.notes || t.order_ref || formatDateShort(t.created_at)) +
                ' <span style="color:var(--hbl-muted);font-size:0.78rem;">(' + escapeHtml(formatDateShort(t.created_at)) + ')</span></li>';
            }).join('')
          : '<li style="color:var(--hbl-muted);">No points transaction history recorded yet.</li>');

    var revHtml = cust.reviews.length
      ? cust.reviews.map(function (r) {
          return '<li>' + Number(r.overall_rating || 5).toFixed(1) + '★ — "' + escapeHtml(r.parent_quote) + '"</li>';
        }).join('')
      : '<li style="color:var(--hbl-muted);">No reviews matched to this customer.</li>';

    return '<div class="hbl-kpi-grid" style="margin-bottom:16px;">' +
      '<div class="hbl-kpi-card"><div class="hbl-kpi-label">Mobile</div><div class="hbl-kpi-value" style="font-size:1.15rem;">' + escapeHtml(cust.mobile || '—') + '</div></div>' +
      '<div class="hbl-kpi-card"><div class="hbl-kpi-label">Bee Points</div><div class="hbl-kpi-value" style="font-size:1.35rem;">' + formatNum(cust.points) + ' 🐝</div></div>' +
      '<div class="hbl-kpi-card"><div class="hbl-kpi-label">Orders / Spent</div><div class="hbl-kpi-value" style="font-size:1.15rem;">' + cust.ordersCount + ' · ' + formatCurrency(cust.totalSpent) + '</div></div>' +
      '</div>' +
      (cust.notes ? '<p style="font-size:0.86rem;"><strong>Notes:</strong> ' + escapeHtml(cust.notes) + '</p>' : '') +
      '<p style="font-size:0.78rem;color:var(--hbl-muted);background:#fff9eb;border:1px solid #f0e3bf;padding:8px 10px;border-radius:8px;margin-bottom:12px;">' +
      '🔒 Privacy notice: Anonymous browsing sessions are intentionally not linked to Bee Points customer profiles so unauthenticated public lookups cannot merge unrelated visitors.</p>' +
      '<h3 style="margin:14px 0 6px;font-size:0.95rem;">Confirmed Orders</h3><ul style="padding-left:18px;font-size:0.85rem;line-height:1.7;">' + ordersHtml + '</ul>' +
      '<h3 style="margin:14px 0 6px;font-size:0.95rem;">Bee Points Ledger</h3><ul style="padding-left:18px;font-size:0.85rem;line-height:1.7;">' + txHtml + '</ul>' +
      '<h3 style="margin:14px 0 6px;font-size:0.95rem;">Reviews</h3><ul style="padding-left:18px;font-size:0.85rem;line-height:1.7;">' + revHtml + '</ul>';
  }

  async function openCustomerProfile(key) {
    var cust = getUnifiedCustomers().find(function (c) {
      return String(c.mobile || c.id) === String(key);
    });
    if (!cust) return;
    document.getElementById('profileModalTitle').textContent = cust.name + ' — Customer Profile';
    var body = document.getElementById('profileModalBody');
    var isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(cust.id || ''));

    body.innerHTML = renderProfileModalContent(cust, cust.orders, [], isUuid && Boolean(supabaseClient));
    openModal('profileModal');

    if (isUuid && supabaseClient) {
      try {
        var res = await supabaseClient.rpc('get_customer_profile_details', { p_customer_id: cust.id });
        if (!res.error && res.data) {
          body.innerHTML = renderProfileModalContent(
            cust,
            res.data.orders || cust.orders || [],
            res.data.transactions || [],
            false
          );
          return;
        }
      } catch (_e) {}
      body.innerHTML = renderProfileModalContent(cust, cust.orders || [], [], false);
    }
  }

  // 6. MARKETING ANALYTICS
  function renderMarketing() {
    var m = state.marketingStats || {};
    var sources = m.sources || [];
    var campaigns = m.campaigns || [];

    var chartBox = document.getElementById('marketingSourceChart');
    if (chartBox) {
      var mapped = sources.map(function (s) {
        return { label: s.source + ' (' + s.whatsapp_enquiries + ' WA)', count: s.visitors };
      });
      renderBarList('marketingSourceChart', mapped, 'No traffic source data recorded yet.');
    }

    var sBody = document.getElementById('marketingSourcesBody');
    if (sBody) {
      sBody.innerHTML = sources.length ? sources.map(function (s) {
        return '<tr>' +
          '<td><strong>' + escapeHtml(s.source) + '</strong></td>' +
          '<td>' + formatNum(s.visits) + '</td>' +
          '<td>' + formatNum(s.visitors) + '</td>' +
          '<td>' + formatNum(s.product_views) + '</td>' +
          '<td><strong>' + formatNum(s.whatsapp_enquiries) + '</strong></td>' +
          '<td>' + (state.schemaReady.orders ? formatNum(s.confirmed_orders) : '<span style="color:var(--hbl-muted);">Unavailable</span>') + '</td>' +
          '<td>' + (state.schemaReady.orders ? formatCurrency(s.revenue) : '<span style="color:var(--hbl-muted);">Unavailable</span>') + '</td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="7"><div class="hbl-empty">No source data in selected date range.</div></td></tr>';
    }

    var cBody = document.getElementById('marketingCampaignsBody');
    if (cBody) {
      cBody.innerHTML = campaigns.length ? campaigns.map(function (c) {
        return '<tr>' +
          '<td><code>' + escapeHtml(c.utm_source) + '</code></td>' +
          '<td><code>' + escapeHtml(c.utm_medium) + '</code></td>' +
          '<td><strong>' + escapeHtml(c.utm_campaign) + '</strong></td>' +
          '<td>' + formatNum(c.visits) + '</td>' +
          '<td>' + formatNum(c.visitors) + '</td>' +
          '<td>' + formatNum(c.product_views) + '</td>' +
          '<td><strong>' + formatNum(c.whatsapp_enquiries) + '</strong></td>' +
          '</tr>';
      }).join('') : '<tr><td colspan="7"><div class="hbl-empty">No UTM campaign visits yet. Use the UTM Builder above to tag links!</div></td></tr>';
    }
  }

  function updateUtmBuilder() {
    var base = (document.getElementById('utmLanding') || {}).value || 'https://honeybeelearning.co.in/';
    var src = ((document.getElementById('utmSourceInput') || {}).value || '').trim();
    var med = ((document.getElementById('utmMediumInput') || {}).value || '').trim();
    var camp = ((document.getElementById('utmCampaignInput') || {}).value || '').trim();
    var out = document.getElementById('utmGeneratedUrl');
    if (!out) return;
    try {
      var u = new URL(base);
      if (src) u.searchParams.set('utm_source', src);
      if (med) u.searchParams.set('utm_medium', med);
      if (camp) u.searchParams.set('utm_campaign', camp);
      out.value = u.toString();
    } catch (_) {
      out.value = base;
    }
  }

  function copyUtmUrl() {
    var out = document.getElementById('utmGeneratedUrl');
    if (!out) return;
    navigator.clipboard && navigator.clipboard.writeText(out.value);
    alert('Campaign URL copied to clipboard!');
  }

  // 7. BEE POINTS & TRANSACTIONS
  function renderBeePoints() {
    var customers = state.customers || [];
    var sum = state.bpSummary;
    var hasLedger = Boolean(state.schemaReady.transactions && sum);
    var totalCustomers = hasLedger ? Number(sum.total_customers || 0) : customers.length;
    var totalOutstanding = hasLedger
      ? Number(sum.total_outstanding_points || 0)
      : customers.reduce(function (s, c) { return s + Number(c.points || 0); }, 0);
    var totalIssued = hasLedger ? Number(sum.total_points_issued || 0) : null;
    var totalRedeemed = hasLedger ? Number(sum.total_points_redeemed || 0) : null;
    var avgPtsPerOrder = (hasLedger && sum.avg_points_per_order !== null && sum.avg_points_per_order !== undefined)
      ? Number(sum.avg_points_per_order)
      : null;

    var grid = document.getElementById('beePointsKpiGrid');
    if (grid) {
      grid.innerHTML = [
        { label: 'Registered Customers', val: formatNum(totalCustomers), icon: '👥' },
        { label: 'Current Outstanding Points', val: formatNum(totalOutstanding) + ' 🐝', icon: '🍯' },
        { label: 'Points Issued (All-Time)', val: hasLedger ? formatNum(totalIssued) : 'Unavailable', icon: '➕' },
        { label: 'Points Redeemed (All-Time)', val: hasLedger ? formatNum(totalRedeemed) : 'Unavailable', icon: '🎁' },
        { label: 'Avg Points / Ledger Order', val: avgPtsPerOrder !== null ? formatNum(avgPtsPerOrder) : 'Unavailable', icon: '📦' }
      ].map(function (k) {
        return '<div class="hbl-kpi-card"><div class="hbl-kpi-top"><span class="hbl-kpi-label">' + k.label + '</span><span class="hbl-kpi-icon">' + k.icon + '</span></div>' +
          '<div class="hbl-kpi-value ' + (k.val === 'Unavailable' ? 'unavailable' : '') + '">' + escapeHtml(k.val) + '</div></div>';
      }).join('');
    }

    renderBpTable();
    renderBpTopCustomers();
    renderBpTransactionsTable();
  }

  function renderBpTable() {
    var tbody = document.getElementById('bpTableBody');
    var pag = document.getElementById('bpPagination');
    if (!tbody) return;

    var q = ((document.getElementById('bpSearch') || {}).value || '').trim().toLowerCase();
    var sort = (document.getElementById('bpSort') || {}).value || 'points_desc';

    var list = (state.customers || []).filter(function (c) {
      return !q || c.name.toLowerCase().indexOf(q) !== -1 ||
        String(c.mobile || '').indexOf(q) !== -1 ||
        (c.notes && c.notes.toLowerCase().indexOf(q) !== -1);
    });

    list.sort(function (a, b) {
      if (sort === 'spent_desc') return Number(b.total_spent) - Number(a.total_spent);
      if (sort === 'orders_desc') return Number(b.total_orders) - Number(a.total_orders);
      if (sort === 'recent_desc') return new Date(b.created_at) - new Date(a.created_at);
      return Number(b.points) - Number(a.points);
    });

    var limit = 15;
    var maxPage = Math.max(0, Math.ceil(list.length / limit) - 1);
    if (state.bpPage > maxPage) state.bpPage = maxPage;
    var slice = list.slice(state.bpPage * limit, (state.bpPage + 1) * limit);

    tbody.innerHTML = slice.length ? slice.map(function (c, idx) {
      return '<tr>' +
        '<td>' + (state.bpPage * limit + idx + 1) + '</td>' +
        '<td><strong>' + escapeHtml(c.name) + '</strong>' + (c.notes ? '<div style="font-size:0.73rem;color:var(--hbl-muted);">' + escapeHtml(c.notes) + '</div>' : '') + '</td>' +
        '<td><code>' + escapeHtml(maskMobile(c.mobile)) + '</code></td>' +
        '<td><span class="hbl-pill amber">' + formatNum(c.points) + ' 🐝</span></td>' +
        '<td>' + formatNum(c.total_orders) + '</td>' +
        '<td>' + formatCurrency(c.total_spent) + '</td>' +
        '<td>' + escapeHtml(formatDateShort(c.created_at)) + '</td>' +
        '<td><div style="display:flex;gap:6px;">' +
        '<button type="button" class="hbl-btn hbl-btn-sm" onclick="window.HBLAdmin.openCustomerModal(\'' + escapeHtml(c.id) + '\')">✏️ Edit</button>' +
        '<button type="button" class="hbl-btn hbl-btn-sm hbl-btn-danger" onclick="window.HBLAdmin.openDeleteModal(\'' + escapeHtml(c.id) + '\', \'' + escapeHtml(c.name) + '\')">🗑️</button>' +
        '</div></td></tr>';
    }).join('') : '<tr><td colspan="8"><div class="hbl-empty">No Bee Points customers found.</div></td></tr>';

    renderPagination(pag, list.length, state.bpPage, limit, function (next) {
      state.bpPage = next;
      renderBpTable();
    });
  }

  function renderBpTopCustomers() {
    var box = document.getElementById('bpTopCustomersList');
    if (!box) return;
    var top = (state.customers || []).slice().sort(function (a, b) {
      return Number(b.total_orders) - Number(a.total_orders) || Number(b.points) - Number(a.points);
    }).slice(0, 6);
    box.innerHTML = top.length ? top.map(function (c, i) {
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px solid #f4efe4;">' +
        '<div><strong>' + (i + 1) + '. ' + escapeHtml(c.name) + '</strong><div style="font-size:0.74rem;color:var(--hbl-muted);">' + c.total_orders + ' orders · ' + formatCurrency(c.total_spent) + '</div></div>' +
        '<span class="hbl-pill amber">' + formatNum(c.points) + ' pts</span></div>';
    }).join('') : '<div class="hbl-empty">No customers yet.</div>';
  }

  function renderBpTransactionsTable() {
    var tbody = document.getElementById('bpTxTableBody');
    var pag = document.getElementById('bpTxPagination');
    if (!tbody) return;
    if (!state.schemaReady.transactions) {
      tbody.innerHTML = '<tr><td colspan="6"><div class="hbl-empty">Run SQL migration to enable points earn/redeem ledger.</div></td></tr>';
      if (pag) pag.innerHTML = '';
      return;
    }

    var slice = state.bpTxState.rows || [];
    var custById = {};
    (state.customers || []).forEach(function (c) { custById[c.id] = c; });

    tbody.innerHTML = slice.length ? slice.map(function (t) {
      var c = custById[t.customer_id];
      var badgeCls = (t.tx_type === 'redeem' || t.tx_type === 'refund' || t.tx_type === 'reversal')
        ? 'red'
        : (t.tx_type === 'expired' ? 'amber' : (t.tx_type === 'earn' ? 'green' : 'blue'));
      return '<tr>' +
        '<td>' + escapeHtml(formatDateShort(t.created_at)) + '</td>' +
        '<td>' + escapeHtml(t.customer_name || (c ? c.name : 'Unknown')) + '</td>' +
        '<td><span class="hbl-pill ' + badgeCls + '">' + escapeHtml(t.tx_type) + '</span></td>' +
        '<td><strong>' + (t.points_delta > 0 ? '+' : '') + formatNum(t.points_delta) + '</strong></td>' +
        '<td>' + (Number(t.order_amount) > 0 ? formatCurrency(t.order_amount) : '—') + '</td>' +
        '<td>' + escapeHtml(t.notes || t.order_ref || '—') + '</td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="6"><div class="hbl-empty">No transactions match current filters.</div></td></tr>';

    renderPagination(pag, state.bpTxState.total, state.bpTxState.page, state.bpTxState.limit, function (next) {
      state.bpTxState.page = next;
      loadBpTransactionsPage();
    });
  }

  // 8. REVIEWS & FEEDBACK
  function getCombinedReviews() {
    var list = [];
    (state.dynamicReviews || []).forEach(function (r) {
      list.push({
        id: r.id,
        isDynamic: true,
        name: r.name,
        location: r.location,
        category: r.category,
        rating: Number(r.overall_rating || 5),
        text: r.parent_quote,
        date: r.created_at,
        status: r.status || 'pending',
        raw: r
      });
    });
    (state.staticReviews.text || []).forEach(function (r, idx) {
      list.push({
        id: 'static-t-' + idx,
        isDynamic: false,
        name: r.name,
        location: r.loc,
        category: r.category === 'Divineseries' ? 'divine' : r.category,
        rating: Number(r.stars || 5),
        text: r.text,
        date: r.date,
        status: 'published',
        raw: r
      });
    });
    return list;
  }

  function renderReviews() {
    var all = getCombinedReviews();
    var total = all.length + (state.staticReviews.photos || []).length + (state.staticReviews.videos || []).length;
    var pendingCount = (state.dynamicReviews || []).filter(function (r) { return r.status === 'pending'; }).length;

    var badge = document.getElementById('pendingReviewsBadge');
    if (badge) {
      badge.textContent = String(pendingCount);
      badge.style.display = pendingCount > 0 ? 'inline-block' : 'none';
    }

    var allRatings = all.map(function (r) { return r.rating; })
      .concat((state.staticReviews.photos || []).map(function (r) { return Number(r.stars || 5); }))
      .concat((state.staticReviews.videos || []).map(function (r) { return Number(r.stars || 5); }));
    var avg = allRatings.length ? (allRatings.reduce(function (a, b) { return a + b; }, 0) / allRatings.length).toFixed(2) : '—';
    var fiveStarPct = allRatings.length ? Math.round((allRatings.filter(function (n) { return n >= 4.5; }).length / allRatings.length) * 100) : 0;

    var grid = document.getElementById('reviewsKpiGrid');
    if (grid) {
      grid.innerHTML = [
        { label: 'Total Reviews', val: formatNum(total), icon: '⭐' },
        { label: 'Average Rating', val: avg + ' ★', icon: '🏆' },
        { label: 'Awaiting Approval', val: state.schemaReady.reviews ? formatNum(pendingCount) : 'Unavailable', icon: '⏳' },
        { label: '5-Star Share', val: fiveStarPct + '%', icon: '💛' }
      ].map(function (k) {
        return '<div class="hbl-kpi-card"><div class="hbl-kpi-top"><span class="hbl-kpi-label">' + k.label + '</span><span class="hbl-kpi-icon">' + k.icon + '</span></div>' +
          '<div class="hbl-kpi-value ' + (k.val === 'Unavailable' ? 'unavailable' : '') + '">' + escapeHtml(k.val) + '</div></div>';
      }).join('');
    }

    var dist = [5, 4, 3, 2, 1].map(function (star) {
      return {
        label: star + ' Stars',
        count: allRatings.filter(function (r) { return Math.round(r) === star; }).length
      };
    });
    renderBarList('reviewsDistChart', dist, 'No ratings yet.');

    var revMap = getCategoryReviewSummary();
    var catRows = Object.keys(revMap).map(function (cat) {
      var info = revMap[cat];
      return { label: cat + ' (' + (info.sum / info.count).toFixed(1) + '★)', count: info.count };
    });
    renderBarList('reviewsCategoryList', catRows, 'No category ratings yet.');

    renderReviewsTable(all);
  }

  function renderReviewsTable(precomputed) {
    var tbody = document.getElementById('reviewsTableBody');
    var pag = document.getElementById('reviewsPagination');
    if (!tbody) return;

    var all = precomputed || getCombinedReviews();
    var q = ((document.getElementById('reviewsSearch') || {}).value || '').trim().toLowerCase();
    var st = (document.getElementById('reviewsStatusFilter') || {}).value || 'all';
    var cat = (document.getElementById('reviewsCatFilter') || {}).value || 'all';

    var filtered = all.filter(function (r) {
      var mSt = st === 'all' || r.status === st;
      var mCat = cat === 'all' || String(r.category || '').toLowerCase().indexOf(cat) !== -1;
      var mQ = !q || String(r.name || '').toLowerCase().indexOf(q) !== -1 ||
        String(r.location || '').toLowerCase().indexOf(q) !== -1 ||
        String(r.text || '').toLowerCase().indexOf(q) !== -1;
      return mSt && mCat && mQ;
    });

    var limit = 15;
    var maxPage = Math.max(0, Math.ceil(filtered.length / limit) - 1);
    if (state.reviewsPage > maxPage) state.reviewsPage = maxPage;
    var slice = filtered.slice(state.reviewsPage * limit, (state.reviewsPage + 1) * limit);

    tbody.innerHTML = slice.length ? slice.map(function (r) {
      var statusCls = r.status === 'approved' || r.status === 'published' ? 'green' : (r.status === 'pending' ? 'amber' : 'red');
      var actions = r.isDynamic
        ? '<div style="display:flex;gap:5px;flex-wrap:wrap;">' +
          (r.status !== 'approved' ? '<button type="button" class="hbl-btn hbl-btn-sm hbl-btn-green" onclick="window.HBLAdmin.updateReviewStatus(\'' + escapeHtml(r.id) + '\', \'approved\')">✓ Approve</button>' : '') +
          (r.status !== 'rejected' ? '<button type="button" class="hbl-btn hbl-btn-sm hbl-btn-danger" onclick="window.HBLAdmin.updateReviewStatus(\'' + escapeHtml(r.id) + '\', \'rejected\')">✕ Reject</button>' : '') +
          '</div>'
        : '<span style="font-size:0.75rem;color:var(--hbl-muted);">Static JSON</span>';
      return '<tr>' +
        '<td><strong>' + escapeHtml(r.name) + '</strong><div style="font-size:0.73rem;color:var(--hbl-muted);">' + escapeHtml(r.location) + '</div></td>' +
        '<td><span class="hbl-pill blue">' + escapeHtml(r.category) + '</span></td>' +
        '<td><strong>' + Number(r.rating).toFixed(1) + ' ★</strong></td>' +
        '<td style="max-width:320px;">' + escapeHtml(r.text) + '</td>' +
        '<td>' + escapeHtml(r.isDynamic ? formatDateShort(r.date) : (r.date || '—')) + '</td>' +
        '<td><span class="hbl-pill ' + statusCls + '">' + escapeHtml(r.status) + '</span></td>' +
        '<td>' + actions + '</td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="7"><div class="hbl-empty">No matching reviews.</div></td></tr>';

    renderPagination(pag, filtered.length, state.reviewsPage, limit, function (next) {
      state.reviewsPage = next;
      renderReviewsTable();
    });
  }

  async function updateReviewStatus(id, status) {
    if (!supabaseClient) return;
    var res = await supabaseClient.from('customer_reviews').update({ status: status }).eq('id', id);
    if (res.error) {
      alert('Could not update review status: ' + res.error.message);
      return;
    }
    await loadDynamicReviews();
    renderReviews();
  }

  // 9. RECENT ACTIVITY
  function renderActivityTable() {
    var tbody = document.getElementById('activityTableBody');
    var pag = document.getElementById('activityPagination');
    if (!tbody) return;

    var rows = state.eventsPage.rows || [];
    if (!rows.length) {
      tbody.innerHTML = '<tr><td colspan="6"><div class="hbl-empty"><div class="hbl-empty-icon">⚡</div>' +
        (state.schemaReady.analytics ? 'No events recorded in this period.' : 'Run SQL migration to enable activity event logging.') +
        '</div></td></tr>';
      if (pag) pag.innerHTML = '';
      return;
    }

    tbody.innerHTML = rows.map(function (ev) {
      var meta = ev.metadata && typeof ev.metadata === 'object' ? Object.keys(ev.metadata).map(function (k) {
        return k + ': ' + ev.metadata[k];
      }).join(' · ') : '';
      return '<tr>' +
        '<td>' + escapeHtml(formatDateTime(ev.created_at)) + '</td>' +
        '<td><span class="hbl-pill ' + (ev.event_name === 'whatsapp_order_clicked' ? 'green' : (ev.event_name === 'review_submitted' ? 'amber' : 'blue')) + '">' +
        escapeHtml(ev.event_name) + '</span></td>' +
        '<td><code>' + escapeHtml(ev.page_path || '/') + '</code>' +
        (ev.product_name ? '<div style="font-size:0.76rem;font-weight:700;">' + escapeHtml(ev.product_name) + '</div>' : '') + '</td>' +
        '<td>' + escapeHtml(ev.traffic_source || 'Direct') + (ev.utm_campaign ? ' · ' + escapeHtml(ev.utm_campaign) : '') + '</td>' +
        '<td><code>' + escapeHtml(String(ev.visitor_id || '').slice(0, 8)) + '</code></td>' +
        '<td style="font-size:0.76rem;color:var(--hbl-muted);">' + escapeHtml(meta || '—') + '</td>' +
        '</tr>';
    }).join('');

    renderPagination(pag, state.eventsPage.total, state.eventsPage.page, state.eventsPage.limit, function (next) {
      state.eventsPage.page = next;
      loadActivityPage();
    });
  }

  // 10. SETTINGS & HEALTH
  function checkSystemHealth() {
    var hList = document.getElementById('settingsHealthList');
    if (hList) {
      var checks = [
        ['Supabase Connection & Auth', Boolean(supabaseClient), 'Connected to ' + SUPABASE_URL],
        ['bee_points_customers', true, state.customers.length + ' customer records accessible'],
        ['analytics_sessions & analytics_events RPCs', state.schemaReady.analytics, state.schemaReady.analytics ? 'Tracking & aggregation active' : 'Not installed yet (see SQL migration)'],
        ['bee_points_transactions', state.schemaReady.transactions, state.schemaReady.transactions ? 'Points ledger active' : 'Not installed yet'],
        ['customer_orders', state.schemaReady.orders, state.schemaReady.orders ? 'Confirmed Order Ledger active' : 'Not installed yet'],
        ['Order CRM (hbl_order_items / hbl_order_shipping)', state.schemaReady.crm, state.schemaReady.crm ? 'Order CRM schema & RPCs active' : 'Run 20261218_order_crm.sql migration'],
        ['customer_reviews', state.schemaReady.reviews, state.schemaReady.reviews ? 'Review persistence & moderation active' : 'Not installed yet']
      ];
      hList.innerHTML = checks.map(function (c) {
        return '<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid #f4efe4;gap:10px;">' +
          '<div><strong>' + escapeHtml(c[0]) + '</strong><div style="font-size:0.75rem;color:var(--hbl-muted);">' + escapeHtml(c[2]) + '</div></div>' +
          '<span class="hbl-pill ' + (c[1] ? 'green' : 'amber') + '">' + (c[1] ? 'Ready' : 'Setup Needed') + '</span></div>';
      }).join('');
    }

    var intList = document.getElementById('settingsIntegrationsList');
    if (intList) {
      intList.innerHTML =
        '<div style="padding:8px 0;border-bottom:1px solid #f4efe4;"><strong>Google Analytics 4</strong> <span class="hbl-pill green">Tag Active</span>' +
        '<div style="font-size:0.78rem;color:var(--hbl-muted);margin-top:3px;">Measurement ID <code>' + escapeHtml(cfg.GA4_MEASUREMENT_ID || 'G-R4YMNFP0WP') + '</code> receives events from tracker.js. GA4 Reporting API requires OAuth2/service-account credentials on a server backend, so first-party Supabase analytics powers this static dashboard directly.</div></div>' +
        '<div style="padding:8px 0;border-bottom:1px solid #f4efe4;"><strong>Meta Pixel</strong> <span class="hbl-pill green">Tag Active</span>' +
        '<div style="font-size:0.78rem;color:var(--hbl-muted);margin-top:3px;">Pixel ID <code>' + escapeHtml(cfg.META_PIXEL_ID || '1578885053978376') + '</code> receives PageView, ViewContent, Contact & custom events.</div></div>' +
        '<div style="padding:8px 0;border-bottom:1px solid #f4efe4;"><strong>Shipping Integration Layer</strong> <span class="hbl-pill amber">Manual Active</span>' +
        '<div style="font-size:0.78rem;color:var(--hbl-muted);margin-top:3px;">Provider-independent layer ready for Shiprocket, NimbusPost &amp; Shippo via backend Supabase Edge Functions. Live API calls stay disabled until server secrets are configured.</div></div>' +
        '<div style="padding:8px 0;"><strong>Privacy &amp; Opt-Out</strong> <span class="hbl-pill blue">Enabled</span>' +
        '<div style="font-size:0.78rem;color:var(--hbl-muted);margin-top:3px;">Tracker respects <code>Do Not Track</code> and the storefront footer opt-out toggle. Admin visits are excluded automatically.</div></div>';
    }
  }

  // ─── MODALS: CUSTOMER CRUD & ORDER/POINTS TRANSACTION ───
  function openModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.add('open');
  }
  function closeModal(id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('open');
  }

  function openCustomerModal(id) {
    state.editCustomerId = id || null;
    document.getElementById('modalError').style.display = 'none';
    if (id) {
      var c = state.customers.find(function (x) { return x.id === id; });
      if (!c) return;
      document.getElementById('customerModalTitle').textContent = 'Edit Customer ✏️';
      document.getElementById('modalName').value = c.name || '';
      document.getElementById('modalMobile').value = c.mobile || '';
      document.getElementById('modalPoints').value = c.points || 0;
      document.getElementById('modalOrders').value = c.total_orders || 0;
      document.getElementById('modalSpent').value = c.total_spent || 0;
      document.getElementById('modalNotes').value = c.notes || '';
    } else {
      document.getElementById('customerModalTitle').textContent = 'Add Customer 🐝';
      ['modalName', 'modalMobile', 'modalNotes'].forEach(function (fid) { document.getElementById(fid).value = ''; });
      ['modalPoints', 'modalOrders', 'modalSpent'].forEach(function (fid) { document.getElementById(fid).value = '0'; });
    }
    openModal('customerModal');
  }

  async function saveCustomer() {
    var name = document.getElementById('modalName').value.trim();
    var mobile = document.getElementById('modalMobile').value.trim();
    var points = parseInt(document.getElementById('modalPoints').value, 10) || 0;
    var orders = parseInt(document.getElementById('modalOrders').value, 10) || 0;
    var spent = parseFloat(document.getElementById('modalSpent').value) || 0;
    var notes = document.getElementById('modalNotes').value.trim();
    var errEl = document.getElementById('modalError');

    errEl.style.display = 'none';
    if (!name) { errEl.textContent = 'Customer name is required.'; errEl.style.display = 'block'; return; }
    if (!/^[0-9]{10}$/.test(mobile)) { errEl.textContent = 'Enter a valid 10-digit mobile number.'; errEl.style.display = 'block'; return; }
    if (points < 0) { errEl.textContent = 'Points cannot be negative.'; errEl.style.display = 'block'; return; }

    var btn = document.getElementById('modalSaveBtn');
    btn.disabled = true;
    try {
      var payload = { name: name, mobile: mobile, points: points, total_orders: orders, total_spent: spent, notes: notes, updated_at: new Date().toISOString() };
      var res;
      if (state.editCustomerId) {
        res = await supabaseClient.from('bee_points_customers').update(payload).eq('id', state.editCustomerId);
      } else {
        payload.created_at = new Date().toISOString();
        res = await supabaseClient.from('bee_points_customers').insert([payload]);
      }
      if (res.error) throw res.error;
      closeModal('customerModal');
      await refreshAll();
    } catch (err) {
      errEl.textContent = (err && err.code === '23505') ? 'Mobile number already exists.' : (err && err.message || 'Save failed.');
      errEl.style.display = 'block';
    } finally {
      btn.disabled = false;
    }
  }

  function openDeleteModal(id, name) {
    state.deleteCustomerId = id;
    document.getElementById('deleteCustomerName').textContent = name;
    openModal('deleteModal');
  }

  async function confirmDelete() {
    if (!state.deleteCustomerId || !supabaseClient) return;
    var res = await supabaseClient.from('bee_points_customers').delete().eq('id', state.deleteCustomerId);
    if (res.error) { alert('Delete failed: ' + res.error.message); return; }
    closeModal('deleteModal');
    await refreshAll();
  }

  function openOrderTxModal() {
    var sel = document.getElementById('txCustomerSelect');
    if (sel) {
      sel.innerHTML = (state.customers || []).map(function (c) {
        return '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.name) + ' (' + escapeHtml(maskMobile(c.mobile)) + ' · ' + c.points + ' pts)</option>';
      }).join('');
    }
    document.getElementById('txError').style.display = 'none';
    document.getElementById('txType').value = 'earn';
    onTxTypeChange();
    openModal('orderTxModal');
  }

  function onTxTypeChange() {
    var t = document.getElementById('txType').value;
    var showOrder = t === 'earn' || t === 'refund' || t === 'reversal';
    document.getElementById('txOrderFields').style.display = showOrder ? 'block' : 'none';
    if (t === 'earn') {
      document.getElementById('txPointsHint').textContent = '10 pts per ₹100';
      recalcTxPoints();
    } else if (t === 'redeem') {
      document.getElementById('txPointsHint').textContent = 'Positive number to deduct';
      document.getElementById('txPointsDelta').value = '100';
    } else if (t === 'refund' || t === 'reversal') {
      document.getElementById('txPointsHint').textContent = 'Positive number of points to reverse';
      document.getElementById('txPointsDelta').value = '0';
    } else if (t === 'expired') {
      document.getElementById('txPointsHint').textContent = 'Positive number of points to expire';
      document.getElementById('txPointsDelta').value = '0';
    } else {
      document.getElementById('txPointsHint').textContent = 'Positive or negative adjustment';
      document.getElementById('txPointsDelta').value = '0';
    }
  }

  function recalcTxPoints() {
    if (document.getElementById('txType').value !== 'earn') return;
    var amt = Number(document.getElementById('txOrderAmount').value || 0);
    document.getElementById('txPointsDelta').value = String(Math.floor(amt / 100) * 10);
  }

  async function saveOrderTransaction() {
    var custId = document.getElementById('txCustomerSelect').value;
    var txType = document.getElementById('txType').value;
    var prodSel = document.getElementById('txProductSelect');
    var prodId = prodSel ? prodSel.value : '';
    var prodOpt = prodSel && prodSel.selectedIndex >= 0 ? prodSel.options[prodSel.selectedIndex] : null;
    var prodName = prodId && prodOpt ? prodOpt.textContent.replace(/\s*\(₹\d+\)$/, '') : '';
    var prodCat = prodId && prodOpt ? (prodOpt.getAttribute('data-cat') || 'Other Learning') : 'Custom Order';
    var orderAmt = Number(document.getElementById('txOrderAmount').value || 0);
    var qty = parseInt(document.getElementById('txQuantity').value, 10) || 1;
    var source = document.getElementById('txTrafficSource').value;
    var rawPts = parseInt(document.getElementById('txPointsDelta').value, 10) || 0;
    var notes = document.getElementById('txNotes').value.trim();
    var errEl = document.getElementById('txError');
    errEl.style.display = 'none';

    var cust = (state.customers || []).find(function (c) { return c.id === custId; });
    if (!cust) { errEl.textContent = 'Select a customer first.'; errEl.style.display = 'block'; return; }

    var isDeduction = txType === 'redeem' || txType === 'refund' || txType === 'reversal' || txType === 'expired';
    var delta = isDeduction ? -Math.abs(rawPts) : rawPts;
    if ((Number(cust.points || 0) + delta) < 0) {
      errEl.textContent = 'Insufficient Bee Points balance for this transaction.';
      errEl.style.display = 'block';
      return;
    }

    var btn = document.getElementById('txSaveBtn');
    btn.disabled = true;
    try {
      var rpcRes = await supabaseClient.rpc('record_bee_points_transaction', {
        p_customer_id: cust.id,
        p_tx_type: txType,
        p_points_delta: rawPts,
        p_order_amount: (txType === 'earn' || txType === 'refund' || txType === 'reversal') ? orderAmt : 0,
        p_product_id: prodId || null,
        p_product_name: prodName || null,
        p_product_category: prodCat || null,
        p_quantity: qty,
        p_traffic_source: source || null,
        p_notes: notes || null
      });
      if (rpcRes.error) throw rpcRes.error;

      closeModal('orderTxModal');
      await refreshAll();
    } catch (err) {
      errEl.textContent = (err && err.message) || 'Failed to save transaction.';
      errEl.style.display = 'block';
    } finally {
      btn.disabled = false;
    }
  }

  // ─── PAGINATION & CSV EXPORT ───
  function renderPagination(el, total, page, limit, onPage) {
    if (!el) return;
    var totalPages = Math.max(1, Math.ceil(total / limit));
    if (total === 0) { el.innerHTML = ''; return; }
    el.innerHTML = '<span>Showing ' + (page * limit + 1) + '–' + Math.min(total, (page + 1) * limit) + ' of ' + formatNum(total) + '</span>' +
      '<div style="display:flex;gap:6px;">' +
      '<button type="button" class="hbl-btn hbl-btn-sm" ' + (page <= 0 ? 'disabled' : '') + ' data-p="' + (page - 1) + '">← Prev</button>' +
      '<span style="padding:5px 8px;">Page ' + (page + 1) + ' / ' + totalPages + '</span>' +
      '<button type="button" class="hbl-btn hbl-btn-sm" ' + (page >= totalPages - 1 ? 'disabled' : '') + ' data-p="' + (page + 1) + '">Next →</button>' +
      '</div>';
    el.querySelectorAll('button[data-p]').forEach(function (b) {
      b.addEventListener('click', function () {
        var next = parseInt(b.getAttribute('data-p'), 10);
        if (!isNaN(next) && next >= 0 && next < totalPages) onPage(next);
      });
    });
  }

  function safeCsvCell(val) {
    var s = String(val == null ? '' : val);
    if (/^[=+\-@]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function exportCsv(kind) {
    var headers = [];
    var rows = [];
    if (kind === 'sessions') {
      headers = ['started_at', 'is_returning', 'landing_page', 'page_count', 'duration_seconds', 'traffic_source', 'utm_source', 'utm_medium', 'utm_campaign', 'device_type', 'browser', 'os', 'region_hint'];
      rows = (state.sessionsPage.rows || []).map(function (s) {
        return headers.map(function (h) { return s[h]; });
      });
    } else if (kind === 'products') {
      headers = ['id', 'title', 'category', 'price', 'views', 'uniqueVisitors', 'personalisation', 'enquiries', 'orders', 'convRate'];
      rows = getMergedProductStats().map(function (p) {
        return [p.id, p.title, p.category, p.price, p.views, p.uniqueVisitors, p.personalisation, p.enquiries, p.orders, p.convRate.toFixed(1) + '%'];
      });
    } else if (kind === 'customers') {
      headers = ['name', 'mobile', 'ordersCount', 'totalSpent', 'points', 'firstDate', 'lastDate'];
      rows = getUnifiedCustomers().map(function (c) {
        return [c.name, maskMobile(c.mobile), c.ordersCount, c.totalSpent, c.points, c.firstDate, c.lastDate];
      });
    } else if (kind === 'orders') {
      headers = ['order_ref', 'ordered_at', 'customer_name', 'product_name', 'product_category', 'quantity', 'order_amount', 'traffic_source', 'status'];
      rows = (state.orders || []).map(function (o) {
        return headers.map(function (h) { return o[h]; });
      });
    }

    var csv = [headers.map(safeCsvCell).join(',')].concat(rows.map(function (r) {
      return r.map(safeCsvCell).join(',');
    })).join('\n');

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'honeybee-' + kind + '-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ─── NAVIGATION & UI EVENTS ───
  function switchTab(tabKey) {
    state.activeTab = tabKey;
    document.querySelectorAll('.hbl-nav-item').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabKey);
    });
    document.querySelectorAll('.hbl-section').forEach(function (sec) {
      sec.classList.toggle('active', sec.id === 'tab-' + tabKey);
    });
    var meta = TAB_META[tabKey] || TAB_META.overview;
    document.getElementById('activeSectionTitle').textContent = meta.title;
    document.getElementById('activeSectionSub').textContent = meta.sub;
    toggleMobileSidebar(false);
  }

  function toggleSidebar() {
    var sb = document.getElementById('adminSidebar');
    if (sb) sb.classList.toggle('collapsed');
  }

  function toggleMobileSidebar(open) {
    var sb = document.getElementById('adminSidebar');
    var bd = document.getElementById('sbBackdrop');
    if (!sb || !bd) return;
    sb.classList.toggle('mobile-open', Boolean(open));
    bd.classList.toggle('open', Boolean(open));
  }

  function showToast(message, type) {
    var container = document.getElementById('hblToastContainer');
    if (!container) return;
    var el = document.createElement('div');
    el.className = 'hbl-toast ' + (type || 'info');
    el.textContent = message;
    container.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 3600);
  }

  function toggleMobileReveal() {
    state.revealMobiles = !state.revealMobiles;
    var btn = document.getElementById('toggleRevealMobilesBtn');
    if (btn) btn.textContent = state.revealMobiles ? '🙈 Mask Mobiles' : '👁️ Show Full Mobiles';
    renderCustomersDirectory();
    renderBpTable();
    if (global.HBLOrderCRM && typeof global.HBLOrderCRM.renderOrdersTable === 'function') {
      global.HBLOrderCRM.renderOrdersTable();
    }
  }

  function applyCustomDates() {
    state.customStart = document.getElementById('customStartDate').value;
    state.customEnd = document.getElementById('customEndDate').value;
    if (state.customStart && state.customEnd) refreshAll();
  }

  function bindUiEvents() {
    document.querySelectorAll('.hbl-nav-item').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchTab(btn.getAttribute('data-tab'));
      });
    });

    var dr = document.getElementById('globalDateRange');
    if (dr) {
      dr.addEventListener('change', function () {
        state.datePreset = dr.value;
        var customBox = document.getElementById('customDateInputs');
        if (customBox) customBox.classList.toggle('show', dr.value === 'custom');
        if (dr.value !== 'custom') refreshAll();
      });
    }

    var cr = document.getElementById('compareRangeSelect');
    if (cr) cr.addEventListener('change', function () { state.comparePreset = cr.value; refreshAll(); });

    ['visitsSearch', 'visitsVisitorFilter', 'visitsDeviceFilter', 'visitsSourceFilter'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'visitsSearch' ? 'input' : 'change', function () {
        state.sessionsPage.page = 0;
        loadSessionsPage();
      });
    });

    ['productSearchFilter', 'productCategoryFilter', 'productSortFilter'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'productSearchFilter' ? 'input' : 'change', function () {
        state.productsPage = 0;
        renderProductsTable();
      });
    });

    var cs = document.getElementById('customersSearch');
    if (cs) cs.addEventListener('input', function () { state.customersPage = 0; renderCustomersDirectory(); });

    ['bpSearch', 'bpSort'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'bpSearch' ? 'input' : 'change', function () { state.bpPage = 0; renderBpTable(); });
    });

    ['bpTxTypeFilter', 'bpTxSearch'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'bpTxSearch' ? 'input' : 'change', function () {
        state.bpTxState.page = 0;
        loadBpTransactionsPage();
      });
    });

    ['reviewsSearch', 'reviewsStatusFilter', 'reviewsCatFilter'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'reviewsSearch' ? 'input' : 'change', function () { state.reviewsPage = 0; renderReviewsTable(); });
    });

    ['activitySearch', 'activityTypeFilter'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'activitySearch' ? 'input' : 'change', function () { state.eventsPage.page = 0; loadActivityPage(); });
    });

    var autoRef = document.getElementById('activityAutoRefresh');
    if (autoRef) {
      autoRef.addEventListener('change', function () {
        if (state.autoRefreshTimer) { clearInterval(state.autoRefreshTimer); state.autoRefreshTimer = null; }
        if (autoRef.checked) {
          state.autoRefreshTimer = setInterval(function () { loadActivityPage(); }, 30000);
        }
      });
    }

    ['utmLanding', 'utmSourceInput', 'utmMediumInput', 'utmCampaignInput'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'utmLanding' ? 'change' : 'input', updateUtmBuilder);
    });

    var prodSel = document.getElementById('txProductSelect');
    if (prodSel) {
      prodSel.addEventListener('change', function () {
        var opt = prodSel.options[prodSel.selectedIndex];
        var price = opt ? Number(opt.getAttribute('data-price') || 0) : 0;
        if (price > 0) {
          document.getElementById('txOrderAmount').value = String(price);
          recalcTxPoints();
        }
      });
    }
  }

  global.HBLAdmin = {
    handleLogin: handleLogin,
    handleLogout: handleLogout,
    refreshAll: refreshAll,
    switchTab: switchTab,
    toggleSidebar: toggleSidebar,
    toggleMobileSidebar: toggleMobileSidebar,
    toggleMobileReveal: toggleMobileReveal,
    applyCustomDates: applyCustomDates,
    openModal: openModal,
    closeModal: closeModal,
    openCustomerModal: openCustomerModal,
    saveCustomer: saveCustomer,
    openDeleteModal: openDeleteModal,
    confirmDelete: confirmDelete,
    openOrderTxModal: openOrderTxModal,
    onTxTypeChange: onTxTypeChange,
    recalcTxPoints: recalcTxPoints,
    saveOrderTransaction: saveOrderTransaction,
    openCustomerProfile: openCustomerProfile,
    updateReviewStatus: updateReviewStatus,
    loadActivityPage: loadActivityPage,
    checkSystemHealth: checkSystemHealth,
    copyUtmUrl: copyUtmUrl,
    exportCsv: exportCsv,
    getSupabaseClient: function () { return supabaseClient; },
    getState: function () { return state; },
    getDateBounds: getDateBounds,
    showToast: showToast,
    escapeHtml: escapeHtml,
    formatNum: formatNum,
    formatCurrency: formatCurrency,
    formatDateShort: formatDateShort,
    formatDateTime: formatDateTime,
    maskMobile: maskMobile,
    renderPagination: renderPagination,
    safeCsvCell: safeCsvCell,
    isMissingRelationErr: isMissingRelationErr
  };

  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', initAuth);
  } else {
    initAuth();
  }
})(window);
