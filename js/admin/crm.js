/* HoneyBee Learning Admin — CRM (/admin/crm) — Form-Order Era */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var state = { tab: 'customers', customers: [], orders: [], contacts: [], search: '' };

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = h === 'contacts' ? 'contacts' : 'customers';
    document.querySelectorAll('[data-crm-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-crm-tab') === state.tab);
    });
    document.getElementById('crmViewCustomers').style.display = state.tab === 'customers' ? 'block' : 'none';
    document.getElementById('crmViewContacts').style.display = state.tab === 'contacts' ? 'block' : 'none';
  }

  function buildContacts(orders) {
    var map = {};
    orders.forEach(function (o) {
      var key = String(o.customer_email || o.customer_phone).toLowerCase();
      if (!map[key]) {
        map[key] = {
          name: o.customer_name,
          email: o.customer_email,
          phone: o.customer_phone,
          orders: 0,
          spent: 0,
          lastOrder: o.created_at,
          source: o.traffic_source || 'Direct'
        };
      }
      map[key].orders += 1;
      if (o.order_status !== 'cancelled') map[key].spent += Number(o.total_amount || 0);
      if (o.created_at > map[key].lastOrder) map[key].lastOrder = o.created_at;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.lastOrder > a.lastOrder ? 1 : -1; });
  }

  async function loadAll() {
    var c = A.client();
    var [cRes, oRes] = await Promise.all([
      c.from('bee_points_customers').select('*').order('updated_at', { ascending: false }).limit(500),
      c.from('orders').select('order_number, customer_name, customer_email, customer_phone, total_amount, order_status, traffic_source, created_at').order('created_at', { ascending: false }).limit(500)
    ]);
    state.customers = cRes.data || [];
    state.orders = oRes.data || [];
    state.contacts = buildContacts(state.orders);
    renderStats();
    renderCustomers();
    renderContacts();
  }

  function renderStats() {
    var totalPts = state.customers.reduce(function (s, c) { return s + Number(c.points || 0); }, 0);
    document.getElementById('crmStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Directory Customers</div><div class="hba-kpi-val">' + A.fmtNum(state.customers.length) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Order Contacts</div><div class="hba-kpi-val">' + A.fmtNum(state.contacts.length) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Total Orders</div><div class="hba-kpi-val">' + A.fmtNum(state.orders.length) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Total Bee Points</div><div class="hba-kpi-val">' + A.fmtNum(totalPts) + '</div></div>';
  }

  function renderCustomers() {
    var q = state.search.toLowerCase().trim();
    var rows = state.customers.filter(function (c) {
      return !q || [c.name, c.mobile, c.email, c.city].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    document.getElementById('crmCustTable').innerHTML = rows.length
      ? '<table class="hba-table"><thead><tr><th>Customer</th><th>Phone</th><th>City</th><th>Orders</th><th>Bee Points</th><th>Action</th></tr></thead><tbody>' +
        rows.map(function (c) {
          return '<tr><td class="hba-cell-main">' + A.esc(c.name) + '<div class="hba-cell-sub">' + A.esc(c.email || '—') + '</div></td><td>' + A.esc(c.mobile) + '</td><td class="hba-cell-sub">' + A.esc(c.city || '—') + '</td><td>' + A.fmtNum(c.total_orders) + '</td><td><span class="hba-badge amber">' + A.fmtNum(c.points) + ' pts</span></td><td><button type="button" class="hba-btn hba-btn-sm" data-view-cust="' + A.esc(c.id) + '">History</button></td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No loyalty customers yet</strong>Add customers here or check Order Contacts for new form buyers.</div>';

    document.getElementById('crmCustTable').querySelectorAll('[data-view-cust]').forEach(function (b) {
      b.addEventListener('click', function () {
        var c = state.customers.find(function (x) { return x.id === b.getAttribute('data-view-cust'); });
        if (!c) return;
        var ords = state.orders.filter(function (o) {
          return o.customer_phone === c.mobile || (c.email && o.customer_email && o.customer_email.toLowerCase() === c.email.toLowerCase());
        });
        A.openDrawer({
          title: c.name,
          subtitle: c.mobile + (c.email ? ' · ' + c.email : ''),
          bodyHtml: '<dl class="hba-kv-grid"><div><dt>Bee Points</dt><dd><strong>' + A.fmtNum(c.points) + ' pts</strong></dd></div><div><dt>Total Spent</dt><dd><strong>' + A.fmtINR(c.total_spent) + '</strong></dd></div></dl>' +
            '<h3 style="margin:0 0 8px;font-size:0.9rem;">Orders (' + ords.length + ')</h3>' +
            (ords.length ? ords.map(function (o) {
              return '<div class="hba-list-row"><div><strong>' + A.esc(o.order_number) + '</strong><div class="hba-cell-sub">' + A.fmtDate(o.created_at) + '</div></div><div>' + A.statusBadge(o.order_status) + ' <strong>' + A.fmtINR(o.total_amount) + '</strong></div></div>';
            }).join('') : '<p class="hba-muted-sm">No new orders linked yet.</p>')
        });
      });
    });
  }

  function renderContacts() {
    var q = state.search.toLowerCase().trim();
    var rows = state.contacts.filter(function (c) {
      return !q || [c.name, c.phone, c.email, c.source].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    document.getElementById('crmContactsTable').innerHTML = rows.length
      ? '<table class="hba-table"><thead><tr><th>Customer</th><th>Phone</th><th>Orders</th><th>Order Value</th><th>Source</th><th>Last Order</th></tr></thead><tbody>' +
        rows.map(function (c) {
          return '<tr><td class="hba-cell-main">' + A.esc(c.name) + '<div class="hba-cell-sub">' + A.esc(c.email) + '</div></td><td>' + A.esc(c.phone) + '</td><td>' + c.orders + '</td><td><strong>' + A.fmtINR(c.spent) + '</strong></td><td>' + A.esc(c.source) + '</td><td class="hba-cell-sub">' + A.fmtDate(c.lastOrder) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No order contacts yet</strong>Customers who submit product orders appear here automatically.</div>';
  }

  function openAddCustomer() {
    A.openDrawer({
      title: 'Add Customer',
      subtitle: 'Add to the HoneyBee customer directory',
      bodyHtml: '<form id="ncForm" class="hba-form-grid">' +
        '<div class="hba-field"><label>Name *</label><input id="ncName" class="hba-input" required /></div>' +
        '<div class="hba-field"><label>Mobile (10 digits) *</label><input id="ncMob" class="hba-input" maxlength="10" required /></div>' +
        '<div class="hba-field"><label>Email</label><input type="email" id="ncEmail" class="hba-input" /></div>' +
        '<div class="hba-field"><label>City</label><input id="ncCity" class="hba-input" /></div>' +
        '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Customer</button></div>' +
      '</form>'
    });
    document.getElementById('ncForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var mob = document.getElementById('ncMob').value.replace(/[^0-9]/g, '');
      if (mob.length !== 10) { A.toast('Enter a 10-digit mobile number.', 'err'); return; }
      var res = await A.client().from('bee_points_customers').insert({
        name: document.getElementById('ncName').value.trim(),
        mobile: mob,
        email: document.getElementById('ncEmail').value.trim() || null,
        city: document.getElementById('ncCity').value.trim() || null
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast('Customer added', 'ok');
      loadAll();
    });
  }

  A.onReady(function () {
    document.querySelectorAll('[data-crm-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-crm-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    var s = document.getElementById('hbaTopSearch');
    if (s) s.addEventListener('input', A.debounce(function () { state.search = s.value; renderCustomers(); renderContacts(); }, 180));
    document.getElementById('crmAddCustBtn').addEventListener('click', openAddCustomer);
    document.getElementById('crmExportCustBtn').addEventListener('click', function () {
      A.csvExport('honeybee-customers.csv', ['Name', 'Phone', 'Email', 'City', 'Points', 'Orders', 'Spent'],
        state.customers.map(function (c) { return [c.name, c.mobile, c.email, c.city, c.points, c.total_orders, c.total_spent]; }));
    });
    document.getElementById('crmExportContactsBtn').addEventListener('click', function () {
      A.csvExport('honeybee-order-contacts.csv', ['Name', 'Email', 'Phone', 'Orders', 'Value', 'Source', 'Last Order'],
        state.contacts.map(function (c) { return [c.name, c.email, c.phone, c.orders, c.spent, c.source, c.lastOrder]; }));
    });
    loadAll();
  });
})(window);
