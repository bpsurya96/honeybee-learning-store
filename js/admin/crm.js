/* HoneyBee Learning Admin — CRM (/admin/crm) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var PAGE_SIZE = 15;
  var state = {
    tab: 'enquiries',
    enquiries: [],
    customers: [],
    orders: [],
    search: '',
    statusFilter: 'all',
    sourceFilter: 'all',
    assigneeFilter: 'all',
    enqPage: 1,
    custPage: 1,
    sortCol: 'created_at',
    sortAsc: false
  };

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    if (['enquiries', 'whatsapp', 'followups', 'customers'].indexOf(h) !== -1) {
      state.tab = h;
    } else {
      state.tab = 'enquiries';
    }
    document.querySelectorAll('[data-crm-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-crm-tab') === state.tab);
    });
    var isCust = state.tab === 'customers';
    document.getElementById('crmViewEnquiries').style.display = isCust ? 'none' : 'block';
    document.getElementById('crmViewCustomers').style.display = isCust ? 'block' : 'none';
    state.enqPage = 1;
    state.custPage = 1;
    render();
  }

  async function loadAll() {
    var c = A.client();
    var [eRes, cRes, oRes] = await Promise.all([
      c.from('crm_enquiries').select('*').order('created_at', { ascending: false }).limit(500),
      c.from('bee_points_customers').select('*').order('updated_at', { ascending: false }).limit(500),
      c.from('orders').select('id, order_ref, customer_mobile, customer_email, total_inr, status, created_at').order('created_at', { ascending: false }).limit(500)
    ]);
    if (eRes.error) {
      document.getElementById('crmEnqTable').innerHTML = '<div class="hba-alert err" style="margin:16px;">Could not load enquiries: ' + A.esc(eRes.error.message) + '</div>';
      return;
    }
    state.enquiries = eRes.data || [];
    state.customers = cRes.data || [];
    state.orders = oRes.data || [];

    // Populate assignee filter
    var admins = A.getState().admins || [];
    var sel = document.getElementById('crmAssigneeFilter');
    sel.innerHTML = '<option value="all">All Assignees</option><option value="__unassigned">Unassigned</option>' +
      admins.map(function (ad) {
        return '<option value="' + A.esc(ad.email) + '">' + A.esc(ad.display_name || ad.email) + '</option>';
      }).join('');

    renderStats();
    render();
  }

  function renderStats() {
    var today = new Date().toISOString().slice(0, 10);
    var total = state.enquiries.length;
    var openNew = state.enquiries.filter(function (e) { return e.status === 'new'; }).length;
    var interested = state.enquiries.filter(function (e) { return e.status === 'interested'; }).length;
    var converted = state.enquiries.filter(function (e) { return e.status === 'converted'; }).length;
    var due = state.enquiries.filter(function (e) {
      return ['new', 'contacted', 'interested'].indexOf(e.status) !== -1 && e.follow_up_date && e.follow_up_date <= today;
    }).length;

    document.getElementById('crmStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Total Enquiries</div><div class="hba-kpi-val">' + A.fmtNum(total) + '</div></div>' +
      '<div class="hba-kpi ' + (openNew > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">New Leads</div><div class="hba-kpi-val">' + A.fmtNum(openNew) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Interested</div><div class="hba-kpi-val">' + A.fmtNum(interested) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Converted</div><div class="hba-kpi-val">' + A.fmtNum(converted) + '</div></div>' +
      '<div class="hba-kpi ' + (due > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">Follow-ups Due</div><div class="hba-kpi-val">' + A.fmtNum(due) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Customers</div><div class="hba-kpi-val">' + A.fmtNum(state.customers.length) + '</div></div>';
  }

  function filteredEnquiries() {
    var q = state.search.toLowerCase().trim();
    var rows = state.enquiries.filter(function (e) {
      if (state.tab === 'whatsapp' && e.source !== 'whatsapp') return false;
      if (state.tab === 'followups' && !(['new', 'contacted', 'interested'].indexOf(e.status) !== -1 && e.follow_up_date)) return false;
      if (state.statusFilter !== 'all' && e.status !== state.statusFilter) return false;
      if (state.sourceFilter !== 'all' && e.source !== state.sourceFilter) return false;
      if (state.assigneeFilter === '__unassigned' && e.assigned_to) return false;
      if (state.assigneeFilter !== 'all' && state.assigneeFilter !== '__unassigned' && e.assigned_to !== state.assigneeFilter) return false;
      if (q) {
        var hay = [e.enquiry_ref, e.name, e.mobile, e.email, e.product_interest, e.delivery_city, e.traffic_source].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });

    rows.sort(function (a, b) {
      var col = state.tab === 'followups' ? 'follow_up_date' : state.sortCol;
      var av = a[col] || '';
      var bv = b[col] || '';
      if (av === bv) return 0;
      return (av > bv ? 1 : -1) * (state.sortAsc || state.tab === 'followups' ? 1 : -1);
    });
    return rows;
  }

  function filteredCustomers() {
    var q = state.search.toLowerCase().trim();
    return state.customers.filter(function (c) {
      if (!q) return true;
      var hay = [c.name, c.mobile, c.email, c.city, c.state].join(' ').toLowerCase();
      return hay.indexOf(q) !== -1;
    });
  }

  function render() {
    if (state.tab === 'customers') renderCustomers();
    else renderEnquiries();
  }

  function renderPager(el, page, total, onPage) {
    var totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (total <= PAGE_SIZE) { el.style.display = 'none'; return; }
    el.style.display = 'flex';
    el.innerHTML = '<span>Showing ' + ((page - 1) * PAGE_SIZE + 1) + '–' + Math.min(page * PAGE_SIZE, total) + ' of ' + total + '</span>' +
      '<div class="hba-pagination-btns">' +
        '<button type="button" class="hba-btn hba-btn-sm" data-pg="' + (page - 1) + '" ' + (page <= 1 ? 'disabled' : '') + '>Prev</button>' +
        '<button type="button" class="hba-btn hba-btn-sm" data-pg="' + (page + 1) + '" ' + (page >= totalPages ? 'disabled' : '') + '>Next</button>' +
      '</div>';
    el.querySelectorAll('[data-pg]').forEach(function (b) {
      b.addEventListener('click', function () {
        var next = Number(b.getAttribute('data-pg'));
        if (next >= 1 && next <= totalPages) onPage(next);
      });
    });
  }

  function renderEnquiries() {
    var rows = filteredEnquiries();
    var wrap = document.getElementById('crmEnqTable');
    var pager = document.getElementById('crmEnqPager');
    var today = new Date().toISOString().slice(0, 10);

    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No enquiries match these filters</strong>Log a WhatsApp or phone enquiry using "+ Log Enquiry", or wait for storefront form submissions.</div>';
      pager.style.display = 'none';
      return;
    }

    var slice = rows.slice((state.enqPage - 1) * PAGE_SIZE, state.enqPage * PAGE_SIZE);
    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Lead / Contact</th><th>Interest</th><th>Source &amp; Attribution</th><th>Status</th><th>Follow-up</th><th>Assigned</th><th>Action</th>' +
    '</tr></thead><tbody>' +
    slice.map(function (e) {
      var overdue = e.follow_up_date && e.follow_up_date <= today && ['new', 'contacted', 'interested'].indexOf(e.status) !== -1;
      return '<tr>' +
        '<td><div class="hba-cell-main">' + A.esc(e.name) + '</div><div class="hba-cell-sub">' + A.esc(e.enquiry_ref) + (e.mobile ? ' · ' + A.esc(e.mobile) : '') + '</div></td>' +
        '<td><div>' + A.esc(e.product_interest || '—') + '</div><div class="hba-cell-sub">' + A.esc([e.age_band ? e.age_band + ' yrs' : '', e.quantity ? 'Qty ' + e.quantity : ''].filter(Boolean).join(' · ') || e.delivery_city || '') + '</div></td>' +
        '<td>' + A.statusBadge(e.source) + '<div class="hba-cell-sub">' + A.esc(e.traffic_source || '—') + '</div></td>' +
        '<td>' + A.statusBadge(e.status) + '</td>' +
        '<td>' + (e.follow_up_date ? ('<span class="hba-badge ' + (overdue ? 'red' : '') + '">' + A.fmtDate(e.follow_up_date) + '</span>') : '<span class="hba-cell-sub">—</span>') + '</td>' +
        '<td class="hba-cell-sub">' + A.esc(e.assigned_to ? e.assigned_to.split('@')[0] : 'Unassigned') + '</td>' +
        '<td class="hba-td-actions"><button type="button" class="hba-btn hba-btn-sm" data-open-enq="' + A.esc(e.id) + '">Manage</button></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-open-enq]').forEach(function (btn) {
      btn.addEventListener('click', function () { openEnquiryDrawer(btn.getAttribute('data-open-enq')); });
    });

    renderPager(pager, state.enqPage, rows.length, function (p) { state.enqPage = p; renderEnquiries(); });
  }

  function renderCustomers() {
    var rows = filteredCustomers();
    var wrap = document.getElementById('crmCustTable');
    var pager = document.getElementById('crmCustPager');
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No customers found</strong>Add a customer or import existing Bee Points records via <code>docs/BEE_POINTS_MIGRATION.md</code>.</div>';
      pager.style.display = 'none';
      return;
    }

    var slice = rows.slice((state.custPage - 1) * PAGE_SIZE, state.custPage * PAGE_SIZE);
    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Customer</th><th>Mobile</th><th>City</th><th>Orders</th><th>Total Spent</th><th>Bee Points</th><th>Action</th>' +
    '</tr></thead><tbody>' +
    slice.map(function (c) {
      var ordCount = state.orders.filter(function (o) {
        return o.customer_mobile === c.mobile || (c.email && o.customer_email && o.customer_email.toLowerCase() === c.email.toLowerCase());
      }).length;
      return '<tr>' +
        '<td><div class="hba-cell-main">' + A.esc(c.name) + '</div><div class="hba-cell-sub">' + A.esc(c.email || '—') + '</div></td>' +
        '<td>' + A.esc(c.mobile) + '</td>' +
        '<td class="hba-cell-sub">' + A.esc([c.city, c.state].filter(Boolean).join(', ') || '—') + '</td>' +
        '<td>' + A.fmtNum(Math.max(Number(c.total_orders || 0), ordCount)) + '</td>' +
        '<td><strong>' + A.fmtINR(c.total_spent) + '</strong></td>' +
        '<td><span class="hba-badge amber">' + A.fmtNum(c.points) + ' pts</span></td>' +
        '<td><button type="button" class="hba-btn hba-btn-sm" data-open-cust="' + A.esc(c.id) + '">Profile</button></td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-open-cust]').forEach(function (btn) {
      btn.addEventListener('click', function () { openCustomerDrawer(btn.getAttribute('data-open-cust')); });
    });

    renderPager(pager, state.custPage, rows.length, function (p) { state.custPage = p; renderCustomers(); });
  }

  async function openEnquiryDrawer(id) {
    var enq = state.enquiries.find(function (x) { return x.id === id; });
    if (!enq) return;
    var admins = A.getState().admins || [];
    var assignOpts = '<option value="">Unassigned</option>' + admins.map(function (ad) {
      return '<option value="' + A.esc(ad.email) + '"' + (enq.assigned_to === ad.email ? ' selected' : '') + '>' + A.esc(ad.display_name || ad.email) + '</option>';
    }).join('');
    var statusOpts = ['new', 'contacted', 'interested', 'converted', 'lost'].map(function (st) {
      return '<option value="' + st + '"' + (enq.status === st ? ' selected' : '') + '>' + st + '</option>';
    }).join('');

    var body =
      '<dl class="hba-kv-grid">' +
        '<div><dt>Reference</dt><dd>' + A.esc(enq.enquiry_ref) + '</dd></div>' +
        '<div><dt>Source</dt><dd>' + A.statusBadge(enq.source) + '</dd></div>' +
        '<div><dt>Mobile</dt><dd>' + (enq.mobile ? '<a href="https://wa.me/91' + A.esc(enq.mobile) + '" target="_blank" rel="noopener">' + A.esc(enq.mobile) + ' (WhatsApp)</a>' : '—') + '</dd></div>' +
        '<div><dt>Email</dt><dd>' + A.esc(enq.email || '—') + '</dd></div>' +
        '<div><dt>First Visit / Attribution</dt><dd>' + A.esc([enq.traffic_source, enq.utm_campaign].filter(Boolean).join(' · ') || 'Not captured') + '</dd></div>' +
        '<div><dt>Landing Page</dt><dd>' + A.esc(enq.landing_page || '—') + '</dd></div>' +
      '</dl>' +
      '<form id="enqEditForm" class="hba-form-grid">' +
        '<div class="hba-field"><label>Status</label><select id="efStatus" class="hba-select">' + statusOpts + '</select></div>' +
        '<div class="hba-field"><label>Follow-up Date</label><input type="date" id="efFollowUp" class="hba-input" value="' + A.esc(enq.follow_up_date || '') + '" /></div>' +
        '<div class="hba-field"><label>Assigned Admin</label><select id="efAssigned" class="hba-select">' + assignOpts + '</select></div>' +
        '<div class="hba-field"><label>Product Interest</label><input type="text" id="efProduct" class="hba-input" value="' + A.esc(enq.product_interest || '') + '" /></div>' +
        '<div class="hba-field hba-form-full"><label>Internal Notes</label><textarea id="efNotes" class="hba-textarea">' + A.esc(enq.notes || '') + '</textarea></div>' +
        '<div class="hba-form-full" style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="submit" class="hba-btn hba-btn-primary">Save Changes</button>' +
          (!enq.customer_id && enq.mobile ? '<button type="button" id="efLinkCustBtn" class="hba-btn">Link / Create Customer</button>' : '<span class="hba-badge green">Linked to customer</span>') +
        '</div>' +
      '</form>' +
      '<hr style="border:none;border-top:1px solid var(--border);margin:18px 0;" />' +
      '<h3 style="margin:0 0 10px;font-size:0.9rem;">Add Follow-up Note</h3>' +
      '<form id="enqFollowupForm" style="display:flex;flex-direction:column;gap:8px;margin-bottom:16px;">' +
        '<div class="hba-form-grid">' +
          '<select id="fuType" class="hba-select"><option value="whatsapp">WhatsApp</option><option value="call">Call</option><option value="email">Email</option><option value="note">Internal Note</option></select>' +
          '<input type="date" id="fuNextDate" class="hba-input" placeholder="Next follow-up" />' +
        '</div>' +
        '<textarea id="fuNote" class="hba-textarea" placeholder="Summary of conversation or next step…" required></textarea>' +
        '<div><button type="submit" class="hba-btn hba-btn-honey">Log Follow-up</button></div>' +
      '</form>' +
      '<h3 style="margin:0 0 10px;font-size:0.9rem;">Activity History</h3>' +
      '<div id="efTimeline" class="hba-timeline"><p class="hba-muted-sm">Loading history…</p></div>';

    A.openDrawer({
      title: enq.name,
      subtitle: 'Created ' + A.fmtDateTime(enq.created_at),
      bodyHtml: body
    });

    document.getElementById('enqEditForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var newStatus = document.getElementById('efStatus').value;
      var newFu = document.getElementById('efFollowUp').value || null;
      var newAssigned = document.getElementById('efAssigned').value || null;
      var newProd = document.getElementById('efProduct').value.trim() || null;
      var newNotes = document.getElementById('efNotes').value.trim() || null;

      var upd = await A.client().from('crm_enquiries').update({
        status: newStatus,
        follow_up_date: newFu,
        assigned_to: newAssigned,
        product_interest: newProd,
        notes: newNotes
      }).eq('id', enq.id);
      if (upd.error) { A.toast(upd.error.message, 'err'); return; }

      if (newStatus !== enq.status) {
        await A.client().from('crm_enquiry_followups').insert({
          enquiry_id: enq.id,
          followup_type: 'status_change',
          note: 'Status changed: ' + enq.status + ' → ' + newStatus,
          created_by: A.getState().user.email
        });
      }
      A.toast('Enquiry updated', 'ok');
      A.refreshNotifications();
      await loadAll();
      openEnquiryDrawer(enq.id);
    });

    var linkBtn = document.getElementById('efLinkCustBtn');
    if (linkBtn) {
      linkBtn.addEventListener('click', async function () {
        var r = await A.client().rpc('admin_link_enquiry_customer', { p_enquiry_id: enq.id });
        if (r.error) { A.toast(r.error.message, 'err'); return; }
        A.toast('Linked to customer profile', 'ok');
        await loadAll();
        openEnquiryDrawer(enq.id);
      });
    }

    document.getElementById('enqFollowupForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var note = document.getElementById('fuNote').value.trim();
      var type = document.getElementById('fuType').value;
      var nextDate = document.getElementById('fuNextDate').value || null;
      if (!note) return;

      var ins = await A.client().from('crm_enquiry_followups').insert({
        enquiry_id: enq.id,
        followup_type: type,
        note: note,
        next_follow_up_date: nextDate,
        created_by: A.getState().user.email
      });
      if (ins.error) { A.toast(ins.error.message, 'err'); return; }
      if (nextDate) {
        await A.client().from('crm_enquiries').update({ follow_up_date: nextDate }).eq('id', enq.id);
      }
      A.toast('Follow-up logged', 'ok');
      await loadAll();
      openEnquiryDrawer(enq.id);
    });

    var fuRes = await A.client().from('crm_enquiry_followups').select('*').eq('enquiry_id', enq.id).order('created_at', { ascending: false });
    var tl = document.getElementById('efTimeline');
    var list = (!fuRes.error && fuRes.data) ? fuRes.data : [];
    tl.innerHTML = list.length
      ? list.map(function (f) {
          return '<div class="hba-timeline-item"><strong>' + A.esc(f.followup_type.replace('_', ' ')) + '</strong>: ' + A.esc(f.note) +
            '<small>' + A.fmtDateTime(f.created_at) + ' · ' + A.esc(f.created_by || '') + (f.next_follow_up_date ? ' · Next: ' + A.fmtDate(f.next_follow_up_date) : '') + '</small></div>';
        }).join('')
      : '<p class="hba-muted-sm">No follow-ups recorded yet.</p>';
  }

  function openNewEnquiryDrawer() {
    var admins = A.getState().admins || [];
    var assignOpts = '<option value="">Unassigned</option>' + admins.map(function (ad) {
      return '<option value="' + A.esc(ad.email) + '">' + A.esc(ad.display_name || ad.email) + '</option>';
    }).join('');
    A.openDrawer({
      title: 'Log New Enquiry',
      subtitle: 'Capture a WhatsApp, Instagram, phone, or walk-in lead',
      bodyHtml:
        '<form id="newEnqForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Customer Name *</label><input id="neName" class="hba-input" required /></div>' +
          '<div class="hba-field"><label>Mobile (10 digits)</label><input id="neMobile" class="hba-input" maxlength="10" /></div>' +
          '<div class="hba-field"><label>Email</label><input type="email" id="neEmail" class="hba-input" /></div>' +
          '<div class="hba-field"><label>Source</label><select id="neSource" class="hba-select"><option value="whatsapp">WhatsApp</option><option value="instagram">Instagram</option><option value="phone">Phone</option><option value="website_form">Website Form</option><option value="referral">Referral</option><option value="other">Other</option></select></div>' +
          '<div class="hba-field hba-form-full"><label>Product / Theme Interest</label><input id="neProd" class="hba-input" placeholder="e.g. Dino Theme 2–5 Customized" /></div>' +
          '<div class="hba-field"><label>Age Band</label><select id="neAge" class="hba-select"><option value="">Not specified</option><option value="2-5">2–5 years</option><option value="5-8">5–8 years</option><option value="8-12">8–12 years</option><option value="mixed">Mixed</option></select></div>' +
          '<div class="hba-field"><label>Quantity</label><input type="number" min="1" id="neQty" class="hba-input" /></div>' +
          '<div class="hba-field"><label>City</label><input id="neCity" class="hba-input" /></div>' +
          '<div class="hba-field"><label>Follow-up Date</label><input type="date" id="neFu" class="hba-input" /></div>' +
          '<div class="hba-field hba-form-full"><label>Assign To</label><select id="neAssign" class="hba-select">' + assignOpts + '</select></div>' +
          '<div class="hba-field hba-form-full"><label>Internal Notes</label><textarea id="neNotes" class="hba-textarea"></textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Enquiry</button></div>' +
        '</form>'
    });

    document.getElementById('newEnqForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var name = document.getElementById('neName').value.trim();
      var mobile = document.getElementById('neMobile').value.replace(/[^0-9]/g, '').slice(-10) || null;
      var ref = 'ENQ-' + new Date().toISOString().slice(2, 10).replace(/-/g, '') + '-' + Math.random().toString(36).slice(2, 7).toUpperCase();
      var ins = await A.client().from('crm_enquiries').insert({
        enquiry_ref: ref,
        name: name,
        mobile: mobile,
        email: document.getElementById('neEmail').value.trim() || null,
        source: document.getElementById('neSource').value,
        status: 'new',
        product_interest: document.getElementById('neProd').value.trim() || null,
        age_band: document.getElementById('neAge').value || null,
        quantity: parseInt(document.getElementById('neQty').value, 10) || null,
        delivery_city: document.getElementById('neCity').value.trim() || null,
        follow_up_date: document.getElementById('neFu').value || null,
        assigned_to: document.getElementById('neAssign').value || null,
        notes: document.getElementById('neNotes').value.trim() || null
      });
      if (ins.error) { A.toast(ins.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast('Enquiry logged: ' + ref, 'ok');
      A.refreshNotifications();
      loadAll();
    });
  }

  function openNewCustomerDrawer() {
    A.openDrawer({
      title: 'Add Customer',
      subtitle: 'Create a customer profile in the unified directory',
      bodyHtml:
        '<form id="newCustForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Full Name *</label><input id="ncName" class="hba-input" required /></div>' +
          '<div class="hba-field"><label>Mobile (10 digits) *</label><input id="ncMobile" class="hba-input" maxlength="10" required /></div>' +
          '<div class="hba-field"><label>Email</label><input type="email" id="ncEmail" class="hba-input" /></div>' +
          '<div class="hba-field"><label>City</label><input id="ncCity" class="hba-input" /></div>' +
          '<div class="hba-field"><label>State</label><input id="ncState" class="hba-input" /></div>' +
          '<div class="hba-field"><label>Starting Bee Points</label><input type="number" min="0" value="0" id="ncPts" class="hba-input" /></div>' +
          '<div class="hba-field hba-form-full"><label>Delivery Address</label><textarea id="ncAddr" class="hba-textarea"></textarea></div>' +
          '<div class="hba-field hba-form-full"><label>Notes</label><textarea id="ncNotes" class="hba-textarea"></textarea></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Create Customer</button></div>' +
        '</form>'
    });
    document.getElementById('newCustForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var mobile = document.getElementById('ncMobile').value.replace(/[^0-9]/g, '');
      if (mobile.length !== 10) { A.toast('Enter a valid 10-digit mobile number.', 'err'); return; }
      var ins = await A.client().from('bee_points_customers').insert({
        name: document.getElementById('ncName').value.trim(),
        mobile: mobile,
        email: document.getElementById('ncEmail').value.trim() || null,
        city: document.getElementById('ncCity').value.trim() || null,
        state: document.getElementById('ncState').value.trim() || null,
        points: Math.max(0, parseInt(document.getElementById('ncPts').value, 10) || 0),
        delivery_address: document.getElementById('ncAddr').value.trim() || null,
        notes: document.getElementById('ncNotes').value.trim() || null
      });
      if (ins.error) { A.toast(ins.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast('Customer added', 'ok');
      loadAll();
    });
  }

  function openCustomerDrawer(id) {
    var c = state.customers.find(function (x) { return x.id === id; });
    if (!c) return;
    var custOrders = state.orders.filter(function (o) {
      return o.customer_mobile === c.mobile || (c.email && o.customer_email && o.customer_email.toLowerCase() === c.email.toLowerCase());
    });
    var custEnq = state.enquiries.filter(function (e) { return e.customer_id === c.id || (e.mobile && e.mobile === c.mobile); });

    A.openDrawer({
      title: c.name,
      subtitle: c.mobile + (c.email ? ' · ' + c.email : ''),
      bodyHtml:
        '<dl class="hba-kv-grid">' +
          '<div><dt>Bee Points</dt><dd><strong>' + A.fmtNum(c.points) + ' pts</strong></dd></div>' +
          '<div><dt>Total Spent</dt><dd><strong>' + A.fmtINR(c.total_spent) + '</strong></dd></div>' +
          '<div><dt>City / State</dt><dd>' + A.esc([c.city, c.state].filter(Boolean).join(', ') || '—') + '</dd></div>' +
          '<div><dt>Pincode</dt><dd>' + A.esc(c.pincode || '—') + '</dd></div>' +
          '<div style="grid-column:1/-1;"><dt>Address</dt><dd>' + A.esc(c.delivery_address || '—') + '</dd></div>' +
        '</dl>' +
        '<h3 style="margin:0 0 8px;font-size:0.9rem;">Order History (' + custOrders.length + ')</h3>' +
        (custOrders.length ? custOrders.map(function (o) {
          return '<div class="hba-list-row"><div><strong>' + A.esc(o.order_ref) + '</strong><div class="hba-cell-sub">' + A.fmtDate(o.created_at) + '</div></div><div>' + A.statusBadge(o.status) + ' <strong>' + A.fmtINR(o.total_inr) + '</strong></div></div>';
        }).join('') : '<p class="hba-muted-sm" style="margin-bottom:14px;">No storefront orders linked yet.</p>') +
        '<h3 style="margin:16px 0 8px;font-size:0.9rem;">Enquiry History (' + custEnq.length + ')</h3>' +
        (custEnq.length ? custEnq.map(function (e) {
          return '<div class="hba-list-row"><div><strong>' + A.esc(e.enquiry_ref) + '</strong> · ' + A.esc(e.product_interest || '') + '<div class="hba-cell-sub">' + A.fmtDate(e.created_at) + '</div></div>' + A.statusBadge(e.status) + '</div>';
        }).join('') : '<p class="hba-muted-sm">No enquiries recorded.</p>')
    });
  }

  A.onReady(function () {
    document.querySelectorAll('[data-crm-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () { global.location.hash = btn.getAttribute('data-crm-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();

    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () {
      state.search = searchEl.value;
      state.enqPage = 1;
      state.custPage = 1;
      render();
    }, 180));

    ['crmStatusFilter', 'crmSourceFilter', 'crmAssigneeFilter'].forEach(function (id) {
      document.getElementById(id).addEventListener('change', function () {
        state.statusFilter = document.getElementById('crmStatusFilter').value;
        state.sourceFilter = document.getElementById('crmSourceFilter').value;
        state.assigneeFilter = document.getElementById('crmAssigneeFilter').value;
        state.enqPage = 1;
        renderEnquiries();
      });
    });

    document.getElementById('crmAddEnqBtn').addEventListener('click', openNewEnquiryDrawer);
    document.getElementById('crmAddCustBtn').addEventListener('click', openNewCustomerDrawer);

    document.getElementById('crmExportEnqBtn').addEventListener('click', function () {
      var rows = filteredEnquiries();
      A.csvExport('honeybee-enquiries.csv',
        ['Ref', 'Name', 'Mobile', 'Email', 'Source', 'Status', 'Interest', 'Age Band', 'Qty', 'City', 'Follow-up', 'Assigned', 'Traffic Source', 'Created'],
        rows.map(function (e) { return [e.enquiry_ref, e.name, e.mobile, e.email, e.source, e.status, e.product_interest, e.age_band, e.quantity, e.delivery_city, e.follow_up_date, e.assigned_to, e.traffic_source, e.created_at]; })
      );
    });
    document.getElementById('crmExportCustBtn').addEventListener('click', function () {
      var rows = filteredCustomers();
      A.csvExport('honeybee-customers.csv',
        ['Name', 'Mobile', 'Email', 'City', 'State', 'Pincode', 'Points', 'Total Orders', 'Total Spent'],
        rows.map(function (c) { return [c.name, c.mobile, c.email, c.city, c.state, c.pincode, c.points, c.total_orders, c.total_spent]; })
      );
    });

    loadAll();
  });
})(window);
