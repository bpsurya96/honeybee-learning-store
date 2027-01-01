/* HoneyBee Learning Admin — Finance, Costs & Profit (/admin/finance)
   STRICTLY ADMIN-ONLY: Tracks per-order direct costs (COGS) and business
   operating expenses (paper, ink, lamination, ads, etc.) separately from
   all customer-facing order views and emails. */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var RECEIPT_BUCKET = 'expense-receipts';
  var OPEX_CATEGORIES = [
    ['paper', 'Paper / Sheets Stock'],
    ['ink_toner', 'Printer Ink & Toner'],
    ['lamination_rolls', 'Lamination Rolls & Pouches'],
    ['binding_supplies', 'Spiral / Binding Supplies'],
    ['packaging_supplies', 'Packaging & Envelopes'],
    ['stationery_stock', 'Stationery / Freebies Stock'],
    ['equipment_maintenance', 'Printer & Equipment Maintenance'],
    ['marketing_ads', 'Marketing & Ads'],
    ['software_hosting', 'Software, Domain & Hosting'],
    ['salaries', 'Salaries & Wages'],
    ['rent', 'Rent'],
    ['electricity', 'Electricity & Utilities'],
    ['delivery_misc', 'Local Transport / Misc Delivery'],
    ['other', 'Other Expense']
  ];
  var OPEX_MAP = {};
  OPEX_CATEGORIES.forEach(function (pair) { OPEX_MAP[pair[0]] = pair[1]; });

  var PAY_METHODS = [
    ['upi', 'UPI'],
    ['cash', 'Cash'],
    ['card', 'Card'],
    ['bank_transfer', 'Bank Transfer'],
    ['other', 'Other']
  ];

  var state = {
    orders: [],
    orderExpenses: {},
    opex: [],
    tab: 'overview',
    preset: 'this_month',
    dateFrom: '',
    dateTo: '',
    orderCostFilter: 'all',
    expCatFilter: 'all',
    search: ''
  };

  function isoDate(d) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    } catch (_) {
      return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }
  }

  function applyPreset(preset) {
    state.preset = preset;
    var now = new Date();
    var from = '';
    var to = '';
    if (preset === 'this_month') {
      from = isoDate(new Date(now.getFullYear(), now.getMonth(), 1));
      to = isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    } else if (preset === 'last_month') {
      from = isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1));
      to = isoDate(new Date(now.getFullYear(), now.getMonth(), 0));
    } else if (preset === 'last_30') {
      var d30 = new Date(now.getTime() - 29 * 86400000);
      from = isoDate(d30);
      to = isoDate(now);
    } else if (preset === 'this_year') {
      from = now.getFullYear() + '-01-01';
      to = now.getFullYear() + '-12-31';
    }
    state.dateFrom = from;
    state.dateTo = to;
    document.getElementById('finDateFrom').value = from;
    document.getElementById('finDateTo').value = to;
    document.querySelectorAll('[data-fin-preset]').forEach(function (b) {
      b.classList.toggle('hba-btn-honey', b.getAttribute('data-fin-preset') === preset);
    });
    renderAll();
  }

  function toIstDateKey(dateStr) {
    var s = String(dateStr || '');
    if (!s) return '';
    // Keep pure YYYY-MM-DD dates (e.g. expense_date) as-is
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    try {
      var dt = new Date(s);
      if (isNaN(dt.getTime())) return s.slice(0, 10);
      var parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(dt);
      return parts;
    } catch (_) {
      return s.slice(0, 10);
    }
  }

  function inRange(dateStr) {
    var d = toIstDateKey(dateStr);
    if (!d) return false;
    if (state.dateFrom && d < state.dateFrom) return false;
    if (state.dateTo && d > state.dateTo) return false;
    return true;
  }

  function validOrdersInRange() {
    return state.orders.filter(function (o) {
      return o.order_status !== 'cancelled' && o.order_status !== 'refunded' && o.payment_status !== 'refunded' && inRange(o.created_at);
    });
  }

  function opexInRange() {
    return state.opex.filter(function (e) { return inRange(e.expense_date); });
  }

  function fmtPct(num, den) {
    if (!den || den <= 0) return '0%';
    return ((num / den) * 100).toFixed(1) + '%';
  }

  function barListHtml(rows, color) {
    if (!rows.length) return '<p class="hba-muted-sm">No expenses recorded in this period.</p>';
    var max = Math.max.apply(null, rows.map(function (r) { return r.value; })) || 1;
    return '<div style="display:flex;flex-direction:column;gap:10px;">' +
      rows.map(function (r) {
        var w = Math.max(2, Math.round((r.value / max) * 100));
        return '<div>' +
          '<div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:4px;">' +
            '<span><strong>' + A.esc(r.label) + '</strong>' + (r.sub ? ' <span class="hba-cell-sub">(' + A.esc(r.sub) + ')</span>' : '') + '</span>' +
            '<strong>' + A.fmtINR(r.value) + '</strong>' +
          '</div>' +
          '<div style="height:8px;background:#f1ede4;border-radius:99px;overflow:hidden;">' +
            '<div style="height:100%;width:' + w + '%;background:' + (color || '#f4a227') + ';border-radius:99px;"></div>' +
          '</div>' +
        '</div>';
      }).join('') +
    '</div>';
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['overview', 'orders', 'products', 'expenses'].indexOf(h) !== -1 ? h : 'overview';
    document.querySelectorAll('[data-fin-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-fin-tab') === state.tab);
    });
    document.getElementById('finPaneOverview').style.display = state.tab === 'overview' ? '' : 'none';
    document.getElementById('finPaneOrders').style.display = state.tab === 'orders' ? '' : 'none';
    document.getElementById('finPaneProducts').style.display = state.tab === 'products' ? '' : 'none';
    document.getElementById('finPaneExpenses').style.display = state.tab === 'expenses' ? '' : 'none';
  }

  async function loadData() {
    var [ordRes, expRes, opexRes] = await Promise.all([
      A.client().from('orders').select('id, order_number, customer_name, subtotal_amount, combo_discount, coupon_discount, manual_discount, points_discount, packing_amount, shipping_amount, total_amount, order_status, payment_status, created_at, order_items(product_name_snapshot, item_kind, quantity, total_price)').order('created_at', { ascending: false }).limit(1000),
      A.client().from('order_expenses').select('*'),
      A.client().from('operating_expenses').select('*').order('expense_date', { ascending: false }).order('created_at', { ascending: false }).limit(1000)
    ]);

    if (ordRes.error) { A.toast('Orders load failed: ' + ordRes.error.message, 'err'); return; }
    state.orders = ordRes.data || [];

    state.orderExpenses = {};
    if (!expRes.error && Array.isArray(expRes.data)) {
      expRes.data.forEach(function (r) { state.orderExpenses[r.order_id] = r; });
    } else if (expRes.error) {
      A.toast('Run migration 20261225000003 for order_expenses.', 'err');
    }

    if (!opexRes.error && Array.isArray(opexRes.data)) {
      state.opex = opexRes.data;
    } else if (opexRes.error) {
      A.toast('Run migration 20261225000003 for operating_expenses.', 'err');
    }

    renderAll();
    A.warnIfTruncated('finPaneOverview', state.orders.length, 1000, 'finance orders');
    A.warnIfTruncated('finPaneOverview', state.opex.length, 1000, 'operating expenses');
    if (!expRes.error && Array.isArray(expRes.data)) {
      A.warnIfTruncated('finPaneOverview', expRes.data.length, 1000, 'order expense records');
    }
  }

  function renderAll() {
    var allInRange = state.orders.filter(function (o) { return inRange(o.created_at); });
    var nonCancelledOrders = allInRange.filter(function (o) { return o.order_status !== 'cancelled'; });
    var isRefunded = function (o) { return o.order_status === 'refunded' || o.payment_status === 'refunded'; };
    var orders = nonCancelledOrders.filter(function (o) { return !isRefunded(o); });
    var refundedOrders = nonCancelledOrders.filter(isRefunded);
    var opex = opexInRange();

    // Include refunded orders in grossSales/discounts before subtracting refunds to prevent double-counting
    var grossSales = nonCancelledOrders.reduce(function (s, o) {
      var sub = Number(o.subtotal_amount || 0);
      return s + (sub > 0 ? sub : Number(o.total_amount || 0));
    }, 0);
    var discounts = nonCancelledOrders.reduce(function (s, o) {
      return s + Number(o.combo_discount || 0) + Number(o.coupon_discount || 0) + Number(o.manual_discount || 0) + Number(o.points_discount || 0);
    }, 0);
    var shippingRevenue = orders.reduce(function (s, o) { return s + Number(o.shipping_amount || 0); }, 0);
    var packingRevenue = orders.reduce(function (s, o) { return s + Number(o.packing_amount || 0); }, 0);
    // Align refunded product amount with grossSales (exclude shipping/packing shown separately below Net Sales)
    var refunds = refundedOrders.reduce(function (s, o) {
      var netProd = Number(o.total_amount || 0) - Number(o.shipping_amount || 0) - Number(o.packing_amount || 0);
      return s + Math.max(0, netProd);
    }, 0);
    var netSales = grossSales - discounts - refunds;
    // QA-Audit V2 BUG-014: Total revenue includes shipping & packing so P&L matches Order Profitability (which uses total_amount - total_cost)
    var totalRevenue = netSales + shippingRevenue + packingRevenue;

    // Cash received strictly counts paid, non-cancelled, non-refunded orders (never unpaid!)
    var cashReceived = orders.filter(function (o) { return o.payment_status === 'paid'; })
      .reduce(function (s, o) { return s + Number(o.total_amount || 0); }, 0);

    var loggedCount = 0;
    var cogs = { printing: 0, binding: 0, packaging: 0, shipping: 0, stationery: 0, other: 0, total: 0 };
    orders.forEach(function (o) {
      var e = state.orderExpenses[o.id];
      if (!e) return;
      loggedCount++;
      cogs.printing += Number(e.printing_cost || 0);
      cogs.binding += Number(e.binding_cost || 0);
      cogs.packaging += Number(e.packaging_cost || 0);
      cogs.shipping += Number(e.shipping_cost || 0);
      cogs.stationery += Number(e.stationery_cost || 0);
      cogs.other += Number(e.other_cost || 0);
      cogs.total += Number(e.total_cost || 0);
    });

    var orderContribution = totalRevenue - cogs.total;
    var opexTotal = opex.reduce(function (s, r) { return s + Number(r.amount || 0); }, 0);
    var operatingProfit = orderContribution - opexTotal;

    // KPI Cards
    document.getElementById('finStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Net Revenue (Incl. Ship/Pack)</div><div class="hba-kpi-val">' + A.fmtINR(totalRevenue) + '</div><div class="hba-kpi-sub">Product Net ' + A.fmtINR(netSales) + ' · Cash Paid: ' + A.fmtINR(cashReceived) + '</div></div>' +
      '<div class="hba-kpi is-warn"><div class="hba-kpi-label">Direct Order Costs</div><div class="hba-kpi-val">' + A.fmtINR(cogs.total) + '</div><div class="hba-kpi-sub">' + loggedCount + ' / ' + orders.length + ' orders costed</div></div>' +
      '<div class="hba-kpi ' + (orderContribution >= 0 ? 'is-good' : 'is-warn') + '"><div class="hba-kpi-label">Order Contribution</div><div class="hba-kpi-val">' + A.fmtINR(orderContribution) + '</div><div class="hba-kpi-sub">Margin: ' + fmtPct(orderContribution, totalRevenue) + '</div></div>' +
      '<div class="hba-kpi is-warn"><div class="hba-kpi-label">Operating Expenses</div><div class="hba-kpi-val">' + A.fmtINR(opexTotal) + '</div><div class="hba-kpi-sub">' + opex.length + ' expense entr' + (opex.length === 1 ? 'y' : 'ies') + '</div></div>' +
      '<div class="hba-kpi ' + (operatingProfit >= 0 ? 'is-good' : 'is-warn') + '"><div class="hba-kpi-label">Operating Profit</div><div class="hba-kpi-val">' + A.fmtINR(operatingProfit) + '</div><div class="hba-kpi-sub">Profit margin: ' + fmtPct(operatingProfit, totalRevenue) + '</div></div>';

    // Period label & P&L statement
    var pLabel = (state.dateFrom || state.dateTo)
      ? ((state.dateFrom || 'Start') + ' → ' + (state.dateTo || 'Today'))
      : 'All Time';
    document.getElementById('finPeriodLabel').textContent = pLabel + (loggedCount < orders.length ? (' · ' + (orders.length - loggedCount) + ' order(s) missing cost') : '');

    document.getElementById('finPnlBody').innerHTML =
      '<div class="hba-list-row"><span>Gross Sales (Products)</span><strong>' + A.fmtINR(grossSales) + '</strong></div>' +
      '<div class="hba-list-row"><span>Less: Discounts (Combos + Coupons + Bee Points)</span><strong style="color:#b45309;">−' + A.fmtINR(discounts) + '</strong></div>' +
      '<div class="hba-list-row"><span>Less: Refunds</span><strong style="color:#b91c1c;">−' + A.fmtINR(refunds) + '</strong></div>' +
      '<div class="hba-list-row" style="background:#f8f6f0;padding:8px 10px;border-radius:8px;"><strong>Net Product Sales</strong><strong>' + A.fmtINR(netSales) + '</strong></div>' +
      '<div class="hba-list-row"><span>Plus: Shipping Revenue</span><strong>+' + A.fmtINR(shippingRevenue) + '</strong></div>' +
      '<div class="hba-list-row"><span>Plus: Packing Revenue</span><strong>+' + A.fmtINR(packingRevenue) + '</strong></div>' +
      '<div class="hba-list-row" style="background:#f1f5f9;padding:8px 10px;border-radius:8px;"><strong>Total Revenue (Reconciles w/ Order Table)</strong><strong>' + A.fmtINR(totalRevenue) + '</strong></div>' +
      '<div class="hba-list-row"><span>Cash Received (Paid Orders Only)</span><strong style="color:#15803d;">' + A.fmtINR(cashReceived) + '</strong></div>' +
      '<div class="hba-list-row"><span>Less: Direct Order Costs (COGS)</span><strong style="color:#b45309;">−' + A.fmtINR(cogs.total) + '</strong></div>' +
      '<div class="hba-list-row" style="background:#fcfaf5;padding:10px;border-radius:8px;"><strong>Order Contribution (' + fmtPct(orderContribution, totalRevenue) + ')</strong><strong style="color:' + (orderContribution >= 0 ? '#15803d' : '#b91c1c') + ';">' + A.fmtINR(orderContribution) + '</strong></div>' +
      '<div class="hba-list-row"><span>Less: Operating Expenses (OpEx)</span><strong style="color:#b45309;">−' + A.fmtINR(opexTotal) + '</strong></div>' +
      '<div class="hba-list-row" style="background:' + (operatingProfit >= 0 ? '#ecfdf3' : '#fef2f2') + ';padding:12px 10px;border-radius:10px;font-size:1.02rem;"><strong>Operating Profit (' + fmtPct(operatingProfit, totalRevenue) + ')</strong><strong style="color:' + (operatingProfit >= 0 ? '#15803d' : '#b91c1c') + ';">' + A.fmtINR(operatingProfit) + '</strong></div>';

    // COGS Breakdown
    var cogsRows = [
      { label: 'Printing', value: cogs.printing },
      { label: 'Binding & Lamination', value: cogs.binding },
      { label: 'Packaging', value: cogs.packaging },
      { label: 'Shipping / Courier Cost', value: cogs.shipping },
      { label: 'Stationery / Freebies', value: cogs.stationery },
      { label: 'Other Order Cost', value: cogs.other }
    ].filter(function (r) { return r.value > 0; }).sort(function (a, b) { return b.value - a.value; });
    document.getElementById('finCogsBreakdown').innerHTML = barListHtml(cogsRows, '#f4a227');

    // OpEx Breakdown
    var opexByCat = {};
    opex.forEach(function (e) {
      if (!opexByCat[e.category]) opexByCat[e.category] = { sum: 0, count: 0 };
      opexByCat[e.category].sum += Number(e.amount || 0);
      opexByCat[e.category].count++;
    });
    var opexRows = Object.keys(opexByCat).map(function (k) {
      return { label: OPEX_MAP[k] || k, value: opexByCat[k].sum, sub: opexByCat[k].count + '×' };
    }).sort(function (a, b) { return b.value - a.value; });
    document.getElementById('finOpexBreakdown').innerHTML = barListHtml(opexRows, '#1f6e43');

    renderOrdersTable(orders);
    renderProductProfitTable(orders);
    renderExpensesTable(opex);
  }

  function renderProductProfitTable(orders) {
    var wrap = document.getElementById('finProductsTable');
    if (!wrap) return;
    var map = {};
    orders.forEach(function (o) {
      var items = Array.isArray(o.order_items) ? o.order_items : [];
      var itemsSum = items.reduce(function (s, it) { return s + Number(it.total_price || 0); }, 0) || 1;
      var ordCost = state.orderExpenses[o.id] ? Number(state.orderExpenses[o.id].total_cost || 0) : 0;
      items.forEach(function (it) {
        var key = it.product_name_snapshot || 'Product';
        if (!map[key]) map[key] = { name: key, category: it.item_kind || 'other', units: 0, revenue: 0, cost: 0 };
        var lineRev = Number(it.total_price || 0);
        var allocCost = ordCost * (lineRev / itemsSum);
        map[key].units += Number(it.quantity || 1);
        map[key].revenue += lineRev;
        map[key].cost += allocCost;
      });
    });
    var rows = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return (b.revenue - b.cost) - (a.revenue - a.cost); });
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No product sales in this period</strong></div>';
      return;
    }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Product</th><th>Units</th><th>Revenue</th><th>Allocated Cost</th><th>Contribution</th><th>Margin</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var contrib = r.revenue - r.cost;
        return '<tr><td class="hba-cell-main">' + A.esc(r.name) + '<div class="hba-cell-sub">' + A.esc(r.category) + '</div></td><td>' + r.units + '</td><td><strong>' + A.fmtINR(r.revenue) + '</strong></td><td style="color:#b45309;">' + A.fmtINR(r.cost) + '</td><td><strong style="color:' + (contrib >= 0 ? '#15803d' : '#b91c1c') + ';">' + A.fmtINR(contrib) + '</strong></td><td>' + fmtPct(contrib, r.revenue) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderOrdersTable(orders) {
    var q = state.search.toLowerCase().trim();
    var rows = orders.filter(function (o) {
      var hasCost = Boolean(state.orderExpenses[o.id]);
      if (state.orderCostFilter === 'missing' && hasCost) return false;
      if (state.orderCostFilter === 'logged' && !hasCost) return false;
      if (q) {
        var hay = (o.order_number + ' ' + o.customer_name).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var wrap = document.getElementById('finOrdersTable');
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No matching orders in this period</strong></div>';
      return;
    }

    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Order #</th><th>Customer</th><th>Revenue</th><th>Direct Cost</th><th>Gross Profit</th><th>Margin</th><th>Action</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (o) {
      var e = state.orderExpenses[o.id];
      var rev = Number(o.total_amount || 0);
      var cost = e ? Number(e.total_cost || 0) : 0;
      var profit = rev - cost;
      return '<tr>' +
        '<td><div class="hba-cell-main">' + A.esc(o.order_number) + '</div><div class="hba-cell-sub">' + A.fmtDate(o.created_at) + '</div></td>' +
        '<td>' + A.esc(o.customer_name) + '</td>' +
        '<td><strong>' + A.fmtINR(rev) + '</strong></td>' +
        '<td>' + (e ? ('<span style="color:#b45309;font-weight:700;">' + A.fmtINR(cost) + '</span>') : '<span class="hba-badge amber">Not logged</span>') + '</td>' +
        '<td><strong style="color:' + (profit >= 0 ? '#15803d' : '#b91c1c') + ';">' + A.fmtINR(profit) + '</strong></td>' +
        '<td>' + (e ? fmtPct(profit, rev) : '—') + '</td>' +
        '<td><button type="button" class="hba-btn hba-btn-sm" data-log-cost="' + A.esc(o.id) + '">' + (e ? 'Edit Cost' : 'Log Cost') + '</button></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-log-cost]').forEach(function (b) {
      b.addEventListener('click', function () { openOrderCostDrawer(b.getAttribute('data-log-cost')); });
    });
  }

  function openOrderCostDrawer(orderId) {
    var o = state.orders.find(function (x) { return x.id === orderId; });
    if (!o) return;
    var e = state.orderExpenses[orderId] || {};
    var rev = Number(o.total_amount || 0);

    A.openDrawer({
      title: 'Private Costs — ' + o.order_number,
      subtitle: 'Revenue: ' + A.fmtINR(rev) + ' · Never shown or emailed to customer',
      bodyHtml:
        '<form id="finOrderCostForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Printing Cost (₹)</label><input id="fcPrint" type="number" min="0" step="0.01" class="hba-input" value="' + Number(e.printing_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Binding / Lamination (₹)</label><input id="fcBind" type="number" min="0" step="0.01" class="hba-input" value="' + Number(e.binding_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Packaging (₹)</label><input id="fcPack" type="number" min="0" step="0.01" class="hba-input" value="' + Number(e.packaging_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Shipping / Courier (₹)</label><input id="fcShip" type="number" min="0" step="0.01" class="hba-input" value="' + Number(e.shipping_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Stationery / Freebies (₹)</label><input id="fcStat" type="number" min="0" step="0.01" class="hba-input" value="' + Number(e.stationery_cost || 0) + '" /></div>' +
          '<div class="hba-field"><label>Other Cost (₹)</label><input id="fcOther" type="number" min="0" step="0.01" class="hba-input" value="' + Number(e.other_cost || 0) + '" /></div>' +
          '<div class="hba-field hba-form-full"><label>Internal Cost Note</label><textarea id="fcNotes" class="hba-textarea" placeholder="Vendor, extra reprints, etc.">' + A.esc(e.notes || '') + '</textarea></div>' +
          '<div id="fcPreview" class="hba-form-full" style="background:#fcfaf5;border:1px solid var(--border);border-radius:10px;padding:12px;font-size:0.88rem;"></div>' +
          '<div class="hba-form-full" style="display:flex;gap:8px;">' +
            '<button type="submit" class="hba-btn hba-btn-honey">Save Order Costs</button>' +
            '<a href="' + A.url('/admin/orders?order=' + encodeURIComponent(o.order_number)) + '" class="hba-btn">Open Full Order →</a>' +
          '</div>' +
        '</form>'
    });

    function recalc() {
      var t = ['fcPrint', 'fcBind', 'fcPack', 'fcShip', 'fcStat', 'fcOther'].reduce(function (s, id) {
        return s + Math.max(0, Number(document.getElementById(id).value || 0));
      }, 0);
      var p = rev - t;
      document.getElementById('fcPreview').innerHTML =
        'Total Cost: <strong>' + A.fmtINR(t) + '</strong> · Gross Profit: <strong style="color:' + (p >= 0 ? '#15803d' : '#b91c1c') + ';">' + A.fmtINR(p) + '</strong> (' + fmtPct(p, rev) + ')';
    }
    ['fcPrint', 'fcBind', 'fcPack', 'fcShip', 'fcStat', 'fcOther'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', recalc);
    });
    recalc();

    document.getElementById('finOrderCostForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var payload = {
        order_id: orderId,
        printing_cost: Math.max(0, Number(document.getElementById('fcPrint').value || 0)),
        binding_cost: Math.max(0, Number(document.getElementById('fcBind').value || 0)),
        packaging_cost: Math.max(0, Number(document.getElementById('fcPack').value || 0)),
        shipping_cost: Math.max(0, Number(document.getElementById('fcShip').value || 0)),
        stationery_cost: Math.max(0, Number(document.getElementById('fcStat').value || 0)),
        other_cost: Math.max(0, Number(document.getElementById('fcOther').value || 0)),
        notes: document.getElementById('fcNotes').value.trim() || null,
        updated_by: (A.getState().user && A.getState().user.email) || 'admin',
        updated_at: new Date().toISOString()
      };
      var res = await A.client().from('order_expenses').upsert(payload, { onConflict: 'order_id' });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.toast('Order costs saved (private)', 'ok');
      A.closeDrawer();
      await loadData();
    });
  }

  function renderExpensesTable(opex) {
    var q = state.search.toLowerCase().trim();
    var rows = opex.filter(function (e) {
      if (state.expCatFilter !== 'all' && e.category !== state.expCatFilter) return false;
      if (q) {
        var hay = (e.description + ' ' + (e.vendor || '') + ' ' + (OPEX_MAP[e.category] || '') + ' ' + (e.notes || '')).toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    var wrap = document.getElementById('finExpTable');
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No operating expenses in this period</strong>Add paper reams, printer ink, lamination rolls, ads &amp; more.</div>';
      return;
    }

    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Date</th><th>Category</th><th>Description</th><th>Vendor</th><th>Method</th><th>Amount</th><th>Actions</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (e) {
      return '<tr>' +
        '<td>' + A.fmtDate(e.expense_date) + '</td>' +
        '<td><span class="hba-badge">' + A.esc(OPEX_MAP[e.category] || e.category) + '</span></td>' +
        '<td><div class="hba-cell-main">' + A.esc(e.description) + '</div>' + (e.notes ? '<div class="hba-cell-sub">' + A.esc(e.notes) + '</div>' : '') + '</td>' +
        '<td>' + A.esc(e.vendor || '—') + '</td>' +
        '<td style="text-transform:uppercase;font-size:0.78rem;font-weight:700;">' + A.esc(e.payment_method || 'upi') + '</td>' +
        '<td><strong style="color:#b45309;">' + A.fmtINR(e.amount) + '</strong></td>' +
        '<td><div style="display:flex;gap:6px;">' +
          (e.receipt_path ? '<button type="button" class="hba-btn hba-btn-sm" data-view-rcpt="' + A.esc(e.receipt_path) + '">Receipt</button>' : '') +
          '<button type="button" class="hba-btn hba-btn-sm" data-edit-exp="' + A.esc(e.id) + '">Edit</button>' +
          '<button type="button" class="hba-btn hba-btn-sm hba-btn-danger" data-del-exp="' + A.esc(e.id) + '">Delete</button>' +
        '</div></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-view-rcpt]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var r = await A.client().storage.from(RECEIPT_BUCKET).createSignedUrl(b.getAttribute('data-view-rcpt'), 180);
        if (r.error || !r.data) { A.toast('Could not open receipt: ' + ((r.error && r.error.message) || 'error'), 'err'); return; }
        global.open(r.data.signedUrl, '_blank', 'noopener');
      });
    });
    wrap.querySelectorAll('[data-edit-exp]').forEach(function (b) {
      b.addEventListener('click', function () {
        var row = state.opex.find(function (x) { return x.id === b.getAttribute('data-edit-exp'); });
        if (row) openExpenseDrawer(row);
      });
    });
    wrap.querySelectorAll('[data-del-exp]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var id = b.getAttribute('data-del-exp');
        var row = state.opex.find(function (x) { return x.id === id; });
        var ok = await A.confirm({ title: 'Delete expense?', message: 'This permanently removes this operating expense record.', confirmText: 'Delete' });
        if (!ok) return;
        var res = await A.client().from('operating_expenses').delete().eq('id', id);
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        if (row && row.receipt_path) {
          A.client().storage.from(RECEIPT_BUCKET).remove([row.receipt_path]).catch(function () {});
        }
        A.toast('Expense deleted', 'ok');
        await loadData();
      });
    });
  }

  function openExpenseDrawer(existing) {
    var e = existing || {};
    var catOpts = OPEX_CATEGORIES.map(function (p) {
      return '<option value="' + p[0] + '"' + ((e.category || 'paper') === p[0] ? ' selected' : '') + '>' + A.esc(p[1]) + '</option>';
    }).join('');
    var payOpts = PAY_METHODS.map(function (p) {
      return '<option value="' + p[0] + '"' + ((e.payment_method || 'upi') === p[0] ? ' selected' : '') + '>' + A.esc(p[1]) + '</option>';
    }).join('');

    A.openDrawer({
      title: existing ? 'Edit Operating Expense' : 'Add Operating Expense',
      subtitle: 'Paper, ink, lamination, ads, software & other business overheads.',
      bodyHtml:
        '<form id="finOpexForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Date *</label><input id="feDate" type="date" class="hba-input" value="' + A.esc(e.expense_date || isoDate(new Date())) + '" required /></div>' +
          '<div class="hba-field"><label>Category *</label><select id="feCat" class="hba-select">' + catOpts + '</select></div>' +
          '<div class="hba-field hba-form-full"><label>Description *</label><input id="feDesc" class="hba-input" value="' + A.esc(e.description || '') + '" placeholder="e.g. A4 250 GSM paper bundle (500 sheets)" required /></div>' +
          '<div class="hba-field"><label>Amount (₹) *</label><input id="feAmt" type="number" min="0" step="0.01" class="hba-input" value="' + (e.amount != null ? Number(e.amount) : '') + '" required /></div>' +
          '<div class="hba-field"><label>Payment Method</label><select id="fePay" class="hba-select">' + payOpts + '</select></div>' +
          '<div class="hba-field hba-form-full"><label>Vendor / Shop</label><input id="feVendor" class="hba-input" value="' + A.esc(e.vendor || '') + '" placeholder="e.g. Amazon, Local Stationery Store" /></div>' +
          '<div class="hba-field hba-form-full"><label>Receipt Attachment (JPG, PNG, WebP, PDF — Private)</label><input id="feReceipt" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" class="hba-input" />' + (e.receipt_name ? '<div class="hba-cell-sub" style="margin-top:4px;">Current: ' + A.esc(e.receipt_name) + '</div>' : '') + '</div>' +
          '<div class="hba-field hba-form-full"><label>Notes</label><textarea id="feNotes" class="hba-textarea">' + A.esc(e.notes || '') + '</textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">' + (existing ? 'Update Expense' : 'Save Expense') + '</button></div>' +
        '</form>'
    });

    document.getElementById('finOpexForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var payload = {
        expense_date: document.getElementById('feDate').value,
        category: document.getElementById('feCat').value,
        description: document.getElementById('feDesc').value.trim(),
        amount: Math.max(0, Number(document.getElementById('feAmt').value || 0)),
        payment_method: document.getElementById('fePay').value,
        vendor: document.getElementById('feVendor').value.trim() || null,
        notes: document.getElementById('feNotes').value.trim() || null,
        updated_at: new Date().toISOString()
      };
      if (!payload.description) { A.toast('Description is required.', 'err'); return; }
      var fileInp = document.getElementById('feReceipt');
      var file = fileInp && fileInp.files && fileInp.files[0];
      if (file) {
        if (file.size > 10 * 1024 * 1024) { A.toast('Receipt must be under 10 MB.', 'err'); return; }
        // QA-Audit V2 BUG-044: Explicit MIME and extension allowlist for private receipts
        var allowedMimes = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
        var allowedExts = ['jpg', 'jpeg', 'png', 'webp', 'pdf'];
        var ext = (file.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!allowedMimes[file.type] || allowedExts.indexOf(ext) === -1) {
          A.toast('Only JPEG, PNG, WebP, or PDF receipts are allowed.', 'err');
          return;
        }
        var rPath = 'receipts/' + payload.expense_date + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ext;
        var up = await A.client().storage.from(RECEIPT_BUCKET).upload(rPath, file, { contentType: file.type });
        if (up.error) { A.toast('Receipt upload failed: ' + up.error.message, 'err'); return; }
        payload.receipt_path = rPath;
        payload.receipt_name = file.name;
      }
      var q;
      if (existing && existing.id) {
        q = A.client().from('operating_expenses').update(payload).eq('id', existing.id);
      } else {
        payload.created_by = (A.getState().user && A.getState().user.email) || 'admin';
        q = A.client().from('operating_expenses').insert(payload);
      }
      var res = await q;
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.toast(existing ? 'Expense updated' : 'Expense added', 'ok');
      A.closeDrawer();
      await loadData();
    });
  }

  A.onReady(function () {
    // Populate category filter
    document.getElementById('finExpCatFilter').innerHTML = '<option value="all">All Categories</option>' +
      OPEX_CATEGORIES.map(function (p) { return '<option value="' + p[0] + '">' + A.esc(p[1]) + '</option>'; }).join('');

    document.querySelectorAll('[data-fin-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-fin-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    document.querySelectorAll('[data-fin-preset]').forEach(function (b) {
      b.addEventListener('click', function () { applyPreset(b.getAttribute('data-fin-preset')); });
    });
    document.getElementById('finDateFrom').addEventListener('change', function (e) {
      state.dateFrom = e.target.value; state.preset = 'custom';
      document.querySelectorAll('[data-fin-preset]').forEach(function (b) { b.classList.remove('hba-btn-honey'); });
      renderAll();
    });
    document.getElementById('finDateTo').addEventListener('change', function (e) {
      state.dateTo = e.target.value; state.preset = 'custom';
      document.querySelectorAll('[data-fin-preset]').forEach(function (b) { b.classList.remove('hba-btn-honey'); });
      renderAll();
    });
    document.getElementById('finOrderCostFilter').addEventListener('change', function (e) { state.orderCostFilter = e.target.value; renderAll(); });
    document.getElementById('finExpCatFilter').addEventListener('change', function (e) { state.expCatFilter = e.target.value; renderAll(); });

    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; renderAll(); }, 180));

    ['finAddExpBtn', 'finAddExpBtn2'].forEach(function (id) {
      document.getElementById(id).addEventListener('click', function () { openExpenseDrawer(null); });
    });

    document.getElementById('finExportOrdersBtn').addEventListener('click', function () {
      A.csvExport('honeybee-order-profit.csv',
        ['Order #', 'Date', 'Customer', 'Status', 'Payment', 'Revenue INR', 'Printing', 'Binding', 'Packaging', 'Shipping', 'Stationery', 'Other', 'Total Cost INR', 'Gross Profit INR'],
        validOrdersInRange().map(function (o) {
          var e = state.orderExpenses[o.id] || {};
          var rev = Number(o.total_amount || 0);
          var tot = Number(e.total_cost || 0);
          return [o.order_number, o.created_at, o.customer_name, o.order_status, o.payment_status, rev,
            e.printing_cost || 0, e.binding_cost || 0, e.packaging_cost || 0, e.shipping_cost || 0, e.stationery_cost || 0, e.other_cost || 0, tot, rev - tot];
        })
      );
    });

    document.getElementById('finExportExpBtn').addEventListener('click', function () {
      A.csvExport('honeybee-operating-expenses.csv',
        ['Date', 'Category', 'Description', 'Vendor', 'Payment Method', 'Amount INR', 'Notes'],
        opexInRange().map(function (e) {
          return [e.expense_date, OPEX_MAP[e.category] || e.category, e.description, e.vendor || '', e.payment_method || '', e.amount, e.notes || ''];
        })
      );
    });

    applyPreset('this_month');
    loadData();
  });
})(window);
