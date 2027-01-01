/* HoneyBee Learning Admin — Analytics & Business Intelligence (/admin/analytics) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var state = { tab: 'overview', data: null, from: '', to: '' };

  function isoDate(d) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (_) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  }

  function applyPreset(preset) {
    var now = new Date();
    var from = new Date(now);
    var to = new Date(now);
    if (preset === 'today') {
      // same day
    } else if (preset === 'yesterday') {
      from.setDate(now.getDate() - 1);
      to.setDate(now.getDate() - 1);
    } else if (preset === 'last_7') {
      from.setDate(now.getDate() - 6);
    } else if (preset === 'last_30') {
      from.setDate(now.getDate() - 29);
    } else if (preset === 'this_month') {
      from = new Date(now.getFullYear(), now.getMonth(), 1);
      to = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    } else if (preset === 'prev_month') {
      from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      to = new Date(now.getFullYear(), now.getMonth(), 0);
    } else {
      return;
    }
    state.from = isoDate(from);
    state.to = isoDate(to);
    document.getElementById('anFrom').value = state.from;
    document.getElementById('anTo').value = state.to;
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    var allowed = ['overview', 'acquisition', 'products', 'customers', 'audience'];
    state.tab = allowed.indexOf(h) !== -1 ? h : 'overview';
    document.querySelectorAll('[data-an-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-an-tab') === state.tab);
    });
    document.getElementById('anViewOverview').style.display = state.tab === 'overview' ? 'block' : 'none';
    document.getElementById('anViewAcquisition').style.display = state.tab === 'acquisition' ? 'block' : 'none';
    document.getElementById('anViewProducts').style.display = state.tab === 'products' ? 'block' : 'none';
    document.getElementById('anViewCustomers').style.display = state.tab === 'customers' ? 'block' : 'none';
    document.getElementById('anViewAudience').style.display = state.tab === 'audience' ? 'block' : 'none';
  }

  function renderChart(daily) {
    var el = document.getElementById('anChart');
    if (!Array.isArray(daily) || !daily.length) {
      el.innerHTML = '<div class="hba-empty"><strong>No session data in this date range</strong></div>';
      return;
    }
    var w = Math.max(520, daily.length * 44), h = 200, padL = 38, padR = 16, padT = 16, padB = 34;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var maxVal = daily.reduce(function (m, r) { return Math.max(m, r.sessions || 0); }, 1);
    var slotW = plotW / daily.length, barW = Math.min(28, Math.max(8, slotW * 0.56));
    var bars = daily.map(function (r, idx) {
      var cx = padL + slotW * idx + slotW / 2;
      var bh = Math.max(2, ((r.sessions || 0) / maxVal) * plotH);
      var by = padT + plotH - bh;
      var showLbl = daily.length <= 16 || idx % Math.ceil(daily.length / 12) === 0;
      return '<rect x="' + (cx - barW / 2) + '" y="' + by + '" width="' + barW + '" height="' + bh + '" rx="4" fill="#f4a227"><title>' + A.esc(r.day) + ': ' + r.sessions + ' sessions</title></rect>' +
        (showLbl ? '<text x="' + cx + '" y="' + (h - 10) + '" text-anchor="middle" font-size="10" fill="#7a7e7b">' + A.esc(String(r.day).slice(5)) + '</text>' : '');
    }).join('');
    el.innerHTML = '<svg class="hba-chart-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid meet">' + bars + '</svg>';
  }

  function renderBars(el, items, labelKey, valKey, fmtFn, colorCls) {
    if (!Array.isArray(items) || !items.length) { el.innerHTML = '<p class="hba-muted-sm">No data in this period.</p>'; return; }
    var max = items.reduce(function (m, i) { return Math.max(m, Number(i[valKey] || 0)); }, 1);
    el.innerHTML = items.map(function (it) {
      var pct = Math.max(4, Math.round((Number(it[valKey] || 0) / max) * 100));
      return '<div class="hba-bar-row"><span>' + A.esc(String(it[labelKey] || '—').replace(/_/g, ' ')) + '</span><div class="hba-bar-track"><div class="hba-bar-fill ' + (colorCls || '') + '" style="width:' + pct + '%;"></div></div><span style="text-align:right;font-weight:600;">' + fmtFn(it[valKey]) + '</span></div>';
    }).join('');
  }

  async function loadAnalytics() {
    var errEl = document.getElementById('anError');
    errEl.style.display = 'none';
    var fromIso = state.from ? (state.from + 'T00:00:00.000+05:30') : null;
    var toIso = state.to ? (state.to + 'T23:59:59.999+05:30') : null;
    var source = document.getElementById('anSource').value || 'all';

    var res = await A.client().rpc('get_v2_bi_analytics', {
      p_from: fromIso,
      p_to: toIso,
      p_source: source === 'all' ? null : source
    });
    if (res.error) {
      errEl.innerHTML = 'Apply migration <code>20261225000009_phase5_analytics_bi.sql</code> to enable full BI analytics. (' + A.esc(res.error.message) + ')';
      errEl.style.display = 'block';
      return;
    }
    var d = res.data || {};
    state.data = d;
    var s = d.summary || {};

    document.getElementById('anKpis').innerHTML = [
      { label: 'Total Revenue', val: A.fmtINR(s.revenue), sub: 'Paid: ' + A.fmtINR(s.revenue_paid), cls: 'is-good' },
      { label: 'Total Orders', val: A.fmtNum(s.total_orders), sub: s.completed_orders + ' completed · ' + s.pending_orders + ' pending' },
      { label: 'Average Order Value', val: A.fmtINR(s.aov) },
      { label: 'Cancelled / Refunded', val: A.fmtNum(s.cancelled_orders), cls: s.cancelled_orders > 0 ? 'is-warn' : '' },
      { label: 'Repeat Customer %', val: (s.repeat_pct || 0) + '%', sub: s.repeat_buyers + ' / ' + s.unique_buyers + ' buyers' },
      { label: 'Conversion Rate', val: (s.conversion_rate || 0) + '%', sub: A.fmtNum(s.visitors) + ' visitors' }
    ].map(function (k) {
      return '<div class="hba-kpi ' + (k.cls || '') + '"><div class="hba-kpi-label">' + A.esc(k.label) + '</div><div class="hba-kpi-val">' + A.esc(k.val) + '</div>' + (k.sub ? '<div class="hba-kpi-sub">' + A.esc(k.sub) + '</div>' : '') + '</div>';
    }).join('');

    var funnel = Array.isArray(d.funnel) ? d.funnel : [];
    var fMax = Math.max(1, funnel.reduce(function (m, f) { return Math.max(m, Number(f.count || 0)); }, 0));
    var prev = null;
    document.getElementById('anFunnel').innerHTML = '<div class="hba-funnel">' + funnel.map(function (f) {
      var cnt = Number(f.count || 0);
      var pct = cnt > 0 ? Math.max(3, Math.round((cnt / fMax) * 100)) : 0;
      var rate = (prev !== null && prev > 0) ? (' · ' + ((cnt / prev) * 100).toFixed(1) + '%') : '';
      prev = cnt;
      return '<div class="hba-funnel-step"><span style="font-weight:600;">' + A.esc(f.stage) + '</span><div class="hba-funnel-bar"><div class="hba-funnel-fill" style="width:' + pct + '%;"></div></div><span style="text-align:right;font-weight:600;">' + A.fmtNum(cnt) + '<span class="hba-cell-sub">' + rate + '</span></span></div>';
    }).join('') + '</div>';

    renderChart(d.daily || []);

    var srcs = d.sources || [];
    document.getElementById('anSourcesTable').innerHTML = srcs.length
      ? '<table class="hba-table"><thead><tr><th>Source</th><th>Visitors</th><th>Product Views</th><th>Orders</th><th>Revenue</th><th>Conv. Rate</th></tr></thead><tbody>' +
        srcs.map(function (r) { return '<tr><td class="hba-cell-main">' + A.esc(r.source) + '</td><td>' + A.fmtNum(r.visitors) + '</td><td>' + A.fmtNum(r.views) + '</td><td>' + A.fmtNum(r.orders) + '</td><td><strong>' + A.fmtINR(r.revenue) + '</strong></td><td>' + r.conv_rate + '%</td></tr>'; }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No traffic sources in this range</strong></div>';

    var ai = d.ai_sources || [];
    document.getElementById('anAiTable').innerHTML = ai.length
      ? '<table class="hba-table"><thead><tr><th>AI Platform</th><th>Visitors</th><th>Sessions</th><th>Verified Referrers</th></tr></thead><tbody>' +
        ai.map(function (r) { return '<tr><td class="hba-cell-main">' + A.esc(r.source) + '</td><td>' + A.fmtNum(r.visitors) + '</td><td>' + A.fmtNum(r.sessions) + '</td><td class="hba-cell-sub">' + A.esc(r.referrers || 'UTM') + '</td></tr>'; }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No verified AI referral visits yet</strong></div>';

    var ps = d.products_sales || [];
    document.getElementById('anProdSalesTable').innerHTML = ps.length
      ? '<table class="hba-table"><thead><tr><th>Product</th><th>Units</th><th>Orders</th><th>Revenue</th></tr></thead><tbody>' +
        ps.map(function (p) { return '<tr><td class="hba-cell-main">' + A.esc(p.product) + '<div class="hba-cell-sub">' + A.esc(p.category) + '</div></td><td>' + A.fmtNum(p.units) + '</td><td>' + A.fmtNum(p.orders) + '</td><td><strong>' + A.fmtINR(p.revenue) + '</strong></td></tr>'; }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No product sales in this range</strong></div>';

    var pv = d.products_viewed || [];
    document.getElementById('anProdViewedTable').innerHTML = pv.length
      ? '<table class="hba-table"><thead><tr><th>Product / Theme</th><th>Category</th><th>Views</th></tr></thead><tbody>' +
        pv.map(function (p) { return '<tr><td class="hba-cell-main">' + A.esc(p.product) + '</td><td class="hba-cell-sub">' + A.esc(p.category) + '</td><td>' + A.fmtNum(p.views) + '</td></tr>'; }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No product views recorded yet</strong></div>';

    renderBars(document.getElementById('anCategoriesBody'), d.categories || [], 'category', 'revenue', A.fmtINR, '');
    document.getElementById('anAgeEditionBody').innerHTML =
      '<h4 style="margin:0 0 8px;font-size:0.84rem;">Age Groups (Units)</h4><div id="anAgeBars" style="margin-bottom:16px;"></div>' +
      '<h4 style="margin:0 0 8px;font-size:0.84rem;">Standard vs Customized (Revenue)</h4><div id="anEdBars"></div>';
    renderBars(document.getElementById('anAgeBars'), d.age_groups || [], 'age_group', 'units', A.fmtNum, 'blue');
    renderBars(document.getElementById('anEdBars'), d.editions || [], 'edition', 'revenue', A.fmtINR, 'green');

    document.getElementById('anCustKpis').innerHTML = [
      { label: 'Unique Buyers', val: A.fmtNum(s.unique_buyers) },
      { label: 'New Customers', val: A.fmtNum(s.new_buyers), cls: 'is-good' },
      { label: 'Repeat Customers', val: A.fmtNum(s.repeat_buyers), cls: 'is-good' },
      { label: 'Repeat Rate', val: (s.repeat_pct || 0) + '%' },
      { label: 'Avg Order Frequency', val: String(s.avg_order_frequency || 0) + '×' },
      { label: 'Average Order Value', val: A.fmtINR(s.aov) }
    ].map(function (k) {
      return '<div class="hba-kpi ' + (k.cls || '') + '"><div class="hba-kpi-label">' + A.esc(k.label) + '</div><div class="hba-kpi-val">' + A.esc(k.val) + '</div></div>';
    }).join('');

    renderBars(document.getElementById('anDevices'), d.devices || [], 'name', 'count', A.fmtNum, 'green');
    renderBars(document.getElementById('anBrowsers'), d.browsers || [], 'name', 'count', A.fmtNum, 'blue');
  }

  A.onReady(function () {
    document.querySelectorAll('[data-an-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-an-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    document.getElementById('anPreset').addEventListener('change', function (e) {
      if (e.target.value !== 'custom') { applyPreset(e.target.value); loadAnalytics(); }
    });
    document.getElementById('anFrom').addEventListener('change', function (e) { state.from = e.target.value; document.getElementById('anPreset').value = 'custom'; loadAnalytics(); });
    document.getElementById('anTo').addEventListener('change', function (e) { state.to = e.target.value; document.getElementById('anPreset').value = 'custom'; loadAnalytics(); });
    document.getElementById('anSource').addEventListener('change', loadAnalytics);
    document.getElementById('anExportBtn').addEventListener('click', function () {
      A.csvExport('honeybee-traffic-attribution.csv', ['Source', 'Visitors', 'Views', 'Orders', 'Revenue INR', 'Conversion %'],
        ((state.data && state.data.sources) || []).map(function (r) { return [r.source, r.visitors, r.views, r.orders, r.revenue, r.conv_rate]; }));
    });

    applyPreset('last_30');
    loadAnalytics();
  });
})(window);
