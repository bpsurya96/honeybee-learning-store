/* ═══════════════════════════════════════════════════════════════════════════
   HoneyBee Learning — Order Management CRM & Analytics Controller
   Integrates with window.HBLAdmin and window.HBLShipping.
   ═══════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var ORDER_STATUS_META = {
    pending: { label: 'Pending', pill: 'amber' },
    confirmed: { label: 'Confirmed', pill: 'blue' },
    in_progress: { label: 'In Progress', pill: 'purple' },
    ready_to_ship: { label: 'Ready to Ship', pill: 'amber' },
    shipped: { label: 'Shipped', pill: 'blue' },
    dispatched: { label: 'Dispatched', pill: 'blue' },
    delivered: { label: 'Delivered', pill: 'green' },
    cancelled: { label: 'Cancelled', pill: 'red' },
    returned: { label: 'Returned', pill: 'gray' }
  };

  var SHIPPING_STATUS_META = {
    'Not Shipped': 'gray',
    'Ready to Ship': 'amber',
    'Shipped': 'blue',
    'In Transit': 'blue',
    'Out for Delivery': 'purple',
    'Delivered': 'green',
    'Delivery Failed': 'red',
    'Returned': 'gray'
  };

  var BOOK_TYPES = [
    'Activity Books',
    'Reusable Books',
    'Story Books',
    'Ocean Learning Kits',
    'Return Gifts',
    'Other Learning',
    'Custom Order'
  ];

  var crmState = {
    orders: [],
    totalOrders: 0,
    summary: null,
    couriers: [],
    analytics: null,
    subTab: 'list',
    page: 0,
    limit: 15,
    editOrderId: null,
    quickOrderId: null,
    deleteOrderId: null,
    searchTimer: null,
    eventsBound: false
  };

  function admin() {
    return global.HBLAdmin || {};
  }

  function shippingApi() {
    return global.HBLShipping || {};
  }

  function esc(str) {
    return admin().escapeHtml ? admin().escapeHtml(str) : String(str == null ? '' : str);
  }

  function fmtMoney(n) {
    return admin().formatCurrency ? admin().formatCurrency(n) : ('₹' + Math.round(Number(n || 0)));
  }

  function fmtNum(n) {
    return admin().formatNum ? admin().formatNum(n) : String(Number(n || 0));
  }

  function fmtDate(iso) {
    return admin().formatDateShort ? admin().formatDateShort(iso) : String(iso || '—');
  }

  function fmtDateTime(iso) {
    return admin().formatDateTime ? admin().formatDateTime(iso) : String(iso || '—');
  }

  function toast(msg, type) {
    if (admin().showToast) admin().showToast(msg, type);
  }

  function todayIsoDate() {
    return new Date().toISOString().slice(0, 10);
  }

  function toDateInputValue(iso) {
    if (!iso) return '';
    return String(iso).slice(0, 10);
  }

  /**
   * Shared financial computation (single source of truth across form, table, analytics, and CSV).
   */
  function computeOrderFinancials(o) {
    var selling = Math.max(0, Number(o.selling_price != null ? o.selling_price : (o.order_amount || 0)));
    var shippingCollected = Math.max(0, Number(o.shipping_collected || 0));
    var manufacturing = Math.max(0, Number(o.manufacturing_cost || 0));
    var stationery = Math.max(0, Number(o.stationery_cost || 0));
    var packaging = Math.max(0, Number(o.packaging_cost || 0));
    var actualShipping = Math.max(0, Number(o.actual_shipping_cost || 0));

    var orderTotal = selling + shippingCollected;
    var totalCost = manufacturing + stationery + packaging + actualShipping;
    var netProfit = orderTotal - totalCost;
    var marginPct = orderTotal > 0 ? (netProfit / orderTotal) * 100 : 0;

    return {
      sellingPrice: selling,
      shippingCollected: shippingCollected,
      orderTotal: orderTotal,
      manufacturingCost: manufacturing,
      stationeryCost: stationery,
      packagingCost: packaging,
      actualShippingCost: actualShipping,
      totalCost: totalCost,
      netProfit: netProfit,
      marginPct: marginPct
    };
  }

  function getFilterParams() {
    return {
      search: ((document.getElementById('crmOrderSearch') || {}).value || '').trim(),
      dateFrom: (document.getElementById('crmDateFrom') || {}).value || null,
      dateTo: (document.getElementById('crmDateTo') || {}).value || null,
      status: (document.getElementById('crmStatusFilter') || {}).value || 'all',
      bookType: (document.getElementById('crmBookTypeFilter') || {}).value || 'all',
      source: (document.getElementById('crmSourceFilter') || {}).value || 'all',
      courier: (document.getElementById('crmCourierFilter') || {}).value || 'all'
    };
  }

  // ─── LOAD ORDERS (SERVER-SIDE PAGINATION, NO 1,000-ROW TRUNCATION) ───
  async function loadOrders() {
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    var st = admin().getState ? admin().getState() : null;
    if (!sb || !st) return;

    var f = getFilterParams();
    try {
      var res = await sb.rpc('get_crm_orders_page', {
        p_search: f.search,
        p_date_from: f.dateFrom,
        p_date_to: f.dateTo,
        p_status: f.status,
        p_book_type: f.bookType,
        p_source: f.source,
        p_courier: f.courier,
        p_limit: crmState.limit,
        p_offset: crmState.page * crmState.limit
      });
      if (res.error) {
        if (admin().isMissingRelationErr && admin().isMissingRelationErr(res.error)) {
          st.schemaReady.crm = false;
          crmState.orders = Array.isArray(st.orders) ? st.orders : [];
          crmState.totalOrders = crmState.orders.length;
          crmState.summary = null;
          crmState.couriers = [];
        } else {
          throw res.error;
        }
      } else {
        st.schemaReady.crm = true;
        var payload = res.data || {};
        crmState.orders = Array.isArray(payload.rows) ? payload.rows : [];
        crmState.totalOrders = Number(payload.total || 0);
        crmState.summary = payload.summary || null;
        crmState.couriers = Array.isArray(payload.couriers) ? payload.couriers : [];
      }
    } catch (err) {
      console.error('Order CRM load error:', err);
      toast('Could not load CRM orders: ' + ((err && err.message) || 'Unknown error'), 'error');
      crmState.orders = Array.isArray(st.orders) ? st.orders : [];
      crmState.totalOrders = crmState.orders.length;
    }

    updateSchemaBanner();
    populateCourierFilterAndDatalist();
    updateAwaitingBadge();
  }

  async function fetchFreshOrder(orderId) {
    var cached = crmState.orders.find(function (x) { return x.id === orderId; }) || null;
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    var st = admin().getState ? admin().getState() : null;
    if (!sb || !st || !st.schemaReady.crm) return cached;
    try {
      var res = await sb.rpc('get_crm_order_by_id', { p_order_id: orderId });
      if (!res.error && res.data) return res.data;
    } catch (_e) {}
    return cached;
  }

  function updateSchemaBanner() {
    var st = admin().getState ? admin().getState() : null;
    var banner = document.getElementById('crmSchemaBanner');
    if (banner && st) {
      banner.style.display = st.schemaReady.crm ? 'none' : 'flex';
    }
  }

  function updateAwaitingBadge() {
    var badge = document.getElementById('awaitingShipmentBadge');
    if (!badge) return;
    var count = crmState.summary
      ? Number(crmState.summary.awaiting_shipment || 0)
      : crmState.orders.filter(function (o) {
          if (o.status === 'cancelled' || o.status === 'delivered' || o.status === 'returned') return false;
          var shipSt = (o.shipping && o.shipping.shipping_status) || 'Not Shipped';
          return shipSt === 'Not Shipped' || shipSt === 'Ready to Ship';
        }).length;
    badge.textContent = String(count);
    badge.style.display = count > 0 ? 'inline-block' : 'none';
  }

  function populateCourierFilterAndDatalist() {
    var presets = (shippingApi().COURIER_PRESETS || []).map(function (c) { return c.name; });
    var fromDb = Array.isArray(crmState.couriers) && crmState.couriers.length
      ? crmState.couriers
      : crmState.orders.map(function (o) { return o.shipping && o.shipping.courier_company; }).filter(Boolean);

    var unique = [];
    presets.concat(fromDb).forEach(function (name) {
      if (name && unique.indexOf(name) === -1) unique.push(name);
    });

    var dl = document.getElementById('crmCourierPresetList');
    if (dl) {
      dl.innerHTML = unique.map(function (name) {
        return '<option value="' + esc(name) + '"></option>';
      }).join('');
    }

    var filterEl = document.getElementById('crmCourierFilter');
    if (filterEl) {
      var prevVal = filterEl.value || 'all';
      filterEl.innerHTML = '<option value="all">All Couriers</option><option value="__none__">No Courier Assigned</option>' +
        unique.map(function (name) {
          return '<option value="' + esc(name) + '">' + esc(name) + '</option>';
        }).join('');
      filterEl.value = prevVal;
    }
  }

  // ─── FILTERING (client helper kept for fallback / testing) ───
  function getFilteredOrders() {
    var f = getFilterParams();
    var q = f.search.toLowerCase();
    var from = f.dateFrom || '';
    var to = f.dateTo || '';

    return crmState.orders.filter(function (o) {
      var ship = o.shipping || {};
      var ordDate = toDateInputValue(o.ordered_at || o.created_at);

      if (from && ordDate && ordDate < from) return false;
      if (to && ordDate && ordDate > to) return false;
      if (f.status !== 'all' && o.status !== f.status) return false;

      var primaryBookType = o.book_type || o.product_category || '';
      if (f.bookType !== 'all') {
        var hasMatchingItem = Array.isArray(o.items) && o.items.some(function (it) {
          return it.book_type === f.bookType;
        });
        if (primaryBookType !== f.bookType && !hasMatchingItem) return false;
      }

      var ordSource = o.traffic_source || 'Direct';
      if (f.source !== 'all' && ordSource !== f.source) return false;

      var ordCourier = (ship.courier_company || '').trim();
      if (f.courier === '__none__' && ordCourier !== '') return false;
      if (f.courier !== 'all' && f.courier !== '__none__' && ordCourier !== f.courier) return false;

      if (q) {
        var itemText = Array.isArray(o.items)
          ? o.items.map(function (it) { return (it.child_name || '') + ' ' + (it.product_name || ''); }).join(' ')
          : '';
        var hay = [
          o.order_ref,
          o.customer_name,
          o.customer_mobile,
          o.child_name,
          o.product_name,
          ship.tracking_number,
          itemText
        ].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }

      return true;
    });
  }

  async function resetFilters() {
    ['crmOrderSearch', 'crmDateFrom', 'crmDateTo'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = '';
    });
    ['crmStatusFilter', 'crmBookTypeFilter', 'crmSourceFilter', 'crmCourierFilter'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.value = 'all';
    });
    crmState.page = 0;
    await loadOrders();
    renderAll();
  }

  // ─── SUB-TAB & RENDER ENTRYPOINT ───
  function switchSubTab(subTab) {
    crmState.subTab = subTab;
    var listView = document.getElementById('crmOrdersListView');
    var analyticsView = document.getElementById('crmOrdersAnalyticsView');
    var listBtn = document.getElementById('crmSubtabListBtn');
    var analyticsBtn = document.getElementById('crmSubtabAnalyticsBtn');

    if (listView) listView.style.display = subTab === 'list' ? 'block' : 'none';
    if (analyticsView) analyticsView.style.display = subTab === 'analytics' ? 'block' : 'none';
    if (listBtn) listBtn.classList.toggle('active', subTab === 'list');
    if (analyticsBtn) analyticsBtn.classList.toggle('active', subTab === 'analytics');

    if (subTab === 'analytics') renderAnalytics();
  }

  function renderAll() {
    bindEvents();
    renderQuickSummary();
    renderOrdersTable();
    if (crmState.subTab === 'analytics') renderAnalytics();
  }

  function renderQuickSummary() {
    var grid = document.getElementById('crmQuickSummaryGrid');
    if (!grid) return;

    var activeCount, cancelledCount, totalRev, totalProfit, awaitingShip;
    if (crmState.summary) {
      activeCount = Number(crmState.summary.active_orders || 0);
      cancelledCount = Number(crmState.summary.cancelled_orders || 0);
      totalRev = Number(crmState.summary.total_revenue || 0);
      totalProfit = Number(crmState.summary.total_profit || 0);
      awaitingShip = Number(crmState.summary.awaiting_shipment || 0);
    } else {
      var activeOrders = crmState.orders.filter(function (o) { return o.status !== 'cancelled'; });
      activeCount = activeOrders.length;
      cancelledCount = crmState.orders.length - activeOrders.length;
      totalRev = activeOrders.reduce(function (s, o) { return s + computeOrderFinancials(o).orderTotal; }, 0);
      totalProfit = activeOrders.reduce(function (s, o) { return s + computeOrderFinancials(o).netProfit; }, 0);
      awaitingShip = activeOrders.filter(function (o) {
        if (o.status === 'delivered' || o.status === 'returned') return false;
        var sh = (o.shipping && o.shipping.shipping_status) || 'Not Shipped';
        return sh === 'Not Shipped' || sh === 'Ready to Ship';
      }).length;
    }

    var cards = [
      { label: 'Active Orders', icon: '📦', val: fmtNum(activeCount), foot: cancelledCount + ' cancelled' },
      { label: 'Total Revenue (Excl. Cancelled)', icon: '💰', val: fmtMoney(totalRev), foot: 'Selling + Shipping collected' },
      { label: 'Estimated Net Profit', icon: '📈', val: fmtMoney(totalProfit), foot: totalRev > 0 ? ((totalProfit / totalRev) * 100).toFixed(1) + '% net margin' : '—' },
      { label: 'Awaiting Shipment', icon: '🚚', val: fmtNum(awaitingShip), foot: 'Not Shipped / Ready to Ship' }
    ];

    grid.innerHTML = cards.map(function (c) {
      return '<div class="hbl-kpi-card">' +
        '<div class="hbl-kpi-top"><span class="hbl-kpi-label">' + esc(c.label) + '</span><span class="hbl-kpi-icon">' + c.icon + '</span></div>' +
        '<div class="hbl-kpi-value">' + esc(c.val) + '</div>' +
        '<div class="hbl-kpi-foot"><span>' + esc(c.foot) + '</span></div>' +
        '</div>';
    }).join('');
  }

  function renderOrdersTable() {
    var tbody = document.getElementById('crmOrdersTableBody');
    var pag = document.getElementById('crmOrdersPagination');
    if (!tbody) return;

    var st = admin().getState ? admin().getState() : null;
    var serverPaged = Boolean(st && st.schemaReady && st.schemaReady.crm);
    var slice, totalCount;
    if (serverPaged) {
      slice = crmState.orders || [];
      totalCount = Number(crmState.totalOrders || 0);
    } else {
      var filtered = getFilteredOrders();
      totalCount = filtered.length;
      var maxPage = Math.max(0, Math.ceil(totalCount / crmState.limit) - 1);
      if (crmState.page > maxPage) crmState.page = maxPage;
      slice = filtered.slice(crmState.page * crmState.limit, (crmState.page + 1) * crmState.limit);
    }

    if (!slice.length) {
      tbody.innerHTML = '<tr><td colspan="13"><div class="hbl-empty"><div class="hbl-empty-icon">📦</div>' +
        (totalCount || crmState.summary ? 'No orders match the current search or filters.' : 'No orders recorded yet. Click "Create New Order" to add your first CRM order.') +
        '</div></td></tr>';
      if (pag) pag.innerHTML = '';
      return;
    }

    tbody.innerHTML = slice.map(function (o) {
      var fin = computeOrderFinancials(o);
      var ship = o.shipping || {};
      var stMeta = ORDER_STATUS_META[o.status] || { label: o.status || 'Confirmed', pill: 'gray' };
      var shStatus = ship.shipping_status || 'Not Shipped';
      var shPill = SHIPPING_STATUS_META[shStatus] || 'gray';
      var bookType = o.book_type || o.product_category || 'Custom Order';
      var itemsCount = Array.isArray(o.items) ? o.items.length : 1;
      var maskFn = admin().maskMobile || function (m) { return m || '—'; };

      var trackHtml = '—';
      if (ship.tracking_number) {
        var validUrl = shippingApi().validateTrackingUrl ? shippingApi().validateTrackingUrl(ship.tracking_url) : { valid: false };
        if (ship.tracking_url && validUrl.valid) {
          trackHtml = '<a href="' + esc(validUrl.url) + '" target="_blank" rel="noopener noreferrer" style="color:var(--hbl-blue);font-weight:800;text-decoration:underline;">' +
            esc(ship.tracking_number) + ' ↗</a>';
        } else {
          trackHtml = '<code>' + esc(ship.tracking_number) + '</code>';
        }
      }

      var profitPill = o.status === 'cancelled'
        ? '<span class="hbl-pill gray">Excluded</span>'
        : '<span class="hbl-pill ' + (fin.netProfit >= 0 ? 'green' : 'red') + '">' + fmtMoney(fin.netProfit) + '</span>';

      return '<tr>' +
        '<td><strong>' + esc(o.order_ref) + '</strong>' +
        (o.traffic_source ? '<div style="font-size:0.71rem;color:var(--hbl-muted);">via ' + esc(o.traffic_source) + '</div>' : '') +
        '</td>' +
        '<td>' + esc(fmtDate(o.ordered_at || o.created_at)) + '</td>' +
        '<td><strong>' + esc(o.customer_name) + '</strong>' +
        (o.delivery_city ? '<div style="font-size:0.72rem;color:var(--hbl-muted);">' + esc(o.delivery_city) + '</div>' : '') +
        '</td>' +
        '<td><code>' + esc(maskFn(o.customer_mobile)) + '</code></td>' +
        '<td>' + esc(o.child_name || '—') +
        (o.book_theme ? '<div style="font-size:0.72rem;color:var(--hbl-muted);">' + esc(o.book_theme) + '</div>' : '') +
        '</td>' +
        '<td><span class="hbl-pill amber">' + esc(bookType) + '</span>' +
        (itemsCount > 1 ? ' <span style="font-size:0.72rem;color:var(--hbl-muted);">+' + (itemsCount - 1) + '</span>' : '') +
        (o.product_name ? '<div style="font-size:0.72rem;color:var(--hbl-muted);max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + esc(o.product_name) + '</div>' : '') +
        '</td>' +
        '<td><strong>' + fmtNum(o.quantity || 1) + '</strong></td>' +
        '<td><strong>' + fmtMoney(fin.orderTotal) + '</strong>' +
        (fin.shippingCollected === 0 ? '<div style="font-size:0.7rem;color:var(--hbl-muted);">Free ship</div>' : '') +
        '</td>' +
        '<td>' + profitPill + '</td>' +
        '<td><span class="hbl-pill ' + stMeta.pill + '">' + esc(stMeta.label) + '</span></td>' +
        '<td>' + esc(ship.courier_company || '—') +
        '<div style="margin-top:3px;"><span class="hbl-pill ' + shPill + '" style="font-size:0.68rem;">' + esc(shStatus) + '</span></div>' +
        '</td>' +
        '<td>' + trackHtml + '</td>' +
        '<td><div class="hbl-action-btns">' +
        '<button type="button" class="hbl-btn hbl-btn-sm" onclick="window.HBLOrderCRM.openViewOrderModal(\'' + esc(o.id) + '\')" title="View order details">👁️</button>' +
        '<button type="button" class="hbl-btn hbl-btn-sm" onclick="window.HBLOrderCRM.openOrderModal(\'' + esc(o.id) + '\')" title="Edit order">✏️</button>' +
        '<button type="button" class="hbl-btn hbl-btn-sm" onclick="window.HBLOrderCRM.openQuickStatusModal(\'' + esc(o.id) + '\')" title="Update status">🔄</button>' +
        '<button type="button" class="hbl-btn hbl-btn-sm" onclick="window.HBLOrderCRM.openQuickShippingModal(\'' + esc(o.id) + '\')" title="Update shipping">🚚</button>' +
        '<button type="button" class="hbl-btn hbl-btn-sm hbl-btn-danger" onclick="window.HBLOrderCRM.openDeleteOrderModal(\'' + esc(o.id) + '\')" title="Delete order">🗑️</button>' +
        '</div></td>' +
        '</tr>';
    }).join('');

    if (admin().renderPagination) {
      admin().renderPagination(pag, totalCount, crmState.page, crmState.limit, function (nextPage) {
        crmState.page = nextPage;
        if (serverPaged) {
          loadOrders().then(renderOrdersTable);
        } else {
          renderOrdersTable();
        }
      });
    }
  }

  // ─── CREATE / EDIT ORDER MODAL ───
  function populateCustomerPrefillDropdown() {
    var sel = document.getElementById('crmCustomerPrefill');
    if (!sel) return;
    var st = admin().getState ? admin().getState() : { customers: [] };
    var maskFn = admin().maskMobile || function (m) { return m || ''; };
    sel.innerHTML = '<option value="">— Quick-fill Existing Customer —</option>' +
      (st.customers || []).map(function (c) {
        return '<option value="' + esc(c.id) + '">' + esc(c.name) + ' (' + esc(maskFn(c.mobile)) + ' · ' + c.points + ' pts)</option>';
      }).join('');
  }

  function prefillCustomer(customerId) {
    if (!customerId) return;
    var st = admin().getState ? admin().getState() : { customers: [] };
    var cust = (st.customers || []).find(function (c) { return c.id === customerId; });
    if (!cust) return;
    document.getElementById('crmCustomerName').value = cust.name || '';
    document.getElementById('crmCustomerMobile').value = cust.mobile || '';
    if (cust.email) document.getElementById('crmCustomerEmail').value = cust.email;
    if (cust.delivery_address) document.getElementById('crmDeliveryAddress').value = cust.delivery_address;
    if (cust.city) document.getElementById('crmDeliveryCity').value = cust.city;
    if (cust.state) document.getElementById('crmDeliveryState').value = cust.state;
    if (cust.pincode) document.getElementById('crmDeliveryPincode').value = cust.pincode;
    toast('Prefilled customer details for ' + cust.name, 'info');
  }

  function buildCatalogOptionsHtml(selectedId) {
    var st = admin().getState ? admin().getState() : { catalog: [] };
    return '<option value="">— Custom / Select from Catalog —</option>' +
      (st.catalog || []).map(function (p) {
        var sel = String(selectedId || '') === String(p.id) ? ' selected' : '';
        return '<option value="' + esc(p.id) + '" data-title="' + esc(p.title) + '" data-cat="' + esc(p.category) + '" data-price="' + Number(p.price || 0) + '"' + sel + '>' +
          esc(p.title) + ' (' + esc(p.category) + ' · ₹' + Number(p.price || 0) + ')</option>';
      }).join('');
  }

  function buildBookTypeOptionsHtml(selectedType) {
    return BOOK_TYPES.map(function (t) {
      return '<option value="' + esc(t) + '"' + (selectedType === t ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('');
  }

  function addOrderItemRow(itemData) {
    var container = document.getElementById('crmOrderItemsContainer');
    if (!container) return;
    var item = itemData || {};
    var idx = container.querySelectorAll('.hbl-crm-item-row').length + 1;

    var row = document.createElement('div');
    row.className = 'hbl-crm-item-row';
    row.innerHTML =
      '<div class="hbl-crm-item-head">' +
      '<span>Book / Product #' + idx + '</span>' +
      '<button type="button" class="hbl-btn hbl-btn-sm hbl-btn-danger crm-remove-item-btn">✕ Remove</button>' +
      '</div>' +
      '<div class="hbl-form-row">' +
      '<div class="hbl-form-group">' +
      '<label>Catalog Quick-Pick (Optional)</label>' +
      '<select class="hbl-form-input crm-item-catalog">' + buildCatalogOptionsHtml(item.product_id) + '</select>' +
      '</div>' +
      '<div class="hbl-form-group">' +
      '<label>Book Type *</label>' +
      '<select class="hbl-form-input crm-item-booktype">' + buildBookTypeOptionsHtml(item.book_type || item.product_category || 'Activity Books') + '</select>' +
      '</div>' +
      '</div>' +
      '<div class="hbl-form-row-3">' +
      '<div class="hbl-form-group">' +
      '<label>Product / Book Name *</label>' +
      '<input type="text" class="hbl-form-input crm-item-name" placeholder="e.g. Custom Dinosaur Activity Book" value="' + esc(item.product_name || '') + '" required>' +
      '</div>' +
      '<div class="hbl-form-group">' +
      '<label>Number of Pages</label>' +
      '<input type="number" class="hbl-form-input crm-item-pages" min="0" placeholder="e.g. 40" value="' + esc(item.pages_count != null ? item.pages_count : '') + '">' +
      '</div>' +
      '<div class="hbl-form-group">' +
      '<label>Quantity *</label>' +
      '<input type="number" class="hbl-form-input crm-item-qty" min="1" value="' + Number(item.quantity || 1) + '" required>' +
      '</div>' +
      '</div>' +
      '<div class="hbl-form-row">' +
      '<div class="hbl-form-group" style="margin-bottom:0;">' +
      '<label>Item Selling Price (₹)</label>' +
      '<input type="number" class="hbl-form-input crm-item-price" min="0" step="0.01" value="' + Number(item.unit_selling_price != null ? item.unit_selling_price : 0) + '">' +
      '</div>' +
      '<div class="hbl-form-group" style="margin-bottom:0;">' +
      '<label>Product Description / Notes</label>' +
      '<input type="text" class="hbl-form-input crm-item-desc" placeholder="A4 size, laminated cover, custom gift tag..." value="' + esc(item.product_description || '') + '">' +
      '</div>' +
      '</div>';

    var catSel = row.querySelector('.crm-item-catalog');
    catSel.addEventListener('change', function () {
      var opt = catSel.options[catSel.selectedIndex];
      if (!opt || !catSel.value) return;
      var title = opt.getAttribute('data-title') || '';
      var cat = opt.getAttribute('data-cat') || 'Activity Books';
      var price = Number(opt.getAttribute('data-price') || 0);
      row.querySelector('.crm-item-name').value = title;
      var btSel = row.querySelector('.crm-item-booktype');
      if (BOOK_TYPES.indexOf(cat) !== -1) btSel.value = cat;
      row.querySelector('.crm-item-price').value = String(price);
      syncSellingPriceFromItems();
    });

    row.querySelector('.crm-item-price').addEventListener('input', syncSellingPriceFromItems);
    row.querySelector('.crm-item-qty').addEventListener('input', syncSellingPriceFromItems);

    row.querySelector('.crm-remove-item-btn').addEventListener('click', function () {
      if (container.querySelectorAll('.hbl-crm-item-row').length <= 1) {
        toast('At least one product item is required per order.', 'info');
        return;
      }
      row.remove();
      renumberOrderItemHeaders();
      syncSellingPriceFromItems();
    });

    container.appendChild(row);
    renumberOrderItemHeaders();
  }

  function renumberOrderItemHeaders() {
    var rows = document.querySelectorAll('#crmOrderItemsContainer .hbl-crm-item-row');
    rows.forEach(function (r, idx) {
      var span = r.querySelector('.hbl-crm-item-head span');
      if (span) span.textContent = 'Book / Product #' + (idx + 1);
      var rmBtn = r.querySelector('.crm-remove-item-btn');
      if (rmBtn) rmBtn.style.visibility = rows.length > 1 ? 'visible' : 'hidden';
    });
  }

  function syncSellingPriceFromItems() {
    var rows = document.querySelectorAll('#crmOrderItemsContainer .hbl-crm-item-row');
    var sum = 0;
    rows.forEach(function (r) {
      var qty = Math.max(1, parseInt(r.querySelector('.crm-item-qty').value, 10) || 1);
      var unit = Math.max(0, parseFloat(r.querySelector('.crm-item-price').value) || 0);
      sum += qty * unit;
    });
    if (sum > 0) {
      document.getElementById('crmSellingPrice').value = sum.toFixed(2).replace(/\.00$/, '');
    }
    recalcFinancials();
  }

  function collectOrderItemRows() {
    var childName = document.getElementById('crmChildName').value.trim();
    var childAge = document.getElementById('crmChildAge').value.trim();
    var bookTheme = document.getElementById('crmBookTheme').value.trim();
    var persDetails = document.getElementById('crmPersonalizationDetails').value.trim();

    var items = [];
    document.querySelectorAll('#crmOrderItemsContainer .hbl-crm-item-row').forEach(function (r) {
      var prodId = r.querySelector('.crm-item-catalog').value || null;
      var bookType = r.querySelector('.crm-item-booktype').value || 'Activity Books';
      var prodName = r.querySelector('.crm-item-name').value.trim();
      var pagesRaw = r.querySelector('.crm-item-pages').value.trim();
      var qty = Math.max(1, parseInt(r.querySelector('.crm-item-qty').value, 10) || 1);
      var unitPrice = Math.max(0, parseFloat(r.querySelector('.crm-item-price').value) || 0);
      var desc = r.querySelector('.crm-item-desc').value.trim();

      items.push({
        product_id: prodId,
        book_type: bookType,
        product_name: prodName || bookType,
        product_category: bookType,
        pages_count: pagesRaw !== '' ? Math.max(0, parseInt(pagesRaw, 10) || 0) : null,
        quantity: qty,
        unit_selling_price: unitPrice,
        line_total: Number((qty * unitPrice).toFixed(2)),
        product_description: desc || null,
        child_name: childName || null,
        child_age: childAge || null,
        book_theme: bookTheme || null,
        personalization_details: persDetails || null
      });
    });
    return items;
  }

  function setFreeShipping() {
    document.getElementById('crmShippingCollected').value = '0';
    recalcFinancials();
    toast('Customer shipping set to ₹0 (Free Shipping). Actual courier expense is still tracked in Net Profit.', 'info');
  }

  function autoCalcBeePoints() {
    var selling = Math.max(0, parseFloat(document.getElementById('crmSellingPrice').value) || 0);
    document.getElementById('crmBeePointsAwarded').value = String(Math.floor(selling / 100) * 10);
  }

  function recalcFinancials() {
    var fin = computeOrderFinancials({
      selling_price: parseFloat((document.getElementById('crmSellingPrice') || {}).value) || 0,
      manufacturing_cost: parseFloat((document.getElementById('crmManufacturingCost') || {}).value) || 0,
      stationery_cost: parseFloat((document.getElementById('crmStationeryCost') || {}).value) || 0,
      packaging_cost: parseFloat((document.getElementById('crmPackagingCost') || {}).value) || 0,
      shipping_collected: parseFloat((document.getElementById('crmShippingCollected') || {}).value) || 0,
      actual_shipping_cost: parseFloat((document.getElementById('crmActualShippingCost') || {}).value) || 0
    });

    var totalEl = document.getElementById('crmCalcOrderTotal');
    var costEl = document.getElementById('crmCalcTotalCost');
    var profitEl = document.getElementById('crmCalcNetProfit');
    if (totalEl) totalEl.textContent = fmtMoney(fin.orderTotal);
    if (costEl) costEl.textContent = fmtMoney(fin.totalCost);
    if (profitEl) {
      profitEl.textContent = fmtMoney(fin.netProfit) + ' (' + fin.marginPct.toFixed(1) + '%)';
      profitEl.classList.toggle('pos', fin.netProfit >= 0);
      profitEl.classList.toggle('neg', fin.netProfit < 0);
    }
  }

  function onShippingProviderChange() {
    var code = (document.getElementById('crmShippingProvider') || {}).value || 'manual';
    var note = document.getElementById('crmShippingProviderNote');
    if (!note) return;
    var provider = shippingApi().getProvider ? shippingApi().getProvider(code) : null;
    if (!provider || code === 'manual') {
      note.textContent = 'Manual shipping mode active. Enter courier, tracking number, URL, and dates manually.';
    } else if (!provider.isConfigured()) {
      note.textContent = provider.label + ' selected — live API credentials are not configured yet; shipping details will save manually.';
    } else {
      note.textContent = provider.label + ' connected via backend proxy.';
    }
  }

  function autoFillTrackingUrl() {
    var courier = document.getElementById('crmCourierCompany').value;
    var tn = document.getElementById('crmTrackingNumber').value;
    var hint = shippingApi().suggestTrackingUrl ? shippingApi().suggestTrackingUrl(courier, tn) : '';
    if (hint) {
      document.getElementById('crmTrackingUrl').value = hint;
    } else {
      toast('No preset tracking URL template for this courier. Enter the tracking URL manually.', 'info');
    }
  }

  function autoFillQuickTrackingUrl() {
    var courier = document.getElementById('crmQuickShipCourier').value;
    var tn = document.getElementById('crmQuickShipTrackingNum').value;
    var hint = shippingApi().suggestTrackingUrl ? shippingApi().suggestTrackingUrl(courier, tn) : '';
    if (hint) {
      document.getElementById('crmQuickShipTrackingUrl').value = hint;
    } else {
      toast('No preset tracking URL template for this courier. Enter the tracking URL manually.', 'info');
    }
  }

  async function openOrderModal(orderId) {
    crmState.editOrderId = orderId || null;
    populateCustomerPrefillDropdown();
    populateCourierFilterAndDatalist();

    var errEl = document.getElementById('crmOrderError');
    if (errEl) errEl.style.display = 'none';
    var itemsContainer = document.getElementById('crmOrderItemsContainer');
    if (itemsContainer) itemsContainer.innerHTML = '';

    var bpHint = document.getElementById('crmBeePointsHint');

    if (orderId) {
      var o = await fetchFreshOrder(orderId);
      if (!o) return;
      var ship = o.shipping || {};
      var rev = o.review || {};

      document.getElementById('crmOrderModalTitle').textContent = '✏️ Edit Order — ' + o.order_ref;
      document.getElementById('crmOrderRef').value = o.order_ref || '';
      document.getElementById('crmOrderDate').value = toDateInputValue(o.ordered_at || o.created_at) || todayIsoDate();
      document.getElementById('crmOrderStatus').value = o.status || 'confirmed';
      document.getElementById('crmExpectedDeliveryDate').value = toDateInputValue(o.expected_delivery_date || ship.expected_delivery_date);
      document.getElementById('crmOrderNotes').value = o.notes || '';

      document.getElementById('crmCustomerPrefill').value = o.customer_id || '';
      document.getElementById('crmCustomerName').value = o.customer_name || '';
      document.getElementById('crmCustomerMobile').value = o.customer_mobile || '';
      document.getElementById('crmCustomerEmail').value = o.customer_email || '';
      document.getElementById('crmDeliveryAddress').value = o.delivery_address || '';
      document.getElementById('crmDeliveryCity').value = o.delivery_city || '';
      document.getElementById('crmDeliveryState').value = o.delivery_state || '';
      document.getElementById('crmDeliveryPincode').value = o.delivery_pincode || '';

      document.getElementById('crmChildName').value = o.child_name || '';
      document.getElementById('crmChildAge').value = o.child_age || '';
      document.getElementById('crmBookTheme').value = o.book_theme || '';
      document.getElementById('crmPersonalizationDetails').value = o.personalization_details || '';

      if (Array.isArray(o.items) && o.items.length) {
        o.items.forEach(function (it) { addOrderItemRow(it); });
      } else {
        addOrderItemRow({
          product_id: o.product_id,
          book_type: o.book_type || o.product_category || 'Activity Books',
          product_name: o.product_name || '',
          pages_count: o.pages_count,
          quantity: o.quantity || 1,
          unit_selling_price: o.selling_price != null ? o.selling_price : (o.order_amount || 0),
          product_description: o.product_description || ''
        });
      }

      document.getElementById('crmSellingPrice').value = Number(o.selling_price != null ? o.selling_price : (o.order_amount || 0));
      document.getElementById('crmManufacturingCost').value = Number(o.manufacturing_cost || 0);
      document.getElementById('crmStationeryCost').value = Number(o.stationery_cost || 0);
      document.getElementById('crmPackagingCost').value = Number(o.packaging_cost || 0);
      document.getElementById('crmShippingCollected').value = Number(o.shipping_collected || 0);
      document.getElementById('crmActualShippingCost').value = Number(o.actual_shipping_cost || 0);
      document.getElementById('crmBeePointsAwarded').value = Number(o.points_earned || 0);
      document.getElementById('crmTrafficSource').value = o.traffic_source || 'WhatsApp';

      if (bpHint) {
        var creditedAmt = Number(o.credited_points != null ? o.credited_points : (o.points_credited ? o.points_earned : 0));
        bpHint.textContent = o.points_credited
          ? ('Currently credited: ' + creditedAmt + ' pts. Editing points applies only the difference; cancelling/pending reverses credited points.')
          : 'Points are awarded once the order is in an eligible status (Confirmed / In Progress / Ready to Ship / Shipped / Delivered).';
      }

      document.getElementById('crmShippingProvider').value = ship.provider_code || 'manual';
      document.getElementById('crmCourierCompany').value = ship.courier_company || '';
      document.getElementById('crmShippingStatus').value = ship.shipping_status || 'Not Shipped';
      document.getElementById('crmTrackingNumber').value = ship.tracking_number || '';
      document.getElementById('crmTrackingUrl').value = ship.tracking_url || '';
      document.getElementById('crmShipmentDate').value = toDateInputValue(ship.shipment_date);
      document.getElementById('crmDeliveryDate').value = toDateInputValue(ship.delivery_date);
      document.getElementById('crmShippingNotes').value = ship.shipping_notes || '';

      document.getElementById('crmReviewRating').value = rev.overall_rating ? String(Math.round(Number(rev.overall_rating))) : '';
      document.getElementById('crmReviewDate').value = toDateInputValue(rev.created_at);
      document.getElementById('crmReviewFeedback').value = rev.parent_quote || rev.open_feedback || '';
    } else {
      document.getElementById('crmOrderModalTitle').textContent = '📦 Create New Order';
      document.getElementById('crmOrderRef').value = 'Auto-generated on save (HBL-YYYYMMDD-XXXX)';
      document.getElementById('crmOrderDate').value = todayIsoDate();
      document.getElementById('crmOrderStatus').value = 'confirmed';
      document.getElementById('crmExpectedDeliveryDate').value = '';
      document.getElementById('crmOrderNotes').value = '';

      ['crmCustomerPrefill', 'crmCustomerName', 'crmCustomerMobile', 'crmCustomerEmail',
       'crmDeliveryAddress', 'crmDeliveryCity', 'crmDeliveryState', 'crmDeliveryPincode',
       'crmChildName', 'crmChildAge', 'crmBookTheme', 'crmPersonalizationDetails',
       'crmCourierCompany', 'crmTrackingNumber', 'crmTrackingUrl', 'crmShipmentDate',
       'crmDeliveryDate', 'crmShippingNotes', 'crmReviewRating', 'crmReviewDate', 'crmReviewFeedback'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.value = '';
      });

      addOrderItemRow({ book_type: 'Activity Books', quantity: 1, unit_selling_price: 0 });

      ['crmSellingPrice', 'crmManufacturingCost', 'crmStationeryCost', 'crmPackagingCost',
       'crmShippingCollected', 'crmActualShippingCost', 'crmBeePointsAwarded'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.value = '0';
      });
      document.getElementById('crmTrafficSource').value = 'WhatsApp';
      document.getElementById('crmShippingProvider').value = 'manual';
      document.getElementById('crmShippingStatus').value = 'Not Shipped';

      if (bpHint) {
        bpHint.textContent = 'Points are credited once to the linked Bee Points customer when order status is eligible (e.g. Confirmed / Delivered).';
      }
    }

    onShippingProviderChange();
    recalcFinancials();
    admin().openModal('crmOrderModal');
  }

  async function saveOrder(e) {
    if (e && e.preventDefault) e.preventDefault();
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    var st = admin().getState ? admin().getState() : null;
    var errEl = document.getElementById('crmOrderError');
    if (errEl) errEl.style.display = 'none';

    function fail(msg) {
      if (errEl) {
        errEl.textContent = msg;
        errEl.style.display = 'block';
      }
      return;
    }

    if (!sb) return fail('Supabase client unavailable.');
    if (st && !st.schemaReady.crm) {
      return fail('Run supabase/migrations/20261218_order_crm.sql in Supabase SQL Editor before saving CRM orders.');
    }

    var custName = document.getElementById('crmCustomerName').value.trim();
    var mobile = document.getElementById('crmCustomerMobile').value.trim().replace(/\s+/g, '');
    var pincode = document.getElementById('crmDeliveryPincode').value.trim();
    var trackingUrl = document.getElementById('crmTrackingUrl').value.trim();

    if (!custName) return fail('Customer name is required.');
    if (mobile && !/^\d{10}$/.test(mobile)) return fail('Mobile number must be a valid 10-digit number.');
    if (pincode && !/^\d{6}$/.test(pincode)) return fail('PIN code must be 6 digits.');

    var urlCheck = shippingApi().validateTrackingUrl ? shippingApi().validateTrackingUrl(trackingUrl) : { valid: true, url: trackingUrl };
    if (!urlCheck.valid) return fail(urlCheck.error);

    var selling = parseFloat(document.getElementById('crmSellingPrice').value) || 0;
    var mfg = parseFloat(document.getElementById('crmManufacturingCost').value) || 0;
    var stat = parseFloat(document.getElementById('crmStationeryCost').value) || 0;
    var pack = parseFloat(document.getElementById('crmPackagingCost').value) || 0;
    var shipColl = parseFloat(document.getElementById('crmShippingCollected').value) || 0;
    var shipActual = parseFloat(document.getElementById('crmActualShippingCost').value) || 0;
    var pointsAwarded = parseInt(document.getElementById('crmBeePointsAwarded').value, 10) || 0;

    if (selling < 0 || mfg < 0 || stat < 0 || pack < 0 || shipColl < 0 || shipActual < 0 || pointsAwarded < 0) {
      return fail('Prices, costs, and Bee Points cannot be negative.');
    }

    var items = collectOrderItemRows();
    if (!items.length || !items[0].product_name) {
      return fail('At least one product / book name is required.');
    }

    var reviewFeedback = document.getElementById('crmReviewFeedback').value.trim();
    var reviewRating = document.getElementById('crmReviewRating').value;
    var reviewDate = document.getElementById('crmReviewDate').value;
    if (reviewRating && !reviewFeedback) {
      return fail('Please enter customer feedback text alongside the rating.');
    }

    var ordDateInput = document.getElementById('crmOrderDate').value || todayIsoDate();
    var prefillId = document.getElementById('crmCustomerPrefill').value || null;
    if (prefillId && st && Array.isArray(st.customers) && mobile) {
      var prefillCust = st.customers.find(function (c) { return c.id === prefillId; });
      if (prefillCust && prefillCust.mobile && prefillCust.mobile !== mobile) {
        prefillId = null;
      }
    }

    var orderPayload = {
      id: crmState.editOrderId || null,
      ordered_at: ordDateInput + 'T12:00:00+05:30',
      status: document.getElementById('crmOrderStatus').value,
      expected_delivery_date: document.getElementById('crmExpectedDeliveryDate').value || null,
      notes: document.getElementById('crmOrderNotes').value.trim() || null,
      customer_id: prefillId,
      customer_name: custName,
      customer_mobile: mobile || null,
      customer_email: document.getElementById('crmCustomerEmail').value.trim() || null,
      delivery_address: document.getElementById('crmDeliveryAddress').value.trim() || null,
      delivery_city: document.getElementById('crmDeliveryCity').value.trim() || null,
      delivery_state: document.getElementById('crmDeliveryState').value.trim() || null,
      delivery_pincode: pincode || null,
      child_name: document.getElementById('crmChildName').value.trim() || null,
      child_age: document.getElementById('crmChildAge').value.trim() || null,
      book_theme: document.getElementById('crmBookTheme').value.trim() || null,
      personalization_details: document.getElementById('crmPersonalizationDetails').value.trim() || null,
      selling_price: selling,
      manufacturing_cost: mfg,
      stationery_cost: stat,
      packaging_cost: pack,
      shipping_collected: shipColl,
      actual_shipping_cost: shipActual,
      points_earned: pointsAwarded,
      traffic_source: document.getElementById('crmTrafficSource').value || 'Direct'
    };

    var shippingPayload = {
      provider_code: document.getElementById('crmShippingProvider').value || 'manual',
      courier_company: document.getElementById('crmCourierCompany').value.trim() || null,
      tracking_number: document.getElementById('crmTrackingNumber').value.trim() || null,
      tracking_url: urlCheck.url || null,
      shipment_date: document.getElementById('crmShipmentDate').value || null,
      expected_delivery_date: document.getElementById('crmExpectedDeliveryDate').value || null,
      delivery_date: document.getElementById('crmDeliveryDate').value || null,
      shipping_status: document.getElementById('crmShippingStatus').value || 'Not Shipped',
      shipping_notes: document.getElementById('crmShippingNotes').value.trim() || null
    };

    var reviewPayload = reviewFeedback ? {
      rating: reviewRating ? Number(reviewRating) : 5,
      feedback: reviewFeedback,
      review_date: reviewDate ? (reviewDate + 'T12:00:00+05:30') : null
    } : null;

    var btn = document.getElementById('crmOrderSaveBtn');
    btn.disabled = true;
    btn.textContent = 'Saving...';

    try {
      var res = await sb.rpc('save_crm_order', {
        p_order: orderPayload,
        p_items: items,
        p_shipping: shippingPayload,
        p_review: reviewPayload
      });
      if (res.error) throw res.error;

      admin().closeModal('crmOrderModal');
      toast((crmState.editOrderId ? 'Order updated: ' : 'Order created: ') + (res.data && res.data.order_ref ? res.data.order_ref : ''), 'success');
      if (admin().refreshAll) await admin().refreshAll();
    } catch (err) {
      fail((err && err.message) || 'Failed to save order.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Order ✓';
    }
  }

  // ─── VIEW ORDER DETAIL MODAL ───
  async function openViewOrderModal(orderId) {
    var o = await fetchFreshOrder(orderId);
    if (!o) return;
    var fin = computeOrderFinancials(o);
    var ship = o.shipping || {};
    var stMeta = ORDER_STATUS_META[o.status] || { label: o.status, pill: 'gray' };
    var shStatus = ship.shipping_status || 'Not Shipped';
    var shPill = SHIPPING_STATUS_META[shStatus] || 'gray';

    var itemsHtml = (Array.isArray(o.items) && o.items.length ? o.items : [{
      book_type: o.book_type || o.product_category || 'Custom Order',
      product_name: o.product_name || 'Custom Order',
      pages_count: o.pages_count,
      quantity: o.quantity || 1,
      line_total: fin.sellingPrice,
      product_description: o.product_description
    }]).map(function (it) {
      return '<tr>' +
        '<td><strong>' + esc(it.product_name) + '</strong>' + (it.product_description ? '<div style="font-size:0.75rem;color:var(--hbl-muted);">' + esc(it.product_description) + '</div>' : '') + '</td>' +
        '<td><span class="hbl-pill amber">' + esc(it.book_type || '—') + '</span></td>' +
        '<td>' + (it.pages_count != null ? esc(it.pages_count) : '—') + '</td>' +
        '<td>' + fmtNum(it.quantity || 1) + '</td>' +
        '<td>' + fmtMoney(it.line_total != null ? it.line_total : fin.sellingPrice) + '</td>' +
        '</tr>';
    }).join('');

    var validUrl = shippingApi().validateTrackingUrl ? shippingApi().validateTrackingUrl(ship.tracking_url) : { valid: false };
    var trackLink = ship.tracking_number
      ? (ship.tracking_url && validUrl.valid
          ? '<a href="' + esc(validUrl.url) + '" target="_blank" rel="noopener noreferrer" style="color:var(--hbl-blue);font-weight:800;">' + esc(ship.tracking_number) + ' (Open Tracking ↗)</a>'
          : '<code>' + esc(ship.tracking_number) + '</code>')
      : '—';

    var histHtml = Array.isArray(o.status_history) && o.status_history.length
      ? o.status_history.map(function (h) {
          return '<li><strong>[' + esc(h.status_type) + ']</strong> ' +
            (h.old_status ? esc(h.old_status) + ' → ' : '') + '<strong>' + esc(h.new_status) + '</strong>' +
            (h.note ? ' — ' + esc(h.note) : '') +
            ' <span style="color:var(--hbl-muted);font-size:0.76rem;">(' + esc(fmtDateTime(h.changed_at)) + (h.changed_by ? ' · ' + esc(h.changed_by) : '') + ')</span></li>';
        }).join('')
      : '<li style="color:var(--hbl-muted);">No status updates recorded yet.</li>';

    var revHtml = o.review
      ? ('<div><strong>' + Number(o.review.overall_rating || 5).toFixed(1) + ' ★</strong> · ' + esc(fmtDate(o.review.created_at)) +
         '<div style="margin-top:4px;font-style:italic;">"' + esc(o.review.parent_quote || o.review.open_feedback) + '"</div></div>')
      : '<span style="color:var(--hbl-muted);">No review attached to this order yet.</span>';

    document.getElementById('crmOrderViewTitle').textContent = 'Order ' + o.order_ref;
    document.getElementById('crmOrderViewBody').innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:14px;">' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
      '<span class="hbl-pill ' + stMeta.pill + '">Order: ' + esc(stMeta.label) + '</span>' +
      '<span class="hbl-pill ' + shPill + '">Shipping: ' + esc(shStatus) + '</span>' +
      '<span class="hbl-pill blue">Source: ' + esc(o.traffic_source || 'Direct') + '</span>' +
      '</div>' +
      '<div style="display:flex;gap:8px;">' +
      '<button type="button" class="hbl-btn hbl-btn-sm" onclick="window.HBLAdmin.closeModal(\'crmOrderViewModal\');window.HBLOrderCRM.openQuickShippingModal(\'' + esc(o.id) + '\')">🚚 Update Shipping</button>' +
      '<button type="button" class="hbl-btn hbl-btn-sm hbl-btn-primary" onclick="window.HBLAdmin.closeModal(\'crmOrderViewModal\');window.HBLOrderCRM.openOrderModal(\'' + esc(o.id) + '\')">✏️ Edit Order</button>' +
      '</div></div>' +

      '<div class="hbl-detail-grid">' +
      '<div class="hbl-detail-card"><h4>Customer &amp; Delivery</h4>' +
      '<div><strong>Name:</strong> ' + esc(o.customer_name) + '</div>' +
      '<div><strong>Mobile:</strong> ' + esc(o.customer_mobile || '—') + '</div>' +
      '<div><strong>Email:</strong> ' + esc(o.customer_email || '—') + '</div>' +
      '<div><strong>Address:</strong> ' + esc([o.delivery_address, o.delivery_city, o.delivery_state, o.delivery_pincode].filter(Boolean).join(', ') || '—') + '</div>' +
      '</div>' +
      '<div class="hbl-detail-card"><h4>Child &amp; Personalisation</h4>' +
      '<div><strong>Child Name:</strong> ' + esc(o.child_name || '—') + '</div>' +
      '<div><strong>Child Age:</strong> ' + esc(o.child_age || '—') + '</div>' +
      '<div><strong>Book Theme:</strong> ' + esc(o.book_theme || '—') + '</div>' +
      '<div><strong>Details:</strong> ' + esc(o.personalization_details || '—') + '</div>' +
      '</div>' +
      '</div>' +

      '<div class="hbl-table-wrap" style="margin-bottom:14px;">' +
      '<table class="hbl-table"><thead><tr><th>Product / Book</th><th>Book Type</th><th>Pages</th><th>Qty</th><th>Price</th></tr></thead>' +
      '<tbody>' + itemsHtml + '</tbody></table></div>' +

      '<div class="hbl-detail-grid">' +
      '<div class="hbl-detail-card"><h4>Financial Breakdown</h4>' +
      '<div><strong>Selling Price:</strong> ' + fmtMoney(fin.sellingPrice) + '</div>' +
      '<div><strong>Shipping Collected:</strong> ' + fmtMoney(fin.shippingCollected) + (fin.shippingCollected === 0 ? ' (Free Shipping)' : '') + '</div>' +
      '<div><strong>Order Total:</strong> <strong>' + fmtMoney(fin.orderTotal) + '</strong></div>' +
      '<hr style="border:none;border-top:1px solid var(--hbl-border);margin:6px 0;">' +
      '<div><strong>Manufacturing:</strong> ' + fmtMoney(fin.manufacturingCost) + ' · <strong>Stationery:</strong> ' + fmtMoney(fin.stationeryCost) + '</div>' +
      '<div><strong>Packaging:</strong> ' + fmtMoney(fin.packagingCost) + ' · <strong>Actual Courier:</strong> ' + fmtMoney(fin.actualShippingCost) + '</div>' +
      '<div><strong>Net Profit:</strong> <strong style="color:' + (fin.netProfit >= 0 ? 'var(--hbl-green)' : 'var(--hbl-red)') + ';">' + fmtMoney(fin.netProfit) + ' (' + fin.marginPct.toFixed(1) + '%)</strong></div>' +
      '<div><strong>Bee Points Awarded:</strong> ' + fmtNum(o.points_earned || 0) + ' pts</div>' +
      '</div>' +
      '<div class="hbl-detail-card"><h4>Shipping &amp; Courier</h4>' +
      '<div><strong>Provider:</strong> ' + esc(ship.provider_code || 'manual') + '</div>' +
      '<div><strong>Courier:</strong> ' + esc(ship.courier_company || '—') + '</div>' +
      '<div><strong>Tracking:</strong> ' + trackLink + '</div>' +
      '<div><strong>Shipped:</strong> ' + esc(fmtDate(ship.shipment_date)) + ' · <strong>Expected:</strong> ' + esc(fmtDate(ship.expected_delivery_date || o.expected_delivery_date)) + '</div>' +
      '<div><strong>Delivered:</strong> ' + esc(fmtDate(ship.delivery_date)) + '</div>' +
      (ship.shipping_notes ? '<div><strong>Notes:</strong> ' + esc(ship.shipping_notes) + '</div>' : '') +
      '</div>' +
      '</div>' +

      '<div class="hbl-detail-card" style="margin-bottom:14px;"><h4>Customer Review &amp; Feedback</h4>' + revHtml + '</div>' +
      (o.notes ? '<div class="hbl-detail-card" style="margin-bottom:14px;"><h4>Order Notes</h4>' + esc(o.notes) + '</div>' : '') +
      '<div class="hbl-detail-card"><h4>Status History</h4><ul style="margin:0;padding-left:18px;">' + histHtml + '</ul></div>';

    admin().openModal('crmOrderViewModal');
  }

  // ─── QUICK STATUS & SHIPPING MODALS ───
  function openQuickStatusModal(orderId) {
    var o = crmState.orders.find(function (x) { return x.id === orderId; });
    if (!o) return;
    crmState.quickOrderId = orderId;
    document.getElementById('crmQuickStatusTitle').textContent = '🔄 Update Status — ' + o.order_ref;
    document.getElementById('crmQuickOrderStatusSelect').value = o.status || 'confirmed';
    document.getElementById('crmQuickOrderStatusNote').value = '';
    document.getElementById('crmQuickStatusError').style.display = 'none';
    admin().openModal('crmQuickStatusModal');
  }

  async function saveQuickStatus() {
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    var errEl = document.getElementById('crmQuickStatusError');
    errEl.style.display = 'none';
    if (!sb || !crmState.quickOrderId) return;

    var btn = document.getElementById('crmQuickStatusSaveBtn');
    btn.disabled = true;
    try {
      var res = await sb.rpc('update_crm_order_status', {
        p_order_id: crmState.quickOrderId,
        p_order_status: document.getElementById('crmQuickOrderStatusSelect').value,
        p_shipping_status: null,
        p_shipping_data: null,
        p_note: document.getElementById('crmQuickOrderStatusNote').value.trim() || null
      });
      if (res.error) throw res.error;
      admin().closeModal('crmQuickStatusModal');
      toast('Order status updated.', 'success');
      if (admin().refreshAll) await admin().refreshAll();
    } catch (err) {
      errEl.textContent = (err && err.message) || 'Failed to update status.';
      errEl.style.display = 'block';
    } finally {
      btn.disabled = false;
    }
  }

  function openQuickShippingModal(orderId) {
    var o = crmState.orders.find(function (x) { return x.id === orderId; });
    if (!o) return;
    var ship = o.shipping || {};
    crmState.quickOrderId = orderId;
    populateCourierFilterAndDatalist();

    document.getElementById('crmQuickShippingTitle').textContent = '🚚 Shipping — ' + o.order_ref;
    document.getElementById('crmQuickShipProvider').value = ship.provider_code || 'manual';
    document.getElementById('crmQuickShipCourier').value = ship.courier_company || '';
    document.getElementById('crmQuickShipTrackingNum').value = ship.tracking_number || '';
    document.getElementById('crmQuickShipStatus').value = ship.shipping_status || 'Not Shipped';
    document.getElementById('crmQuickShipTrackingUrl').value = ship.tracking_url || '';
    document.getElementById('crmQuickShipDate').value = toDateInputValue(ship.shipment_date);
    document.getElementById('crmQuickShipExpectedDate').value = toDateInputValue(ship.expected_delivery_date || o.expected_delivery_date);
    document.getElementById('crmQuickShipDeliveredDate').value = toDateInputValue(ship.delivery_date);
    document.getElementById('crmQuickShipNotes').value = ship.shipping_notes || '';
    document.getElementById('crmQuickShipError').style.display = 'none';
    admin().openModal('crmQuickShippingModal');
  }

  async function saveQuickShipping() {
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    var errEl = document.getElementById('crmQuickShipError');
    errEl.style.display = 'none';
    if (!sb || !crmState.quickOrderId) return;

    var rawUrl = document.getElementById('crmQuickShipTrackingUrl').value.trim();
    var urlCheck = shippingApi().validateTrackingUrl ? shippingApi().validateTrackingUrl(rawUrl) : { valid: true, url: rawUrl };
    if (!urlCheck.valid) {
      errEl.textContent = urlCheck.error;
      errEl.style.display = 'block';
      return;
    }

    var shStatus = document.getElementById('crmQuickShipStatus').value;
    var btn = document.getElementById('crmQuickShipSaveBtn');
    btn.disabled = true;
    try {
      var res = await sb.rpc('update_crm_order_status', {
        p_order_id: crmState.quickOrderId,
        p_order_status: null,
        p_shipping_status: shStatus,
        p_shipping_data: {
          provider_code: document.getElementById('crmQuickShipProvider').value || 'manual',
          courier_company: document.getElementById('crmQuickShipCourier').value.trim() || null,
          tracking_number: document.getElementById('crmQuickShipTrackingNum').value.trim() || null,
          tracking_url: urlCheck.url || null,
          shipment_date: document.getElementById('crmQuickShipDate').value || null,
          expected_delivery_date: document.getElementById('crmQuickShipExpectedDate').value || null,
          delivery_date: document.getElementById('crmQuickShipDeliveredDate').value || null,
          shipping_status: shStatus,
          shipping_notes: document.getElementById('crmQuickShipNotes').value.trim() || null
        },
        p_note: document.getElementById('crmQuickShipCourier').value.trim() || 'Shipping updated'
      });
      if (res.error) throw res.error;
      admin().closeModal('crmQuickShippingModal');
      toast('Shipping information saved.', 'success');
      if (admin().refreshAll) await admin().refreshAll();
    } catch (err) {
      errEl.textContent = (err && err.message) || 'Failed to save shipping details.';
      errEl.style.display = 'block';
    } finally {
      btn.disabled = false;
    }
  }

  async function checkProviderTracking() {
    var code = document.getElementById('crmQuickShipProvider').value || 'manual';
    var provider = shippingApi().getProvider ? shippingApi().getProvider(code) : null;
    if (!provider) return;
    try {
      var result = await provider.fetchTrackingStatus({
        tracking_number: document.getElementById('crmQuickShipTrackingNum').value.trim(),
        shipping_status: document.getElementById('crmQuickShipStatus').value
      });
      toast(result.message || 'Checked provider.', result.ok ? 'success' : 'info');
    } catch (err) {
      toast((err && err.message) || 'Provider check failed.', 'error');
    }
  }

  // ─── DELETE ORDER ───
  function openDeleteOrderModal(orderId) {
    var o = crmState.orders.find(function (x) { return x.id === orderId; });
    if (!o) return;
    crmState.deleteOrderId = orderId;
    document.getElementById('crmDeleteOrderRef').textContent = o.order_ref + ' (' + o.customer_name + ')';
    admin().openModal('crmDeleteOrderModal');
  }

  async function confirmDeleteOrder() {
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    if (!sb || !crmState.deleteOrderId) return;
    var btn = document.getElementById('crmDeleteOrderConfirmBtn');
    btn.disabled = true;
    try {
      var res = await sb.rpc('delete_crm_order', { p_order_id: crmState.deleteOrderId });
      if (res.error) throw res.error;
      admin().closeModal('crmDeleteOrderModal');
      toast('Order deleted.', 'success');
      if (admin().refreshAll) await admin().refreshAll();
    } catch (err) {
      toast('Delete failed: ' + ((err && err.message) || 'Unknown error'), 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // ─── CRM ANALYTICS (10 KPIs + 7 CHARTS, DB-SIDE UNBOUNDED) ───
  async function renderAnalytics() {
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    var st = admin().getState ? admin().getState() : null;
    var scope = (document.getElementById('crmAnalyticsScope') || {}).value || 'all';

    if (sb && st && st.schemaReady && st.schemaReady.crm) {
      var bounds = (scope === 'global' && admin().getDateBounds) ? admin().getDateBounds() : null;
      var f = (scope === 'filtered') ? getFilterParams() : {
        search: '', dateFrom: null, dateTo: null, status: 'all', bookType: 'all', source: 'all', courier: 'all'
      };
      try {
        var res = await sb.rpc('get_crm_analytics', {
          p_start: bounds ? bounds.startIso : null,
          p_end: bounds ? bounds.endIso : null,
          p_search: f.search,
          p_date_from: f.dateFrom,
          p_date_to: f.dateTo,
          p_status: f.status,
          p_book_type: f.bookType,
          p_source: f.source,
          p_courier: f.courier
        });
        if (!res.error && res.data) {
          renderAnalyticsFromServerPayload(res.data);
          return;
        }
      } catch (err) {
        console.warn('CRM analytics RPC warning:', err);
      }
    }

    renderAnalyticsLocalFallback();
  }

  function renderAnalyticsFromServerPayload(data) {
    var k = data.kpis || {};
    var totalRev = Number(k.total_revenue || 0);
    var totalProfit = Number(k.total_estimated_profit || 0);
    var activeCount = Number(k.total_orders || 0);

    var kpis = [
      { label: 'Total Orders (Excl. Cancelled)', icon: '📦', val: fmtNum(activeCount), foot: Number(k.cancelled_orders || 0) + ' cancelled excluded' },
      { label: 'Total Revenue', icon: '💰', val: fmtMoney(totalRev), foot: 'Selling + Shipping collected' },
      { label: 'Total Manufacturing Cost', icon: '🏭', val: fmtMoney(k.total_manufacturing_cost), foot: 'Stationery: ' + fmtMoney(k.total_stationery_cost) },
      { label: 'Total Packaging Cost', icon: '🎁', val: fmtMoney(k.total_packaging_cost), foot: 'Box, cards & wrapping' },
      { label: 'Total Shipping Expense', icon: '🚚', val: fmtMoney(k.total_shipping_expense), foot: 'Actual courier paid' },
      { label: 'Total Estimated Profit', icon: '📈', val: fmtMoney(totalProfit), foot: totalRev > 0 ? ((totalProfit / totalRev) * 100).toFixed(1) + '% margin' : '0% margin' },
      { label: 'Average Order Value', icon: '🧾', val: fmtMoney(k.average_order_value), foot: 'Across ' + fmtNum(activeCount) + ' active orders' },
      { label: 'Delivered Orders', icon: '✅', val: fmtNum(k.delivered_orders), foot: 'Completed deliveries' },
      { label: 'Pending Orders', icon: '⏳', val: fmtNum(k.pending_orders), foot: 'Pending / Confirmed / In Progress' },
      { label: 'Awaiting Shipment', icon: '📬', val: fmtNum(k.awaiting_shipment), foot: 'Not Shipped / Ready to Ship' }
    ];

    var kpiGrid = document.getElementById('crmAnalyticsKpiGrid');
    if (kpiGrid) {
      kpiGrid.innerHTML = kpis.map(function (c) {
        return '<div class="hbl-kpi-card">' +
          '<div class="hbl-kpi-top"><span class="hbl-kpi-label">' + esc(c.label) + '</span><span class="hbl-kpi-icon">' + c.icon + '</span></div>' +
          '<div class="hbl-kpi-value">' + esc(c.val) + '</div>' +
          '<div class="hbl-kpi-foot"><span>' + esc(c.foot) + '</span></div>' +
          '</div>';
      }).join('');
    }

    var dailySeries = Array.isArray(data.daily_series) ? data.daily_series : [];
    renderSvgTimeChart('crmRevenueChart', dailySeries, 'revenue', '#f4a227', 'No active order revenue in selected period.');
    renderSvgTimeChart('crmProfitChart', dailySeries, 'profit', '#1b5e36', 'No profit data in selected period.');

    var bookRows = (data.by_book_type || []).map(function (b) {
      return { label: b.label, value: Number(b.count || 0), rightText: fmtNum(b.count) + ' orders · ' + fmtMoney(b.revenue) };
    });
    renderSimpleBarList('crmBookTypeChart', bookRows, 'No orders by book type yet.');

    var srcRows = (data.by_source || []).map(function (s) {
      return { label: s.label, value: Number(s.count || 0), rightText: fmtNum(s.count) + ' orders · ' + fmtMoney(s.revenue) };
    });
    renderSimpleBarList('crmSourceChart', srcRows, 'No orders by marketing source yet.');

    var statusList = data.by_status || [];
    var statusTotal = Math.max(1, statusList.reduce(function (sum, x) { return sum + Number(x.count || 0); }, 0));
    var statusRows = statusList.map(function (s) {
      var lbl = (ORDER_STATUS_META[s.status] && ORDER_STATUS_META[s.status].label) || s.status || 'Unknown';
      var cnt = Number(s.count || 0);
      return { label: lbl, value: cnt, rightText: fmtNum(cnt) + ' (' + Math.round((cnt / statusTotal) * 100) + '%)' };
    });
    renderSimpleBarList('crmStatusChart', statusRows, 'No order status data yet.');

    var prodRows = (data.top_profitable_products || []).map(function (p) {
      var rev = Number(p.revenue || 0);
      var prof = Number(p.profit || 0);
      var margin = rev > 0 ? ((prof / rev) * 100).toFixed(0) + '%' : '0%';
      return {
        label: p.label,
        value: prof,
        color: prof >= 0 ? '#1b5e36' : '#b83227',
        rightText: fmtMoney(prof) + ' (' + margin + ' · ' + fmtNum(p.count) + ' ord)'
      };
    });
    renderSimpleBarList('crmProfitableProductsChart', prodRows, 'No product profit data yet.');

    var rep = data.customer_repeat_stats || {};
    var newCusts = Number(rep.new_customers || 0);
    var repCusts = Number(rep.repeat_customers || 0);
    var totalCusts = newCusts + repCusts;
    var repeatRows = totalCusts > 0 ? [
      { label: 'New Customers (1 order)', value: newCusts, color: '#1a569c', rightText: newCusts + ' (' + Math.round((newCusts / totalCusts) * 100) + '%) · ' + fmtMoney(rep.new_revenue) },
      { label: 'Repeat Customers (2+ orders)', value: repCusts, color: '#1b5e36', rightText: repCusts + ' (' + Math.round((repCusts / totalCusts) * 100) + '%) · ' + fmtMoney(rep.repeat_revenue) }
    ] : [];
    renderSimpleBarList('crmRepeatCustomersChart', repeatRows, 'No customer order data yet.');
  }

  function getAnalyticsScopedOrders() {
    var scope = (document.getElementById('crmAnalyticsScope') || {}).value || 'all';
    if (scope === 'filtered') return getFilteredOrders();
    if (scope === 'global' && admin().getDateBounds) {
      var bounds = admin().getDateBounds();
      var sMs = new Date(bounds.startIso).getTime();
      var eMs = new Date(bounds.endIso).getTime();
      return crmState.orders.filter(function (o) {
        var t = new Date(o.ordered_at || o.created_at).getTime();
        return t >= sMs && t < eMs;
      });
    }
    return crmState.orders.slice();
  }

  function renderSvgTimeChart(elId, points, valueKey, color, emptyMsg) {
    var box = document.getElementById(elId);
    if (!box) return;
    if (!points.length) {
      box.innerHTML = '<div class="hbl-empty">' + esc(emptyMsg) + '</div>';
      return;
    }

    var w = Math.max(460, points.length * 46);
    var h = 210;
    var padL = 56, padR = 18, padT = 18, padB = 34;
    var plotW = w - padL - padR;
    var plotH = h - padT - padB;

    var minY = 0;
    var maxY = 100;
    points.forEach(function (p) {
      var v = Number(p[valueKey] || 0);
      if (v < minY) minY = v;
      if (v > maxY) maxY = v;
    });
    if (maxY === minY) maxY = minY + 100;
    var span = maxY - minY;

    function ptX(i) {
      return points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
    }
    function ptY(val) {
      return padT + plotH - ((Number(val || 0) - minY) / span) * plotH;
    }

    var path = points.map(function (p, i) {
      return (i === 0 ? 'M' : 'L') + ptX(i).toFixed(1) + ',' + ptY(p[valueKey]).toFixed(1);
    }).join(' ');

    var dots = points.map(function (p, i) {
      var cx = ptX(i).toFixed(1);
      var cy = ptY(p[valueKey]).toFixed(1);
      return '<circle cx="' + cx + '" cy="' + cy + '" r="3.5" fill="' + color + '"><title>' +
        esc(p.day + ': ' + fmtMoney(p[valueKey])) + '</title></circle>';
    }).join('');

    var xLabels = points.map(function (p, i) {
      var step = points.length > 12 ? Math.ceil(points.length / 8) : 1;
      if (i % step !== 0 && i !== points.length - 1) return '';
      return '<text x="' + ptX(i).toFixed(1) + '" y="' + (h - 10) + '" text-anchor="middle" font-size="10" fill="#6e6258">' + esc(String(p.day).slice(5)) + '</text>';
    }).join('');

    var zeroY = ptY(0).toFixed(1);

    box.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" style="width:100%;min-width:420px;height:210px;display:block;">' +
      '<line x1="' + padL + '" y1="' + zeroY + '" x2="' + (w - padR) + '" y2="' + zeroY + '" stroke="#dfd1ba" stroke-dasharray="' + (minY < 0 ? '4,3' : 'none') + '"/>' +
      '<line x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (padT + plotH) + '" stroke="#eadfce"/>' +
      '<text x="' + (padL - 6) + '" y="' + (padT + 8) + '" text-anchor="end" font-size="10" fill="#6e6258">' + esc(fmtMoney(maxY)) + '</text>' +
      '<text x="' + (padL - 6) + '" y="' + (padT + plotH) + '" text-anchor="end" font-size="10" fill="#6e6258">' + esc(fmtMoney(minY)) + '</text>' +
      '<path d="' + path + '" fill="none" stroke="' + color + '" stroke-width="2.6"/>' +
      dots + xLabels + '</svg>';
  }

  function renderSimpleBarList(elId, rows, emptyText) {
    var el = document.getElementById(elId);
    if (!el) return;
    if (!rows.length) {
      el.innerHTML = '<div class="hbl-empty" style="padding:18px;">' + esc(emptyText) + '</div>';
      return;
    }
    var maxVal = Math.max(1, rows.reduce(function (m, r) { return Math.max(m, Math.abs(r.value)); }, 0));
    el.innerHTML = rows.map(function (r) {
      var pct = Math.max(0, Math.min(100, Math.round((Math.abs(r.value) / maxVal) * 100)));
      var fillStyle = r.color ? ('background:' + r.color + ';') : '';
      return '<div class="hbl-bar-row">' +
        '<div class="hbl-bar-meta"><span>' + esc(r.label) + '</span><span>' + esc(r.rightText) + '</span></div>' +
        '<div class="hbl-bar-track"><div class="hbl-bar-fill" style="width:' + pct + '%;' + fillStyle + '"></div></div>' +
        '</div>';
    }).join('');
  }

  function renderAnalyticsLocalFallback() {
    var scoped = getAnalyticsScopedOrders();
    var active = scoped.filter(function (o) { return o.status !== 'cancelled'; });
    var cancelledCount = scoped.length - active.length;

    var totalRevenue = 0;
    var totalMfg = 0;
    var totalStat = 0;
    var totalPack = 0;
    var totalShipExp = 0;
    var totalProfit = 0;
    var deliveredCount = 0;
    var pendingCount = 0;
    var awaitingShipCount = 0;

    var dailyMap = {};
    var bookTypeMap = {};
    var sourceMap = {};
    var statusMap = {};
    var productProfitMap = {};
    var customerOrderCounts = {};

    scoped.forEach(function (o) {
      var stLabel = (ORDER_STATUS_META[o.status] && ORDER_STATUS_META[o.status].label) || o.status || 'Unknown';
      statusMap[stLabel] = (statusMap[stLabel] || 0) + 1;
    });

    active.forEach(function (o) {
      var fin = computeOrderFinancials(o);
      totalRevenue += fin.orderTotal;
      totalMfg += fin.manufacturingCost;
      totalStat += fin.stationeryCost;
      totalPack += fin.packagingCost;
      totalShipExp += fin.actualShippingCost;
      totalProfit += fin.netProfit;

      if (o.status === 'delivered') deliveredCount++;
      if (o.status === 'pending' || o.status === 'confirmed' || o.status === 'in_progress' || o.status === 'ready_to_ship') pendingCount++;

      var shStatus = (o.shipping && o.shipping.shipping_status) || 'Not Shipped';
      if (o.status !== 'delivered' && o.status !== 'returned' && (shStatus === 'Not Shipped' || shStatus === 'Ready to Ship')) {
        awaitingShipCount++;
      }

      var day = toDateInputValue(o.ordered_at || o.created_at) || todayIsoDate();
      if (!dailyMap[day]) dailyMap[day] = { day: day, revenue: 0, profit: 0 };
      dailyMap[day].revenue += fin.orderTotal;
      dailyMap[day].profit += fin.netProfit;

      var bt = o.book_type || o.product_category || 'Custom Order';
      if (!bookTypeMap[bt]) bookTypeMap[bt] = { count: 0, revenue: 0 };
      bookTypeMap[bt].count += 1;
      bookTypeMap[bt].revenue += fin.orderTotal;

      var src = o.traffic_source || 'Direct';
      if (!sourceMap[src]) sourceMap[src] = { count: 0, revenue: 0 };
      sourceMap[src].count += 1;
      sourceMap[src].revenue += fin.orderTotal;

      var prodKey = o.product_name || bt;
      if (!productProfitMap[prodKey]) productProfitMap[prodKey] = { profit: 0, revenue: 0, count: 0 };
      productProfitMap[prodKey].profit += fin.netProfit;
      productProfitMap[prodKey].revenue += fin.orderTotal;
      productProfitMap[prodKey].count += 1;

      var custKey = o.customer_id || o.customer_mobile || ('name:' + String(o.customer_name || '').toLowerCase());
      if (!customerOrderCounts[custKey]) customerOrderCounts[custKey] = { orders: 0, revenue: 0 };
      customerOrderCounts[custKey].orders += 1;
      customerOrderCounts[custKey].revenue += fin.orderTotal;
    });

    var aov = active.length > 0 ? (totalRevenue / active.length) : 0;

    var kpis = [
      { label: 'Total Orders (Excl. Cancelled)', icon: '📦', val: fmtNum(active.length), foot: cancelledCount + ' cancelled excluded' },
      { label: 'Total Revenue', icon: '💰', val: fmtMoney(totalRevenue), foot: 'Selling + Shipping collected' },
      { label: 'Total Manufacturing Cost', icon: '🏭', val: fmtMoney(totalMfg), foot: 'Stationery: ' + fmtMoney(totalStat) },
      { label: 'Total Packaging Cost', icon: '🎁', val: fmtMoney(totalPack), foot: 'Box, cards & wrapping' },
      { label: 'Total Shipping Expense', icon: '🚚', val: fmtMoney(totalShipExp), foot: 'Actual courier paid' },
      { label: 'Total Estimated Profit', icon: '📈', val: fmtMoney(totalProfit), foot: totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) + '% margin' : '0% margin' },
      { label: 'Average Order Value', icon: '🧾', val: fmtMoney(aov), foot: 'Across ' + fmtNum(active.length) + ' active orders' },
      { label: 'Delivered Orders', icon: '✅', val: fmtNum(deliveredCount), foot: 'Completed deliveries' },
      { label: 'Pending Orders', icon: '⏳', val: fmtNum(pendingCount), foot: 'Pending / Confirmed / In Progress' },
      { label: 'Awaiting Shipment', icon: '📬', val: fmtNum(awaitingShipCount), foot: 'Not Shipped / Ready to Ship' }
    ];

    var kpiGrid = document.getElementById('crmAnalyticsKpiGrid');
    if (kpiGrid) {
      kpiGrid.innerHTML = kpis.map(function (k) {
        return '<div class="hbl-kpi-card">' +
          '<div class="hbl-kpi-top"><span class="hbl-kpi-label">' + esc(k.label) + '</span><span class="hbl-kpi-icon">' + k.icon + '</span></div>' +
          '<div class="hbl-kpi-value">' + esc(k.val) + '</div>' +
          '<div class="hbl-kpi-foot"><span>' + esc(k.foot) + '</span></div>' +
          '</div>';
      }).join('');
    }

    var dailySeries = Object.keys(dailyMap).sort().map(function (d) { return dailyMap[d]; });
    renderSvgTimeChart('crmRevenueChart', dailySeries, 'revenue', '#f4a227', 'No active order revenue in selected period.');
    renderSvgTimeChart('crmProfitChart', dailySeries, 'profit', '#1b5e36', 'No profit data in selected period.');

    var bookRows = Object.keys(bookTypeMap).map(function (k) {
      return { label: k, value: bookTypeMap[k].count, rightText: fmtNum(bookTypeMap[k].count) + ' orders · ' + fmtMoney(bookTypeMap[k].revenue) };
    }).sort(function (a, b) { return b.value - a.value; });
    renderSimpleBarList('crmBookTypeChart', bookRows, 'No orders by book type yet.');

    var srcRows = Object.keys(sourceMap).map(function (k) {
      return { label: k, value: sourceMap[k].count, rightText: fmtNum(sourceMap[k].count) + ' orders · ' + fmtMoney(sourceMap[k].revenue) };
    }).sort(function (a, b) { return b.value - a.value; });
    renderSimpleBarList('crmSourceChart', srcRows, 'No orders by marketing source yet.');

    var statusTotal = Math.max(1, scoped.length);
    var statusRows = Object.keys(statusMap).map(function (k) {
      var cnt = statusMap[k];
      return { label: k, value: cnt, rightText: fmtNum(cnt) + ' (' + Math.round((cnt / statusTotal) * 100) + '%)' };
    }).sort(function (a, b) { return b.value - a.value; });
    renderSimpleBarList('crmStatusChart', statusRows, 'No order status data yet.');

    var prodRows = Object.keys(productProfitMap).map(function (k) {
      var p = productProfitMap[k];
      var margin = p.revenue > 0 ? ((p.profit / p.revenue) * 100).toFixed(0) + '%' : '0%';
      return {
        label: k,
        value: p.profit,
        color: p.profit >= 0 ? '#1b5e36' : '#b83227',
        rightText: fmtMoney(p.profit) + ' (' + margin + ' · ' + p.count + ' ord)'
      };
    }).sort(function (a, b) { return b.value - a.value; }).slice(0, 7);
    renderSimpleBarList('crmProfitableProductsChart', prodRows, 'No product profit data yet.');

    // Repeat vs New Customers (comparing customers with >1 active order vs 1 active order)
    var repeatCusts = 0, newCusts = 0, repeatRev = 0, newRev = 0;
    Object.keys(customerOrderCounts).forEach(function (k) {
      var entry = customerOrderCounts[k];
      if (entry.orders > 1) {
        repeatCusts++;
        repeatRev += entry.revenue;
      } else {
        newCusts++;
        newRev += entry.revenue;
      }
    });
    var totalCusts = repeatCusts + newCusts;
    var repeatRows = totalCusts > 0 ? [
      { label: 'New Customers (1 order)', value: newCusts, color: '#1a569c', rightText: newCusts + ' (' + Math.round((newCusts / totalCusts) * 100) + '%) · ' + fmtMoney(newRev) },
      { label: 'Repeat Customers (2+ orders)', value: repeatCusts, color: '#1b5e36', rightText: repeatCusts + ' (' + Math.round((repeatCusts / totalCusts) * 100) + '%) · ' + fmtMoney(repeatRev) }
    ] : [];
    renderSimpleBarList('crmRepeatCustomersChart', repeatRows, 'No customer order data yet.');
  }

  // ─── CSV EXPORT (CHUNKED PAGINATION — NO 1,000-ROW LIMIT) ───
  async function exportOrdersCsv() {
    var safeCell = admin().safeCsvCell || function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var sb = admin().getSupabaseClient ? admin().getSupabaseClient() : null;
    var st = admin().getState ? admin().getState() : null;
    var list = [];

    if (sb && st && st.schemaReady && st.schemaReady.crm) {
      var f = getFilterParams();
      var offset = 0;
      var batchSize = 500;
      var totalExpected = Infinity;
      try {
        while (offset < totalExpected) {
          var res = await sb.rpc('get_crm_orders_page', {
            p_search: f.search,
            p_date_from: f.dateFrom,
            p_date_to: f.dateTo,
            p_status: f.status,
            p_book_type: f.bookType,
            p_source: f.source,
            p_courier: f.courier,
            p_limit: batchSize,
            p_offset: offset
          });
          if (res.error) throw res.error;
          var pageData = res.data || {};
          var rowsBatch = Array.isArray(pageData.rows) ? pageData.rows : [];
          totalExpected = Number(pageData.total || 0);
          list = list.concat(rowsBatch);
          if (rowsBatch.length < batchSize) break;
          offset += batchSize;
        }
      } catch (err) {
        toast('CSV export failed: ' + ((err && err.message) || 'Unknown error'), 'error');
        return;
      }
    } else {
      list = getFilteredOrders();
    }
    var headers = [
      'Order ID', 'Order Date', 'Order Status', 'Customer Name', 'Mobile', 'Email',
      'Delivery Address', 'City', 'State', 'PIN Code',
      'Child Name', 'Child Age', 'Book Theme', 'Personalisation Details',
      'Book Type', 'Product Name', 'Pages', 'Quantity',
      'Selling Price', 'Shipping Collected', 'Order Total',
      'Manufacturing Cost', 'Stationery Cost', 'Packaging Cost', 'Actual Shipping Cost', 'Net Profit',
      'Bee Points Awarded', 'Traffic Source',
      'Courier Company', 'Tracking Number', 'Tracking URL', 'Shipping Status',
      'Shipment Date', 'Expected Delivery Date', 'Delivery Date', 'Order Notes'
    ];

    var rows = list.map(function (o) {
      var fin = computeOrderFinancials(o);
      var ship = o.shipping || {};
      return [
        o.order_ref,
        toDateInputValue(o.ordered_at || o.created_at),
        o.status,
        o.customer_name,
        o.customer_mobile || '',
        o.customer_email || '',
        o.delivery_address || '',
        o.delivery_city || '',
        o.delivery_state || '',
        o.delivery_pincode || '',
        o.child_name || '',
        o.child_age || '',
        o.book_theme || '',
        o.personalization_details || '',
        o.book_type || o.product_category || '',
        o.product_name || '',
        o.pages_count != null ? o.pages_count : '',
        o.quantity || 1,
        fin.sellingPrice,
        fin.shippingCollected,
        fin.orderTotal,
        fin.manufacturingCost,
        fin.stationeryCost,
        fin.packagingCost,
        fin.actualShippingCost,
        fin.netProfit,
        o.points_earned || 0,
        o.traffic_source || 'Direct',
        ship.courier_company || '',
        ship.tracking_number || '',
        ship.tracking_url || '',
        ship.shipping_status || 'Not Shipped',
        toDateInputValue(ship.shipment_date),
        toDateInputValue(ship.expected_delivery_date || o.expected_delivery_date),
        toDateInputValue(ship.delivery_date),
        o.notes || ''
      ];
    });

    var csv = [headers.map(safeCell).join(',')].concat(rows.map(function (r) {
      return r.map(safeCell).join(',');
    })).join('\n');

    var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'honeybee-crm-orders-' + todayIsoDate() + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast('Exported ' + list.length + ' orders to CSV.', 'success');
  }

  // ─── EVENT BINDING ───
  function bindEvents() {
    if (crmState.eventsBound) return;
    crmState.eventsBound = true;

    [
      'crmOrderSearch',
      'crmDateFrom',
      'crmDateTo',
      'crmStatusFilter',
      'crmBookTypeFilter',
      'crmSourceFilter',
      'crmCourierFilter'
    ].forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      var isSearch = id === 'crmOrderSearch';
      el.addEventListener(isSearch ? 'input' : 'change', function () {
        if (crmState.searchTimer) clearTimeout(crmState.searchTimer);
        crmState.searchTimer = setTimeout(async function () {
          crmState.page = 0;
          await loadOrders();
          renderAll();
        }, isSearch ? 220 : 0);
      });
    });
  }

  global.HBLOrderCRM = {
    loadOrders: loadOrders,
    renderAll: renderAll,
    renderOrdersTable: renderOrdersTable,
    renderAnalytics: renderAnalytics,
    switchSubTab: switchSubTab,
    resetFilters: resetFilters,
    openOrderModal: openOrderModal,
    saveOrder: saveOrder,
    prefillCustomer: prefillCustomer,
    addOrderItemRow: addOrderItemRow,
    setFreeShipping: setFreeShipping,
    autoCalcBeePoints: autoCalcBeePoints,
    recalcFinancials: recalcFinancials,
    onShippingProviderChange: onShippingProviderChange,
    autoFillTrackingUrl: autoFillTrackingUrl,
    autoFillQuickTrackingUrl: autoFillQuickTrackingUrl,
    openViewOrderModal: openViewOrderModal,
    openQuickStatusModal: openQuickStatusModal,
    saveQuickStatus: saveQuickStatus,
    openQuickShippingModal: openQuickShippingModal,
    saveQuickShipping: saveQuickShipping,
    checkProviderTracking: checkProviderTracking,
    openDeleteOrderModal: openDeleteOrderModal,
    confirmDeleteOrder: confirmDeleteOrder,
    exportOrdersCsv: exportOrdersCsv,
    computeOrderFinancials: computeOrderFinancials,
    getFilteredOrders: getFilteredOrders
  };
})(window);
