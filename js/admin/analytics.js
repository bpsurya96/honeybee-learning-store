/* HoneyBee Learning Admin — Analytics (/admin/analytics) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var state = { tab: 'overview', data: null, granularity: 'daily' };

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['overview', 'acquisition', 'content', 'audience'].indexOf(h) !== -1 ? h : 'overview';
    document.querySelectorAll('[data-an-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-an-tab') === state.tab);
    });
    document.getElementById('anViewOverview').style.display = state.tab === 'overview' ? 'block' : 'none';
    document.getElementById('anViewAcquisition').style.display = state.tab === 'acquisition' ? 'block' : 'none';
    document.getElementById('anViewContent').style.display = state.tab === 'content' ? 'block' : 'none';
    document.getElementById('anViewAudience').style.display = state.tab === 'audience' ? 'block' : 'none';
  }

  function bucketSeries(daily, mode) {
    if (!Array.isArray(daily) || !daily.length) return [];
    if (mode === 'daily') return daily;
    var map = {};
    daily.forEach(function (d) {
      var key = d.day;
      if (mode === 'monthly') {
        key = String(d.day).slice(0, 7);
      } else if (mode === 'weekly') {
        var dt = new Date(d.day + 'T00:00:00Z');
        var dayNum = dt.getUTCDay() || 7;
        dt.setUTCDate(dt.getUTCDate() + 1 - dayNum);
        key = 'Wk ' + dt.toISOString().slice(5, 10);
      }
      if (!map[key]) map[key] = { day: key, sessions: 0, visitors: 0, page_views: 0 };
      map[key].sessions += Number(d.sessions || 0);
      map[key].visitors += Number(d.visitors || 0);
      map[key].page_views += Number(d.page_views || 0);
    });
    return Object.keys(map).sort().map(function (k) { return map[k]; });
  }

  function renderChart(daily) {
    var el = document.getElementById('anChart');
    var rows = bucketSeries(daily, state.granularity);
    if (!rows.length) {
      el.innerHTML = '<div class="hba-empty"><strong>No session data in this range</strong>Traffic from the live storefront will appear here automatically.</div>';
      return;
    }

    var w = Math.max(520, rows.length * 46);
    var h = 210;
    var padL = 38, padR = 16, padT = 18, padB = 34;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;
    var maxVal = rows.reduce(function (m, r) { return Math.max(m, r.sessions, r.visitors); }, 1);
    var slotW = plotW / rows.length;
    var barW = Math.min(28, Math.max(8, slotW * 0.56));

    var gridLines = '';
    for (var g = 0; g <= 4; g++) {
      var gy = padT + (plotH * g) / 4;
      var gv = Math.round(maxVal * (1 - g / 4));
      gridLines += '<line x1="' + padL + '" y1="' + gy + '" x2="' + (w - padR) + '" y2="' + gy + '" stroke="#e7e1d4" stroke-dasharray="3 3" />' +
        '<text x="' + (padL - 8) + '" y="' + (gy + 4) + '" text-anchor="end" font-size="10" fill="#7a7e7b">' + gv + '</text>';
    }

    var bars = rows.map(function (r, idx) {
      var cx = padL + slotW * idx + slotW / 2;
      var bh = Math.max(2, (r.sessions / maxVal) * plotH);
      var by = padT + plotH - bh;
      var lbl = String(r.day).length === 10 ? String(r.day).slice(5) : String(r.day);
      var showLbl = rows.length <= 16 || idx % Math.ceil(rows.length / 12) === 0;
      return '<rect x="' + (cx - barW / 2) + '" y="' + by + '" width="' + barW + '" height="' + bh + '" rx="4" fill="#f4a227">' +
          '<title>' + A.esc(r.day) + ': ' + r.sessions + ' sessions, ' + r.visitors + ' visitors, ' + r.page_views + ' page views</title>' +
        '</rect>' +
        (showLbl ? '<text x="' + cx + '" y="' + (h - 10) + '" text-anchor="middle" font-size="10" fill="#7a7e7b">' + A.esc(lbl) + '</text>' : '');
    }).join('');

    el.innerHTML = '<svg class="hba-chart-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet">' + gridLines + bars + '</svg>';
  }

  function renderBars(el, items, colorCls) {
    if (!Array.isArray(items) || !items.length) {
      el.innerHTML = '<div class="hba-empty"><strong>No data recorded</strong></div>';
      return;
    }
    var max = items.reduce(function (m, i) { return Math.max(m, Number(i.count || 0)); }, 1);
    el.innerHTML = items.map(function (it) {
      var pct = Math.max(4, Math.round((Number(it.count || 0) / max) * 100));
      return '<div class="hba-bar-row"><span>' + A.esc(it.name) + '</span><div class="hba-bar-track"><div class="hba-bar-fill ' + (colorCls || '') + '" style="width:' + pct + '%;"></div></div><span style="text-align:right;font-weight:600;">' + A.fmtNum(it.count) + '</span></div>';
    }).join('');
  }

  async function loadAnalytics() {
    var days = Number(document.getElementById('anDays').value) || 30;
    var source = document.getElementById('anSource').value || 'all';
    var errEl = document.getElementById('anError');
    errEl.style.display = 'none';

    var res = await A.client().rpc('get_v2_analytics_dashboard', { p_days: days, p_source: source === 'all' ? null : source });
    if (res.error) {
      errEl.textContent = 'Could not load analytics: ' + res.error.message;
      errEl.style.display = 'block';
      return;
    }
    var d = res.data || {};
    state.data = d;
    var s = d.summary || {};

    var convRate = s.sessions > 0 ? ((Number(s.confirmed_orders || 0) / Number(s.sessions)) * 100).toFixed(2) + '%' : '0%';
    document.getElementById('anKpis').innerHTML = [
      { label: 'Total Visitors (All Time)', val: A.fmtNum(s.total_visitors) },
      { label: 'Unique Visitors (' + days + 'd)', val: A.fmtNum(s.unique_visitors) },
      { label: 'Sessions', val: A.fmtNum(s.sessions), sub: A.fmtNum(s.returning_sessions) + ' returning' },
      { label: 'Page Views', val: A.fmtNum(s.page_views) },
      { label: 'Product / Theme Views', val: A.fmtNum(s.product_views) },
      { label: 'WhatsApp Clicks', val: A.fmtNum(s.whatsapp_clicks) },
      { label: 'Enquiries', val: A.fmtNum(s.enquiries) },
      { label: 'Confirmed Orders', val: A.fmtNum(s.confirmed_orders), sub: convRate + ' conv rate', cls: 'is-good' },
      { label: 'Revenue', val: A.fmtINR(s.revenue_inr), cls: 'is-good' }
    ].map(function (k) {
      return '<div class="hba-kpi ' + (k.cls || '') + '"><div class="hba-kpi-label">' + A.esc(k.label) + '</div><div class="hba-kpi-val">' + A.esc(k.val) + '</div>' + (k.sub ? '<div class="hba-kpi-sub">' + A.esc(k.sub) + '</div>' : '') + '</div>';
    }).join('');

    renderChart(d.daily || []);

    // Funnel
    var funnel = Array.isArray(d.funnel) ? d.funnel : [];
    var fMax = Math.max(1, funnel.reduce(function (m, f) { return Math.max(m, Number(f.count || 0)); }, 0));
    var prev = null;
    document.getElementById('anFunnel').innerHTML = '<div class="hba-funnel">' + funnel.map(function (f) {
      var pct = fMax > 0 ? Math.max(2, Math.round((Number(f.count || 0) / fMax) * 100)) : 0;
      var stepRate = (prev && prev > 0) ? (' · ' + ((Number(f.count || 0) / prev) * 100).toFixed(1) + '%') : '';
      prev = Number(f.count || 0);
      return '<div class="hba-funnel-step"><span style="font-weight:600;">' + A.esc(f.stage) + '</span>' +
        '<div class="hba-funnel-bar"><div class="hba-funnel-fill" style="width:' + (Number(f.count || 0) > 0 ? pct : 0) + '%;"></div></div>' +
        '<span style="text-align:right;font-weight:600;">' + A.fmtNum(f.count) + '<span class="hba-cell-sub">' + stepRate + '</span></span></div>';
    }).join('') + '</div><div class="hba-list-row" style="margin-top:12px;border-top:1px solid var(--border);padding-top:12px;"><strong>Attributed Revenue</strong><strong style="color:var(--accent-green);">' + A.fmtINR(s.revenue_inr) + '</strong></div>';

    // Acquisition Sources
    var srcs = Array.isArray(d.sources) ? d.sources : [];
    document.getElementById('anSourcesTable').innerHTML = srcs.length
      ? '<table class="hba-table"><thead><tr><th>Source</th><th>Sessions</th><th>Visitors</th><th>Returning</th><th>Avg Time</th></tr></thead><tbody>' +
        srcs.map(function (r) {
          return '<tr><td class="hba-cell-main">' + A.esc(r.source) + '</td><td>' + A.fmtNum(r.sessions) + '</td><td>' + A.fmtNum(r.visitors) + '</td><td>' + A.fmtNum(r.returning_sessions) + '</td><td class="hba-cell-sub">' + A.fmtDuration(r.avg_duration_sec) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No sources recorded</strong></div>';

    // AI Discovery
    var ai = Array.isArray(d.ai_sources) ? d.ai_sources : [];
    document.getElementById('anAiTable').innerHTML = ai.length
      ? '<table class="hba-table"><thead><tr><th>AI Source</th><th>Sessions</th><th>Visitors</th><th>Referrers</th></tr></thead><tbody>' +
        ai.map(function (r) {
          return '<tr><td class="hba-cell-main">' + A.esc(r.source) + '</td><td>' + A.fmtNum(r.sessions) + '</td><td>' + A.fmtNum(r.visitors) + '</td><td class="hba-cell-sub">' + A.esc(r.referrers || 'UTM') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No AI referral sessions yet</strong>Sessions with verified ChatGPT, Gemini, Perplexity, Copilot, or Claude referrers/UTMs will appear here.</div>';

    // Top products & landing pages
    var prods = Array.isArray(d.top_products) ? d.top_products : [];
    document.getElementById('anProductsTable').innerHTML = prods.length
      ? '<table class="hba-table"><thead><tr><th>Product / Theme</th><th>Category</th><th>Views</th><th>WA Clicks</th></tr></thead><tbody>' +
        prods.map(function (p) {
          return '<tr><td class="hba-cell-main">' + A.esc(p.product) + '</td><td class="hba-cell-sub">' + A.esc(p.category) + '</td><td>' + A.fmtNum(p.views) + '</td><td>' + A.fmtNum(p.wa_clicks) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No product view events yet</strong></div>';

    var lps = Array.isArray(d.landing_pages) ? d.landing_pages : [];
    document.getElementById('anLandingTable').innerHTML = lps.length
      ? '<table class="hba-table"><thead><tr><th>Landing Page</th><th>Sessions</th><th>Visitors</th><th>Avg Time</th></tr></thead><tbody>' +
        lps.map(function (l) {
          return '<tr><td class="hba-cell-main">' + A.esc(l.page_path) + '</td><td>' + A.fmtNum(l.sessions) + '</td><td>' + A.fmtNum(l.visitors) + '</td><td class="hba-cell-sub">' + A.fmtDuration(l.avg_duration_sec) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No landing page data yet</strong></div>';

    renderBars(document.getElementById('anDevices'), d.devices || [], 'green');
    renderBars(document.getElementById('anBrowsers'), d.browsers || [], 'blue');
  }

  A.onReady(function () {
    document.querySelectorAll('[data-an-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-an-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    document.getElementById('anDays').addEventListener('change', loadAnalytics);
    document.getElementById('anSource').addEventListener('change', loadAnalytics);
    document.getElementById('anGranularity').addEventListener('change', function (e) {
      state.granularity = e.target.value;
      if (state.data) renderChart(state.data.daily || []);
    });
    document.getElementById('anExportBtn').addEventListener('click', function () {
      var srcs = (state.data && state.data.sources) || [];
      A.csvExport('honeybee-analytics-sources.csv',
        ['Source', 'Sessions', 'Visitors', 'Returning Sessions', 'Avg Duration Sec'],
        srcs.map(function (r) { return [r.source, r.sessions, r.visitors, r.returning_sessions, r.avg_duration_sec]; })
      );
    });

    loadAnalytics();
  });
})(window);
