/* HoneyBee Learning Admin — Dashboard (/admin) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  async function loadDashboard() {
    var days = Number((document.getElementById('dashDays') || {}).value) || 30;
    var errEl = document.getElementById('dashError');
    errEl.style.display = 'none';

    var res = await A.client().rpc('get_v2_dashboard_summary', { p_days: days });
    if (res.error) {
      errEl.textContent = 'Could not load dashboard summary: ' + res.error.message;
      errEl.style.display = 'block';
      document.getElementById('dashKpis').innerHTML = '';
      return;
    }

    var d = res.data || {};
    var kpis = [
      { label: 'Total Orders', val: A.fmtNum(d.total_orders), sub: days + ' day window' },
      { label: 'Pending Orders', val: A.fmtNum(d.pending_orders), sub: 'Awaiting review', cls: d.pending_orders > 0 ? 'is-warn' : '' },
      { label: 'Confirmed Orders', val: A.fmtNum(d.confirmed_orders), sub: 'Confirmed / Active', cls: 'is-good' },
      { label: 'Completed Orders', val: A.fmtNum(d.completed_orders), sub: 'Fulfilled', cls: 'is-good' },
      { label: 'Revenue (Paid)', val: A.fmtINR(d.revenue_paid), sub: 'Pipeline: ' + A.fmtINR(d.revenue_pipeline), cls: 'is-good' },
      { label: 'Failed Notifications', val: A.fmtNum(d.failed_notifications), sub: 'Email / Telegram retries', cls: d.failed_notifications > 0 ? 'is-warn' : '' },
      { label: 'Sessions', val: A.fmtNum(d.sessions), sub: A.fmtNum(d.unique_visitors) + ' unique visitors' },
      { label: 'Form Submissions', val: A.fmtNum(d.form_submissions), sub: A.fmtNum(d.page_views) + ' page views' }
    ];

    document.getElementById('dashKpis').innerHTML = kpis.map(function (k) {
      return '<div class="hba-kpi ' + (k.cls || '') + '">' +
        '<div class="hba-kpi-label">' + A.esc(k.label) + '</div>' +
        '<div class="hba-kpi-val">' + A.esc(k.val) + '</div>' +
        '<div class="hba-kpi-sub">' + A.esc(k.sub) + '</div>' +
      '</div>';
    }).join('');

    var orders = Array.isArray(d.recent_orders) ? d.recent_orders : [];
    document.getElementById('dashRecentOrders').innerHTML = orders.length
      ? '<table class="hba-table"><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Payment</th><th>Amount</th></tr></thead><tbody>' +
        orders.map(function (o) {
          return '<tr>' +
            '<td><a class="hba-cell-main" href="' + A.url('/admin/orders?order=' + encodeURIComponent(o.order_number)) + '" style="text-decoration:none;">' + A.esc(o.order_number) + '</a><div class="hba-cell-sub">' + A.fmtDate(o.created_at) + '</div></td>' +
            '<td><div>' + A.esc(o.customer_name) + '</div><div class="hba-cell-sub">' + A.esc(o.customer_phone) + '</div></td>' +
            '<td>' + A.statusBadge(o.order_status) + '</td>' +
            '<td>' + A.statusBadge(o.payment_status) + '</td>' +
            '<td><strong>' + A.fmtINR(o.total_amount) + '</strong></td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No orders yet</strong>Orders submitted through product pages will appear here immediately.</div>';

    var themes = Array.isArray(d.popular_themes) ? d.popular_themes : [];
    document.getElementById('dashPopularThemes').innerHTML = themes.length
      ? themes.map(function (t) {
          return '<div class="hba-list-row"><div><strong>' + A.esc(t.name) + '</strong><div class="hba-cell-sub">' + A.fmtNum(t.orders) + ' order(s) · ' + A.fmtNum(t.units) + ' unit(s)</div></div><strong>' + A.fmtINR(t.revenue) + '</strong></div>';
        }).join('')
      : '<div class="hba-empty"><strong>No theme orders yet</strong>Popular themes will rank here as orders arrive.</div>';

    var sources = Array.isArray(d.top_sources) ? d.top_sources : [];
    var maxVisits = sources.reduce(function (m, s) { return Math.max(m, Number(s.visits || 0)); }, 1);
    document.getElementById('dashTraffic').innerHTML = sources.length
      ? sources.map(function (s) {
          var pct = Math.max(4, Math.round((Number(s.visits || 0) / maxVisits) * 100));
          return '<div class="hba-bar-row"><span style="font-weight:500;">' + A.esc(s.source) + '</span><div class="hba-bar-track"><div class="hba-bar-fill blue" style="width:' + pct + '%;"></div></div><span style="text-align:right;font-weight:600;">' + A.fmtNum(s.visits) + '</span></div>';
        }).join('')
      : '<div class="hba-empty"><strong>No traffic recorded</strong></div>';

    document.getElementById('dashInventory').innerHTML =
      '<div class="hba-list-row"><span>Active Themes</span><strong>' + A.fmtNum(d.active_themes) + ' / ' + A.fmtNum(d.total_themes) + '</strong></div>' +
      '<div class="hba-list-row"><span>Active Variants</span><strong>' + A.fmtNum(d.active_variants) + '</strong></div>' +
      '<div class="hba-list-row"><span>Low Stock Variants</span><span class="hba-badge ' + (d.low_stock_variants > 0 ? 'amber' : 'green') + '">' + A.fmtNum(d.low_stock_variants) + '</span></div>' +
      '<div class="hba-list-row"><span>Out of Stock Variants</span><span class="hba-badge ' + (d.out_of_stock_variants > 0 ? 'red' : 'green') + '">' + A.fmtNum(d.out_of_stock_variants) + '</span></div>' +
      '<div class="hba-list-row"><span>Pending Reviews</span><span class="hba-badge ' + (d.pending_reviews > 0 ? 'amber' : '') + '">' + A.fmtNum(d.pending_reviews) + '</span></div>' +
      '<div class="hba-list-row"><span>Bee Points Customers</span><strong>' + A.fmtNum(d.total_customers) + '</strong></div>';
  }

  A.onReady(function () {
    document.getElementById('dashDays').addEventListener('change', loadDashboard);
    document.getElementById('dashRefresh').addEventListener('click', function () {
      loadDashboard();
      A.refreshNotifications();
    });
    loadDashboard();
  });
})(window);
