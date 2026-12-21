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
      { label: 'Pending Orders', val: A.fmtNum(d.pending_orders), sub: 'Awaiting confirmation', cls: d.pending_orders > 0 ? 'is-warn' : '' },
      { label: 'Confirmed Orders', val: A.fmtNum(d.confirmed_orders), sub: A.fmtNum(d.delivered_orders) + ' delivered', cls: 'is-good' },
      { label: 'Revenue', val: A.fmtINR(d.revenue_inr), sub: 'Excl. cancelled', cls: 'is-good' },
      { label: 'Total Customers', val: A.fmtNum(d.total_customers), sub: A.fmtNum(d.total_bee_points) + ' Bee Points' },
      { label: 'New Enquiries', val: A.fmtNum(d.new_enquiries), sub: A.fmtNum(d.followups_due) + ' follow-ups due', cls: d.followups_due > 0 ? 'is-warn' : '' },
      { label: 'Website Sessions', val: A.fmtNum(d.sessions), sub: A.fmtNum(d.unique_visitors) + ' unique visitors' },
      { label: 'WhatsApp Clicks', val: A.fmtNum(d.whatsapp_clicks), sub: A.fmtNum(d.page_views) + ' page views' }
    ];

    document.getElementById('dashKpis').innerHTML = kpis.map(function (k) {
      return '<div class="hba-kpi ' + (k.cls || '') + '">' +
        '<div class="hba-kpi-label">' + A.esc(k.label) + '</div>' +
        '<div class="hba-kpi-val">' + A.esc(k.val) + '</div>' +
        '<div class="hba-kpi-sub">' + A.esc(k.sub) + '</div>' +
      '</div>';
    }).join('');

    // Recent orders
    var orders = Array.isArray(d.recent_orders) ? d.recent_orders : [];
    document.getElementById('dashRecentOrders').innerHTML = orders.length
      ? '<table class="hba-table"><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Total</th><th>Date</th></tr></thead><tbody>' +
        orders.map(function (o) {
          return '<tr>' +
            '<td><a class="hba-cell-main" href="' + A.url('/admin/orders') + '" style="text-decoration:none;">' + A.esc(o.order_ref) + '</a><div class="hba-cell-sub">' + A.esc(o.traffic_source || 'Direct') + '</div></td>' +
            '<td><div>' + A.esc(o.customer_name) + '</div><div class="hba-cell-sub">' + A.esc(o.customer_mobile) + '</div></td>' +
            '<td>' + A.statusBadge(o.status) + '</td>' +
            '<td><strong>' + A.fmtINR(o.total_inr) + '</strong></td>' +
            '<td class="hba-cell-sub">' + A.fmtDate(o.created_at) + '</td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No orders yet</strong>Orders placed on the storefront will appear here automatically.</div>';

    // Recent enquiries
    var enquiries = Array.isArray(d.recent_enquiries) ? d.recent_enquiries : [];
    document.getElementById('dashRecentEnquiries').innerHTML = enquiries.length
      ? '<table class="hba-table"><thead><tr><th>Enquiry</th><th>Source</th><th>Status</th><th>Follow-up</th></tr></thead><tbody>' +
        enquiries.map(function (e) {
          return '<tr>' +
            '<td><div class="hba-cell-main">' + A.esc(e.name) + '</div><div class="hba-cell-sub">' + A.esc(e.enquiry_ref) + (e.product_interest ? ' · ' + A.esc(e.product_interest) : '') + '</div></td>' +
            '<td>' + A.statusBadge(e.source) + '</td>' +
            '<td>' + A.statusBadge(e.status) + '</td>' +
            '<td class="hba-cell-sub">' + A.fmtDate(e.follow_up_date) + '</td>' +
          '</tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No enquiries logged yet</strong>WhatsApp &amp; website form leads will appear here without mixing into confirmed orders.</div>';

    // Traffic summary
    var sources = Array.isArray(d.top_sources) ? d.top_sources : [];
    var maxVisits = sources.reduce(function (m, s) { return Math.max(m, Number(s.visits || 0)); }, 1);
    document.getElementById('dashTraffic').innerHTML = sources.length
      ? sources.map(function (s) {
          var pct = Math.max(4, Math.round((Number(s.visits || 0) / maxVisits) * 100));
          return '<div class="hba-bar-row">' +
            '<span style="font-weight:500;">' + A.esc(s.source) + '</span>' +
            '<div class="hba-bar-track"><div class="hba-bar-fill blue" style="width:' + pct + '%;"></div></div>' +
            '<span style="text-align:right;font-weight:600;">' + A.fmtNum(s.visits) + '</span>' +
          '</div>';
        }).join('')
      : '<div class="hba-empty"><strong>No traffic recorded</strong>Sessions in this date range will appear automatically.</div>';

    // Inventory summary
    document.getElementById('dashInventory').innerHTML =
      '<div class="hba-list-row"><span>Active Themes</span><strong>' + A.fmtNum(d.active_themes) + ' / ' + A.fmtNum(d.total_themes) + '</strong></div>' +
      '<div class="hba-list-row"><span>Active Variants</span><strong>' + A.fmtNum(d.active_variants) + '</strong></div>' +
      '<div class="hba-list-row"><span>Low Stock Variants</span><span class="hba-badge ' + (d.low_stock_variants > 0 ? 'amber' : 'green') + '">' + A.fmtNum(d.low_stock_variants) + '</span></div>' +
      '<div class="hba-list-row"><span>Out of Stock Variants</span><span class="hba-badge ' + (d.out_of_stock_variants > 0 ? 'red' : 'green') + '">' + A.fmtNum(d.out_of_stock_variants) + '</span></div>' +
      '<div class="hba-list-row"><span>Sample Prices Pending</span><span class="hba-badge ' + (d.sample_price_variants > 0 ? 'amber' : 'green') + '">' + A.fmtNum(d.sample_price_variants) + '</span></div>' +
      '<div class="hba-list-row"><span>Pending Reviews</span><span class="hba-badge ' + (d.pending_reviews > 0 ? 'purple' : '') + '">' + A.fmtNum(d.pending_reviews) + '</span></div>';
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
