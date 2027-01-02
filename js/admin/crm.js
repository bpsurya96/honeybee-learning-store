/* HoneyBee Learning Admin — CRM, CLV, Segmentation & Enquiries (/admin/crm) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var DEFAULT_RULES = { high_value_min_spend: 1500, repeat_min_orders: 2, inactive_days: 90, new_days: 30 };
  var ENQ_STATUSES = [
    ['new', 'New'],
    ['contacted', 'Contacted'],
    ['interested', 'Interested'],
    ['follow_up', 'Follow-up Required'],
    ['converted', 'Converted'],
    ['lost', 'Lost']
  ];
  var state = {
    tab: 'customers',
    customers: [],
    authProfiles: [],
    orders: [],
    enquiries: [],
    followups: [],
    contacts: [],
    profiles: [],
    rules: DEFAULT_RULES,
    enqStatus: 'all',
    search: '',
    errors: { customers: '', authProfiles: '', orders: '', enquiries: '', followups: '', rules: '' }
  };
  var _inFlight = { load: false, editProfile: false, rules: false, enquiry: false, followup: false, addCustomer: false };
  var _fuDoneInFlight = {};

  function normalizeMobile(raw) {
    var digits = String(raw || '').replace(/[^0-9]/g, '');
    if (digits.length === 12 && digits.indexOf('91') === 0) return digits.slice(2);
    return digits;
  }

  function bindRetry(el) {
    if (!el) return;
    el.querySelectorAll('[data-crm-retry]').forEach(function (b) {
      b.onclick = function () { loadAll(); };
    });
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    var allowed = ['customers', 'segments', 'enquiries', 'followups', 'contacts'];
    state.tab = allowed.indexOf(h) !== -1 ? h : 'customers';
    document.querySelectorAll('[data-crm-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-crm-tab') === state.tab);
    });
    document.getElementById('crmViewCustomers').style.display = state.tab === 'customers' ? 'block' : 'none';
    document.getElementById('crmViewSegments').style.display = state.tab === 'segments' ? 'block' : 'none';
    document.getElementById('crmViewEnquiries').style.display = state.tab === 'enquiries' ? 'block' : 'none';
    document.getElementById('crmViewFollowups').style.display = state.tab === 'followups' ? 'block' : 'none';
    document.getElementById('crmViewContacts').style.display = state.tab === 'contacts' ? 'block' : 'none';
  }

  function isCountedOrder(o) {
    return o && ['cancelled', 'refunded'].indexOf(String(o.order_status || '').toLowerCase()) === -1;
  }

  function buildProfiles(customers, authProfiles, orders, rules) {
    var byKey = {};
    var ensure = function (key, seed) {
      if (!byKey[key]) {
        byKey[key] = {
          key: key,
          id: seed.id || null,
          authUserId: seed.authUserId || null,
          name: seed.name || 'Customer',
          email: seed.email || '',
          authEmail: seed.authEmail || '',
          phone: seed.phone || '',
          address: seed.address || '',
          profileMobile: seed.profileMobile || '',
          profileMobileUpdatedAt: seed.profileMobileUpdatedAt || null,
          city: seed.city || '',
          points: Number(seed.points || 0),
          notes: seed.notes || '',
          registeredAt: seed.created_at || null,
          lastSignInAt: seed.last_sign_in_at || null,
          orderCount: 0,
          clv: 0,
          firstOrder: null,
          lastOrder: null,
          source: seed.source || 'Direct',
          categories: {},
          orders: []
        };
      }
      return byKey[key];
    };

    // 1. Seed signed-in Google accounts (so all orders under one auth_user_id stay unified!)
    (authProfiles || []).forEach(function (ap) {
      if (!ap || !ap.auth_user_id) return;
      var k = 'uid:' + ap.auth_user_id;
      ensure(k, {
        authUserId: ap.auth_user_id,
        name: ap.full_name || (ap.email ? ap.email.split('@')[0] : 'Customer'),
        email: ap.email || '',
        authEmail: ap.auth_email || ap.email || '',
        phone: ap.mobile || '',
        address: ap.address || '',
        profileMobile: ap.mobile || '',
        profileMobileUpdatedAt: ap.mobile_updated_at || null,
        created_at: ap.created_at || null,
        last_sign_in_at: ap.last_sign_in_at || null
      });
    });

    // 2. Merge Bee Points customer directory records
    customers.forEach(function (c) {
      var matchKey = null;
      if (c.auth_user_id && byKey['uid:' + c.auth_user_id]) {
        matchKey = 'uid:' + c.auth_user_id;
      } else {
        matchKey = Object.keys(byKey).find(function (k) {
          var p = byKey[k];
          return (c.email && p.email && p.email.toLowerCase() === c.email.toLowerCase()) ||
            (c.mobile && p.phone && p.phone === c.mobile);
        });
      }
      var k = matchKey || (c.auth_user_id ? ('uid:' + c.auth_user_id) : String(c.mobile || c.email || c.id).toLowerCase());
      var p = ensure(k, {
        id: c.id,
        authUserId: c.auth_user_id || null,
        name: c.name,
        email: c.email || '',
        phone: c.mobile || '',
        city: c.city || '',
        points: c.points,
        notes: c.notes,
        created_at: c.created_at
      });
      if (!p.id) p.id = c.id;
      if (!p.authUserId && c.auth_user_id) p.authUserId = c.auth_user_id;
      if (!p.phone && c.mobile) p.phone = c.mobile;
      if (!p.city && c.city) p.city = c.city;
      if (!p.notes && c.notes) p.notes = c.notes;
      p.points = Number(c.points || p.points || 0);
    });

    // 3. Attach orders — ALWAYS match signed-in user_id first so different delivery
    //    names/phones under the same Google account NEVER create duplicate customers!
    orders.forEach(function (o) {
      var match = null;
      if (o.user_id) {
        if (byKey['uid:' + o.user_id]) {
          match = 'uid:' + o.user_id;
        } else {
          match = Object.keys(byKey).find(function (k) { return byKey[k].authUserId === o.user_id; }) || ('uid:' + o.user_id);
        }
      } else {
        var oEm = String(o.customer_email || '').trim().toLowerCase();
        match = Object.keys(byKey).find(function (k) {
          var p = byKey[k];
          return (oEm && p.authEmail && p.authEmail.toLowerCase() === oEm) ||
            (oEm && p.email && p.email.toLowerCase() === oEm) ||
            (o.customer_phone && p.phone && p.phone === o.customer_phone);
        });
      }
      var key = match || String(o.customer_phone || o.customer_email || o.order_number).toLowerCase();
      var p = ensure(key, {
        authUserId: o.user_id || null,
        name: o.customer_name,
        email: o.customer_email || '',
        phone: o.customer_phone || '',
        created_at: o.created_at,
        source: o.traffic_source || 'Direct'
      });
      if (!p.authUserId && o.user_id) p.authUserId = o.user_id;
      if (!p.phone && o.customer_phone) p.phone = o.customer_phone;
      if (!p.email && o.customer_email) p.email = o.customer_email;
      p.orders.push(o);
      if (!p.source && o.traffic_source) p.source = o.traffic_source;
      if (isCountedOrder(o)) {
        p.orderCount += 1;
        p.clv += Number(o.total_amount || 0);
        if (!p.firstOrder || o.created_at < p.firstOrder) p.firstOrder = o.created_at;
        if (!p.lastOrder || o.created_at > p.lastOrder) p.lastOrder = o.created_at;
        (o.order_items || []).forEach(function (it) {
          var cat = it.item_kind || 'other';
          p.categories[cat] = (p.categories[cat] || 0) + Number(it.quantity || 1);
        });
      }
    });

    var nowMs = Date.now();
    return Object.keys(byKey).map(function (k) {
      var p = byKey[k];
      p.aov = p.orderCount > 0 ? Math.round(p.clv / p.orderCount) : 0;
      p.topCategories = Object.keys(p.categories).sort(function (a, b) { return p.categories[b] - p.categories[a]; }).slice(0, 2);
      var daysSinceLast = p.lastOrder ? Math.floor((nowMs - new Date(p.lastOrder).getTime()) / 86400000) : null;
      var segments = [];
      if (p.orderCount === 0) segments.push('Potential');
      else {
        if (daysSinceLast !== null && daysSinceLast <= Number(rules.new_days || 30) && p.orderCount === 1) segments.push('New');
        if (p.orderCount >= Number(rules.repeat_min_orders || 2)) segments.push('Repeat');
        if (p.clv >= Number(rules.high_value_min_spend || 1500)) segments.push('High-Value');
        if (daysSinceLast !== null && daysSinceLast >= Number(rules.inactive_days || 90)) segments.push('Inactive');
        if (!segments.length) segments.push('New');
      }
      p.segments = segments;
      return p;
    }).sort(function (a, b) { return b.clv - a.clv; });
  }

  function buildContacts(orders, authProfiles) {
    var authEmailSet = {};
    (authProfiles || []).forEach(function (ap) {
      if (ap && ap.auth_email) authEmailSet[String(ap.auth_email).trim().toLowerCase()] = true;
      if (ap && ap.email) authEmailSet[String(ap.email).trim().toLowerCase()] = true;
    });
    var map = {};
    orders.forEach(function (o) {
      var oEm = String(o.customer_email || '').trim().toLowerCase();
      var key = o.user_id ? ('uid:' + o.user_id) : (oEm || String(o.customer_phone || '').toLowerCase());
      if (!map[key]) {
        map[key] = { name: o.customer_name, email: o.customer_email, phone: o.customer_phone, signedIn: Boolean(o.user_id || (oEm && authEmailSet[oEm])), orders: 0, spent: 0, lastOrder: o.created_at, source: o.traffic_source || 'Direct' };
      }
      map[key].orders += 1;
      if (isCountedOrder(o)) map[key].spent += Number(o.total_amount || 0);
      if (o.created_at > map[key].lastOrder) map[key].lastOrder = o.created_at;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.lastOrder > a.lastOrder ? 1 : -1; });
  }

  async function loadAll() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    try {
      var c = A.client();
      var [cRes, oRes, eRes, fRes, rRes, apRes] = await Promise.all([
        c.from('bee_points_customers').select('*').order('updated_at', { ascending: false }).limit(500),
        c.from('orders').select('order_number, user_id, customer_name, customer_email, customer_phone, customer_notes, total_amount, order_status, payment_status, traffic_source, created_at, order_items(item_kind, quantity)').order('created_at', { ascending: false }).limit(800),
        c.from('customer_enquiries').select('*').order('created_at', { ascending: false }).limit(500),
        c.from('enquiry_followups').select('*').order('followup_at', { ascending: true }).limit(500),
        c.from('store_settings').select('value_json').eq('key', 'crm_segmentation_rules').maybeSingle(),
        c.rpc('admin_list_customer_profiles').then(function (r) { return r; }, function (err) { return { data: [], error: err || { message: 'Profile directory unavailable' } }; })
      ]);
      state.errors.customers = cRes.error ? (cRes.error.message || 'Unknown error') : '';
      state.errors.authProfiles = apRes.error ? (apRes.error.message || 'Unknown error') : '';
      state.errors.orders = oRes.error ? (oRes.error.message || 'Unknown error') : '';
      state.errors.enquiries = eRes.error ? (eRes.error.message || 'Unknown error') : '';
      state.errors.followups = fRes.error ? (fRes.error.message || 'Unknown error') : '';
      state.errors.rules = rRes.error ? (rRes.error.message || 'Unknown error') : '';

      state.customers = (!cRes.error && Array.isArray(cRes.data)) ? cRes.data : [];
      state.authProfiles = (!apRes.error && Array.isArray(apRes.data)) ? apRes.data : [];
      if (oRes.error) {
        A.toast('Could not load orders for CRM: ' + (oRes.error.message || 'unknown error'), 'err');
      }
      state.orders = (!oRes.error && Array.isArray(oRes.data)) ? oRes.data : [];
      state.enquiries = (!eRes.error && Array.isArray(eRes.data)) ? eRes.data : [];
      state.followups = (!fRes.error && Array.isArray(fRes.data)) ? fRes.data : [];
      state.rules = Object.assign({}, DEFAULT_RULES, (!rRes.error && rRes.data && rRes.data.value_json) || {});
      state.contacts = buildContacts(state.orders, state.authProfiles);
      state.profiles = buildProfiles(state.customers, state.authProfiles, state.orders, state.rules);

      renderStats();
      renderCustomers();
      renderSegments();
      renderEnquiries();
      renderFollowups();
      renderContacts();
      if (!oRes.error) A.warnIfTruncated('crmStats', state.orders.length, 800, 'CRM orders');
      if (!cRes.error) A.warnIfTruncated('crmStats', state.customers.length, 500, 'loyalty profiles');
      if (!eRes.error) A.warnIfTruncated('crmStats', state.enquiries.length, 500, 'enquiries');
      if (!fRes.error) A.warnIfTruncated('crmStats', state.followups.length, 500, 'follow-ups');
    } finally {
      _inFlight.load = false;
    }
  }

  function renderStats() {
    var profErr = Boolean(state.errors.customers || state.errors.authProfiles || state.errors.orders);
    var ordErr = Boolean(state.errors.orders);
    var enqErr = Boolean(state.errors.enquiries);
    var fuErr = Boolean(state.errors.followups);
    var totalClv = state.profiles.reduce(function (s, p) { return s + p.clv; }, 0);
    var openEnq = state.enquiries.filter(function (e) { return ['converted', 'lost'].indexOf(e.status) === -1; }).length;
    var pendingFollow = state.followups.filter(function (f) { return f.status === 'scheduled'; }).length;
    var repeatCnt = state.profiles.filter(function (p) { return p.segments.indexOf('Repeat') !== -1; }).length;
    document.getElementById('crmStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Profiles</div><div class="hba-kpi-val">' + (profErr ? '—' : A.fmtNum(state.profiles.length)) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Total CLV</div><div class="hba-kpi-val">' + (ordErr ? '—' : A.fmtINR(totalClv)) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Repeat Customers</div><div class="hba-kpi-val">' + (ordErr ? '—' : A.fmtNum(repeatCnt)) + '</div></div>' +
      '<div class="hba-kpi ' + (!enqErr && openEnq > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">Open Enquiries</div><div class="hba-kpi-val">' + (enqErr ? '—' : A.fmtNum(openEnq)) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Scheduled Follow-ups</div><div class="hba-kpi-val">' + (fuErr ? '—' : A.fmtNum(pendingFollow)) + '</div></div>';
  }

  function renderCustomers() {
    var q = state.search.toLowerCase().trim();
    var rows = state.profiles.filter(function (p) {
      return !q || [p.name, p.phone, p.email, p.city, p.source, p.segments.join(' ')].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    var errParts = [];
    if (state.errors.authProfiles) errParts.push('registered accounts (' + state.errors.authProfiles + ')');
    if (state.errors.customers) errParts.push('Bee Points directory (' + state.errors.customers + ')');
    if (state.errors.orders) errParts.push('orders (' + state.errors.orders + ')');
    var errBanner = errParts.length
      ? '<div class="hba-alert warn" style="margin:12px 16px;">Some CRM customer data failed to load: ' + A.esc(errParts.join('; ')) + ' <button type="button" class="hba-btn hba-btn-sm" data-crm-retry style="margin-left:8px;">Retry</button></div>'
      : '';
    var custWrap = document.getElementById('crmCustTable');
    custWrap.innerHTML = errBanner + (rows.length
      ? '<table class="hba-table"><thead><tr><th>Customer</th><th>Segments</th><th>Orders</th><th>CLV / AOV</th><th>Source</th><th>Last Order</th><th>Action</th></tr></thead><tbody>' +
        rows.map(function (p) {
          var segBadges = p.segments.map(function (sg) {
            var cls = sg === 'High-Value' ? 'amber' : (sg === 'Repeat' ? 'green' : (sg === 'Inactive' ? 'red' : 'blue'));
            return '<span class="hba-badge ' + cls + '">' + A.esc(sg) + '</span>';
          }).join(' ');
          var acctBadge = p.authUserId
            ? ' <span class="hba-badge green" title="Signed-in Google account">Google</span>'
            : ' <span class="hba-badge" title="Guest / directory record">Guest</span>';
          return '<tr><td class="hba-cell-main">' + A.esc(p.name) + acctBadge + '<div class="hba-cell-sub">' + A.esc(p.profileMobile || p.phone || '—') + (p.email ? ' · ' + A.esc(p.email) : '') + '</div></td><td>' + segBadges + '</td><td>' + p.orderCount + '</td><td><strong>' + A.fmtINR(p.clv) + '</strong><div class="hba-cell-sub">AOV: ' + A.fmtINR(p.aov) + '</div></td><td>' + A.esc(p.source) + '</td><td class="hba-cell-sub">' + (p.lastOrder ? A.fmtDate(p.lastOrder) : '—') + '</td><td><button type="button" class="hba-btn hba-btn-sm" data-view-prof="' + A.esc(p.key) + '">Profile / Edit</button></td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No matching customer profiles</strong></div>');
    bindRetry(custWrap);

    document.getElementById('crmCustTable').querySelectorAll('[data-view-prof]').forEach(function (b) {
      b.onclick = function () {
        var p = state.profiles.find(function (x) { return x.key === b.getAttribute('data-view-prof'); });
        if (!p) return;
        var canEditProfile = Boolean(p.authUserId || p.id);
        var editHtml = canEditProfile
          ? '<hr style="margin:16px 0;border:none;border-top:1px solid var(--border);"/>' +
            '<h3 style="margin:0 0 8px;font-size:0.9rem;">Admin Edit Customer Profile</h3>' +
            '<p class="hba-muted-sm" style="margin:0 0 10px;">Admin edits bypass the customer 30-day mobile change limit.</p>' +
            '<form id="crmEditProfForm" class="hba-form-grid" style="margin-bottom:16px;">' +
              '<div class="hba-field"><label>Customer Name</label><input id="cepName" class="hba-input" value="' + A.esc(p.name) + '" /></div>' +
              '<div class="hba-field"><label>Registered Mobile (10 digits)</label><input id="cepMobile" class="hba-input" maxlength="10" inputmode="numeric" value="' + A.esc(p.profileMobile || p.phone || '') + '" placeholder="10-digit mobile" /></div>' +
              (p.id ? '<div class="hba-field"><label>City</label><input id="cepCity" class="hba-input" value="' + A.esc(p.city || '') + '" /></div>' : '') +
              '<div class="hba-field hba-form-full"><label>Contact Email <span class="hba-muted-sm" style="font-weight:400;">(does not change Google login email)</span></label><input id="cepEmail" type="email" class="hba-input" value="' + A.esc(p.email || '') + '" /></div>' +
              (p.authUserId ? '<div class="hba-field hba-form-full"><label>Billing / Delivery Address</label><textarea id="cepAddress" class="hba-textarea" style="min-height:68px;" placeholder="House/Flat, Street, Area, City, State & Pincode">' + A.esc(p.address || '') + '</textarea></div>' : '<div class="hba-field hba-form-full"><p class="hba-muted-sm" style="margin:0;">Saved profile address is available once the customer signs in with Google.</p></div>') +
              '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey hba-btn-sm">Save Profile Changes</button></div>' +
            '</form>'
          : '';
        A.openDrawer({
          title: p.name,
          subtitle: (p.authUserId ? 'Signed-in Google Account · ' : '') + (p.profileMobile || p.phone || '—') + (p.email ? ' · ' + p.email : ''),
          bodyHtml:
            '<dl class="hba-kv-grid">' +
              '<div><dt>Account Type</dt><dd>' + (p.authUserId ? '<span class="hba-badge green">Signed-in Google User</span>' : '<span class="hba-badge">Guest / Directory</span>') + '</dd></div>' +
              '<div><dt>Registered Mobile</dt><dd><strong>' + A.esc(p.profileMobile || p.phone || 'Not set') + '</strong>' + (p.profileMobileUpdatedAt ? '<div class="hba-cell-sub">Updated ' + A.fmtDate(p.profileMobileUpdatedAt) + '</div>' : '') + '</dd></div>' +
              '<div><dt>Lifetime Value (CLV)</dt><dd><strong>' + A.fmtINR(p.clv) + '</strong></dd></div>' +
              '<div><dt>Average Order Value</dt><dd><strong>' + A.fmtINR(p.aov) + '</strong></dd></div>' +
              '<div><dt>First / Last Order</dt><dd>' + (p.firstOrder ? A.fmtDate(p.firstOrder) : '—') + ' → ' + (p.lastOrder ? A.fmtDate(p.lastOrder) : '—') + '</dd></div>' +
              '<div><dt>Preferred Categories</dt><dd>' + A.esc(p.topCategories.join(', ').replace(/_/g, ' ') || '—') + '</dd></div>' +
              '<div><dt>Bee Points</dt><dd>' + A.fmtNum(p.points) + ' pts</dd></div>' +
              '<div><dt>Acquisition Source</dt><dd>' + A.esc(p.source) + '</dd></div>' +
              (p.address ? '<div style="grid-column:1 / -1;"><dt>Billing / Delivery Address</dt><dd style="white-space:pre-line;">' + A.esc(p.address) + '</dd></div>' : '') +
            '</dl>' +
            editHtml +
            '<h3 style="margin:0 0 8px;font-size:0.9rem;">Orders (' + p.orders.length + ')</h3>' +
            (p.orders.length ? p.orders.map(function (o) {
              return '<div class="hba-list-row"><div><strong>' + A.esc(o.order_number) + '</strong>' +
                '<div class="hba-cell-sub">' + A.fmtDate(o.created_at) + ' · Delivered to: <strong>' + A.esc(o.customer_name || '—') + '</strong> · ' + A.esc(o.customer_phone || '—') + '</div>' +
                '</div><div>' + A.statusBadge(o.order_status) + ' <strong>' + A.fmtINR(o.total_amount) + '</strong></div></div>';
            }).join('') : '<p class="hba-muted-sm">No orders yet.</p>')
        });
        var editForm = document.getElementById('crmEditProfForm');
        if (editForm) {
          editForm.onsubmit = async function (ev) {
            ev.preventDefault();
            if (_inFlight.editProfile) return;
            var mob = normalizeMobile(document.getElementById('cepMobile').value);
            var nameEl = document.getElementById('cepName');
            var newName = nameEl ? (nameEl.value || '').trim() : p.name;
            var emailEl = document.getElementById('cepEmail');
            var newEmail = emailEl ? (emailEl.value || '').trim().toLowerCase() : (p.email || '');
            var addrEl = document.getElementById('cepAddress');
            var newAddr = addrEl ? (addrEl.value || '').trim() : (p.address || '');
            if (mob && mob.length !== 10) { A.toast('Enter a valid 10-digit mobile number (or leave blank).', 'err'); return; }
            if (newEmail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(newEmail)) { A.toast('Enter a valid contact email address.', 'err'); return; }
            if (!p.authUserId && p.id && !newName) { A.toast('Customer name is required.', 'err'); return; }
            var btn = ev.currentTarget.querySelector('button[type="submit"]');
            _inFlight.editProfile = true;
            if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
            try {
              var hadError = false;
              if (p.authUserId) {
                var pr = await A.client().rpc('admin_update_customer_profile', {
                  p_auth_user_id: p.authUserId,
                  p_mobile: mob || null,
                  p_email: newEmail,
                  p_full_name: newName,
                  p_address: newAddr
                });
                if (pr.error) { A.toast(pr.error.message || 'Could not update registered profile.', 'err'); hadError = true; }
              }
              if (p.id && !hadError) {
                var patch = {
                  name: newName || p.name,
                  city: (document.getElementById('cepCity').value || '').trim() || null,
                  email: newEmail || null
                };
                if (mob) patch.mobile = mob;
                var cr = await A.client().from('bee_points_customers').update(patch).eq('id', p.id);
                if (cr.error) { A.toast(cr.error.message || 'Could not update Bee Points customer.', 'err'); hadError = true; }
              }
              if (!hadError) {
                A.toast('Customer profile updated!', 'ok');
                A.closeDrawer();
                loadAll();
              }
            } finally {
              _inFlight.editProfile = false;
              if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Profile Changes'; }
            }
          };
        }
      };
    });
  }

  function renderSegments() {
    var segNames = ['New', 'Repeat', 'High-Value', 'Potential', 'Inactive'];
    var errParts = [];
    if (state.errors.orders) errParts.push('orders (' + state.errors.orders + ')');
    if (state.errors.rules) errParts.push('segmentation rules (' + state.errors.rules + ')');
    var errBanner = errParts.length
      ? '<div class="hba-alert warn" style="margin-bottom:12px;">Segmentation data may be incomplete: ' + A.esc(errParts.join('; ')) + ' <button type="button" class="hba-btn hba-btn-sm" data-crm-retry style="margin-left:8px;">Retry</button></div>'
      : '';
    var segBody = document.getElementById('crmSegmentsBody');
    segBody.innerHTML = errBanner +
      '<div class="hba-kpi-grid" style="margin-bottom:14px;">' +
      segNames.map(function (name) {
        var list = state.profiles.filter(function (p) { return p.segments.indexOf(name) !== -1; });
        var clv = list.reduce(function (s, p) { return s + p.clv; }, 0);
        return '<div class="hba-kpi"><div class="hba-kpi-label">' + A.esc(name) + '</div><div class="hba-kpi-val">' + list.length + '</div><div class="hba-kpi-sub">CLV: ' + A.fmtINR(clv) + '</div></div>';
      }).join('') +
      '</div>' +
      '<p class="hba-muted-sm">Rules: New = 1 order within ' + state.rules.new_days + 'd · Repeat = ≥' + state.rules.repeat_min_orders + ' orders · High-Value = CLV ≥ ' + A.fmtINR(state.rules.high_value_min_spend) + ' · Inactive = no order in ' + state.rules.inactive_days + '+ days · Potential = 0 completed orders.</p>';
    bindRetry(segBody);
  }

  function openRulesDrawer() {
    A.openDrawer({
      title: 'Segmentation Rules',
      subtitle: 'Configure how CRM classifies customers dynamically.',
      bodyHtml:
        '<form id="segRuleForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>High-Value Min CLV (₹)</label><input id="srHv" type="number" min="0" class="hba-input" value="' + Number(state.rules.high_value_min_spend || 1500) + '" /></div>' +
          '<div class="hba-field"><label>Repeat Min Orders</label><input id="srRep" type="number" min="2" class="hba-input" value="' + Number(state.rules.repeat_min_orders || 2) + '" /></div>' +
          '<div class="hba-field"><label>New Customer Window (days)</label><input id="srNew" type="number" min="1" class="hba-input" value="' + Number(state.rules.new_days || 30) + '" /></div>' +
          '<div class="hba-field"><label>Inactive After (days)</label><input id="srIna" type="number" min="7" class="hba-input" value="' + Number(state.rules.inactive_days || 90) + '" /></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Rules</button></div>' +
        '</form>'
    });
    document.getElementById('segRuleForm').onsubmit = async function (ev) {
      ev.preventDefault();
      if (_inFlight.rules) return;
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      var val = {
        high_value_min_spend: Math.max(0, Number(document.getElementById('srHv').value || 1500)),
        repeat_min_orders: Math.max(2, parseInt(document.getElementById('srRep').value, 10) || 2),
        new_days: Math.max(1, parseInt(document.getElementById('srNew').value, 10) || 30),
        inactive_days: Math.max(7, parseInt(document.getElementById('srIna').value, 10) || 90)
      };
      _inFlight.rules = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = await A.client().from('store_settings').upsert({
          key: 'crm_segmentation_rules', category: 'crm', value_json: val, is_public: false,
          updated_by: (A.getState().user && A.getState().user.email) || 'admin'
        });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer(); A.toast('Segmentation rules saved!', 'ok'); loadAll();
      } finally {
        _inFlight.rules = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Rules'; }
      }
    };
  }

  function renderEnquiries() {
    var wrap = document.getElementById('crmEnqTable');
    if (state.errors.enquiries) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Failed to load enquiries. (' + A.esc(state.errors.enquiries) + ') <button type="button" class="hba-btn hba-btn-sm" data-crm-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var q = state.search.toLowerCase().trim();
    var rows = state.enquiries.filter(function (e) {
      if (state.enqStatus !== 'all' && e.status !== state.enqStatus) return false;
      return !q || [e.name, e.email, e.phone, e.subject, e.product_interest, e.message, e.source].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No enquiries yet</strong>Website enquiries submitted at <code>/enquiry.html</code> and manual entries appear here.</div>';
      return;
    }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Lead</th><th>Interest / Subject</th><th>Source</th><th>Status</th><th>Assigned</th><th>Next Follow-up</th><th>Action</th></tr></thead><tbody>' +
      rows.map(function (e) {
        return '<tr><td class="hba-cell-main">' + A.esc(e.name) + '<div class="hba-cell-sub">' + A.esc(e.phone || e.email || '—') + '</div></td><td>' + A.esc(e.product_interest || e.subject || '—') + '</td><td>' + A.esc(e.source) + '</td><td>' + A.statusBadge(e.status) + '</td><td>' + A.esc(e.assigned_to || '—') + '</td><td class="hba-cell-sub">' + (e.next_followup_at ? A.fmtDateTime(e.next_followup_at) : '—') + '</td><td><button type="button" class="hba-btn hba-btn-sm" data-open-enq="' + A.esc(e.id) + '">Manage</button></td></tr>';
      }).join('') + '</tbody></table>';
    wrap.querySelectorAll('[data-open-enq]').forEach(function (b) {
      b.onclick = function () { openEnquiryDrawer(state.enquiries.find(function (x) { return x.id === b.getAttribute('data-open-enq'); })); };
    });
  }

  function toLocalDatetimeInput(iso) {
    if (!iso) return '';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }

  function openEnquiryDrawer(existing) {
    var isNew = !existing;
    var e = existing || { name: '', email: '', phone: '', subject: '', product_interest: '', message: '', source: 'manual', status: 'new', assigned_to: '', outcome: '', notes: '', next_followup_at: '' };
    var stOpts = ENQ_STATUSES.map(function (p) { return '<option value="' + p[0] + '"' + (e.status === p[0] ? ' selected' : '') + '>' + A.esc(p[1]) + '</option>'; }).join('');
    A.openDrawer({
      title: isNew ? 'Add Enquiry' : ('Enquiry — ' + e.name),
      subtitle: isNew ? 'Record a manual phone, email, or Instagram enquiry.' : ('Source: ' + e.source + ' · ' + A.fmtDateTime(e.created_at)),
      bodyHtml:
        '<form id="enqManageForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Name *</label><input id="emName" class="hba-input" value="' + A.esc(e.name) + '" required /></div>' +
          '<div class="hba-field"><label>Status</label><select id="emStatus" class="hba-select">' + stOpts + '</select></div>' +
          '<div class="hba-field"><label>Phone</label><input id="emPhone" class="hba-input" value="' + A.esc(e.phone || '') + '" /></div>' +
          '<div class="hba-field"><label>Email</label><input id="emEmail" type="email" class="hba-input" value="' + A.esc(e.email || '') + '" /></div>' +
          '<div class="hba-field"><label>Product Interest</label><input id="emInterest" class="hba-input" value="' + A.esc(e.product_interest || '') + '" /></div>' +
          '<div class="hba-field"><label>Assigned To</label><input id="emAssigned" class="hba-input" value="' + A.esc(e.assigned_to || '') + '" /></div>' +
          '<div class="hba-field"><label>Next Follow-up</label><input id="emNext" type="datetime-local" class="hba-input" value="' + toLocalDatetimeInput(e.next_followup_at) + '" /></div>' +
          '<div class="hba-field"><label>Outcome</label><input id="emOutcome" class="hba-input" value="' + A.esc(e.outcome || '') + '" placeholder="Ordered / deferred / etc." /></div>' +
          '<div class="hba-field hba-form-full"><label>Enquiry Message *</label><textarea id="emMsg" class="hba-textarea" required>' + A.esc(e.message) + '</textarea></div>' +
          '<div class="hba-field hba-form-full"><label>Internal Notes</label><textarea id="emNotes" class="hba-textarea">' + A.esc(e.notes || '') + '</textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">' + (isNew ? 'Save Enquiry' : 'Update Enquiry') + '</button></div>' +
        '</form>' +
        (!isNew ? '<hr style="margin:16px 0;border:none;border-top:1px solid var(--border);"/><form id="fuAddForm" class="hba-form-grid"><div class="hba-field"><label>Schedule Follow-up</label><input id="fuAt" type="datetime-local" class="hba-input" required /></div><div class="hba-field"><label>Follow-up Note *</label><input id="fuNote" class="hba-input" required placeholder="Call / email reminder" /></div><div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-sm">+ Add Follow-up</button></div></form>' : '')
    });
    document.getElementById('enqManageForm').onsubmit = async function (ev) {
      ev.preventDefault();
      if (_inFlight.enquiry) return;
      var nextRaw = document.getElementById('emNext').value;
      var nextIso = null;
      if (nextRaw) {
        var nd = new Date(nextRaw);
        if (isNaN(nd.getTime())) { A.toast('Enter a valid next follow-up date/time.', 'err'); return; }
        nextIso = nd.toISOString();
      }
      var payload = {
        name: document.getElementById('emName').value.trim(),
        status: document.getElementById('emStatus').value,
        phone: document.getElementById('emPhone').value.trim() || null,
        email: document.getElementById('emEmail').value.trim() || null,
        product_interest: document.getElementById('emInterest').value.trim() || null,
        assigned_to: document.getElementById('emAssigned').value.trim() || null,
        next_followup_at: nextIso,
        outcome: document.getElementById('emOutcome').value.trim() || null,
        message: document.getElementById('emMsg').value.trim(),
        notes: document.getElementById('emNotes').value.trim() || null
      };
      if (!payload.name) { A.toast('Name is required.', 'err'); return; }
      if (!payload.message) { A.toast('Enquiry message is required.', 'err'); return; }
      if (!payload.phone && !payload.email) { A.toast('Provide phone or email.', 'err'); return; }
      if (payload.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(payload.email)) { A.toast('Enter a valid email address.', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.enquiry = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = isNew
          ? await A.client().from('customer_enquiries').insert(Object.assign(payload, { source: 'manual' }))
          : await A.client().from('customer_enquiries').update(payload).eq('id', e.id);
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer(); A.toast(isNew ? 'Enquiry added' : 'Enquiry updated', 'ok'); loadAll();
      } finally {
        _inFlight.enquiry = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = isNew ? 'Save Enquiry' : 'Update Enquiry'; }
      }
    };
    var fuForm = document.getElementById('fuAddForm');
    if (fuForm) {
      fuForm.onsubmit = async function (ev) {
        ev.preventDefault();
        if (_inFlight.followup) return;
        var atRaw = document.getElementById('fuAt').value;
        var d = atRaw ? new Date(atRaw) : null;
        if (!d || isNaN(d.getTime())) { A.toast('Select a valid follow-up date and time.', 'err'); return; }
        var note = document.getElementById('fuNote').value.trim();
        if (!note) { A.toast('Follow-up note is required.', 'err'); return; }
        var btn = ev.currentTarget.querySelector('button[type="submit"]');
        _inFlight.followup = true;
        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        try {
          var res = await A.client().from('enquiry_followups').insert({
            enquiry_id: e.id, followup_at: d.toISOString(), note: note, status: 'scheduled',
            created_by: (A.getState().user && A.getState().user.email) || 'admin'
          });
          if (res.error) { A.toast(res.error.message, 'err'); return; }
          A.toast('Follow-up scheduled!', 'ok');
          A.closeDrawer();
          loadAll();
        } finally {
          _inFlight.followup = false;
          if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = '+ Add Follow-up'; }
        }
      };
    }
  }

  function renderFollowups() {
    var wrap = document.getElementById('crmFollowupsTable');
    if (state.errors.followups) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Failed to load follow-ups. (' + A.esc(state.errors.followups) + ') <button type="button" class="hba-btn hba-btn-sm" data-crm-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    if (!state.followups.length) { wrap.innerHTML = '<div class="hba-empty"><strong>No follow-ups scheduled</strong>Open an enquiry to schedule a reminder.</div>'; return; }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>When</th><th>Enquiry</th><th>Note</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
      state.followups.map(function (f) {
        var enq = state.enquiries.find(function (x) { return x.id === f.enquiry_id; });
        return '<tr><td>' + A.fmtDateTime(f.followup_at) + '</td><td class="hba-cell-main">' + A.esc(enq ? enq.name : 'Enquiry') + '</td><td>' + A.esc(f.note) + '</td><td>' + A.statusBadge(f.status) + '</td><td>' + (f.status === 'scheduled' ? '<button type="button" class="hba-btn hba-btn-sm hba-btn-green" data-fu-done="' + A.esc(f.id) + '">Mark Done</button>' : '—') + '</td></tr>';
      }).join('') + '</tbody></table>';
    wrap.querySelectorAll('[data-fu-done]').forEach(function (b) {
      b.onclick = async function () {
        var fid = b.getAttribute('data-fu-done');
        if (!fid || _fuDoneInFlight[fid]) return;
        _fuDoneInFlight[fid] = true;
        b.disabled = true;
        b.textContent = 'Saving…';
        try {
          var res = await A.client().from('enquiry_followups').update({ status: 'done' }).eq('id', fid);
          if (res.error) { A.toast(res.error.message, 'err'); return; }
          A.toast('Follow-up marked done', 'ok'); loadAll();
        } finally {
          delete _fuDoneInFlight[fid];
          if (b.isConnected) { b.disabled = false; b.textContent = 'Mark Done'; }
        }
      };
    });
  }

  function renderContacts() {
    var wrap = document.getElementById('crmContactsTable');
    if (state.errors.orders) {
      wrap.innerHTML = '<div class="hba-alert warn" style="margin:16px;">Failed to load order contacts. (' + A.esc(state.errors.orders) + ') <button type="button" class="hba-btn hba-btn-sm" data-crm-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var q = state.search.toLowerCase().trim();
    var rows = state.contacts.filter(function (c) {
      return !q || [c.name, c.phone, c.email, c.source].join(' ').toLowerCase().indexOf(q) !== -1;
    });
    wrap.innerHTML = rows.length
      ? '<table class="hba-table"><thead><tr><th>Customer</th><th>Phone</th><th>Orders</th><th>Valid Order Value</th><th>Source</th><th>Last Order</th></tr></thead><tbody>' +
        rows.map(function (c) {
          return '<tr><td class="hba-cell-main">' + A.esc(c.name) + (c.signedIn ? ' <span class="hba-badge green">Google</span>' : '') + '<div class="hba-cell-sub">' + A.esc(c.email) + '</div></td><td>' + A.esc(c.phone) + '</td><td>' + c.orders + '</td><td><strong>' + A.fmtINR(c.spent) + '</strong></td><td>' + A.esc(c.source) + '</td><td class="hba-cell-sub">' + A.fmtDate(c.lastOrder) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No order contacts yet</strong></div>';
  }

  function openAddCustomer() {
    A.openDrawer({
      title: 'Add Customer',
      subtitle: 'Add to the HoneyBee customer directory',
      bodyHtml: '<form id="ncForm" class="hba-form-grid"><div class="hba-field"><label>Name *</label><input id="ncName" class="hba-input" required /></div><div class="hba-field"><label>Mobile (10 digits) *</label><input id="ncMob" class="hba-input" maxlength="10" required /></div><div class="hba-field"><label>Email</label><input type="email" id="ncEmail" class="hba-input" /></div><div class="hba-field"><label>City</label><input id="ncCity" class="hba-input" /></div><div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Customer</button></div></form>'
    });
    document.getElementById('ncForm').onsubmit = async function (ev) {
      ev.preventDefault();
      if (_inFlight.addCustomer) return;
      var name = document.getElementById('ncName').value.trim();
      var mob = normalizeMobile(document.getElementById('ncMob').value);
      var email = document.getElementById('ncEmail').value.trim() || null;
      if (!name) { A.toast('Customer name is required.', 'err'); return; }
      if (mob.length !== 10) { A.toast('Enter a 10-digit mobile number.', 'err'); return; }
      if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { A.toast('Enter a valid email address.', 'err'); return; }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.addCustomer = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = await A.client().from('bee_points_customers').insert({
          name: name, mobile: mob,
          email: email, city: document.getElementById('ncCity').value.trim() || null
        });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer(); A.toast('Customer added', 'ok'); loadAll();
      } finally {
        _inFlight.addCustomer = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Customer'; }
      }
    };
  }

  A.onReady(function () {
    document.querySelectorAll('[data-crm-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-crm-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    var s = document.getElementById('hbaTopSearch');
    if (s) s.addEventListener('input', A.debounce(function () { state.search = s.value; renderCustomers(); renderEnquiries(); renderContacts(); }, 180));
    document.getElementById('crmEnqStatusFilter').addEventListener('change', function (e) { state.enqStatus = e.target.value; renderEnquiries(); });
    document.getElementById('crmAddCustBtn').addEventListener('click', openAddCustomer);
    document.getElementById('crmAddEnqBtn').addEventListener('click', function () { openEnquiryDrawer(null); });
    document.getElementById('crmSegRulesBtn').addEventListener('click', openRulesDrawer);
    document.getElementById('crmExportCustBtn').addEventListener('click', function () {
      A.csvExport('honeybee-customer-profiles.csv', ['Name', 'Phone', 'Email', 'Segments', 'Orders', 'CLV INR', 'AOV INR', 'Source', 'Last Order'],
        state.profiles.map(function (p) { return [p.name, p.phone, p.email, p.segments.join('|'), p.orderCount, p.clv, p.aov, p.source, p.lastOrder || '']; }));
    });
    document.getElementById('crmExportEnqBtn').addEventListener('click', function () {
      A.csvExport('honeybee-enquiries.csv', ['Name', 'Phone', 'Email', 'Interest', 'Source', 'Status', 'Assigned', 'Next Follow-up', 'Outcome', 'Message'],
        state.enquiries.map(function (e) { return [e.name, e.phone || '', e.email || '', e.product_interest || '', e.source, e.status, e.assigned_to || '', e.next_followup_at || '', e.outcome || '', e.message]; }));
    });
    document.getElementById('crmExportContactsBtn').addEventListener('click', function () {
      A.csvExport('honeybee-order-contacts.csv', ['Name', 'Email', 'Phone', 'Orders', 'Value', 'Source', 'Last Order'],
        state.contacts.map(function (c) { return [c.name, c.email, c.phone, c.orders, c.spent, c.source, c.lastOrder]; }));
    });
    loadAll();
  });
})(window);
