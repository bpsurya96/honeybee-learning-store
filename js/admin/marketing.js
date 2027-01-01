/* HoneyBee Learning Admin — Marketing, Coupons, Referrals, Abandoned Carts & Automation (/admin/marketing) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var state = { tab: 'coupons', coupons: [], combos: [], usages: [], campaigns: [], referrals: [], carts: [], rules: [], logs: [], search: '' };

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    var allowed = ['coupons', 'combos', 'campaigns', 'referrals', 'carts', 'automation'];
    state.tab = allowed.indexOf(h) !== -1 ? h : 'coupons';
    document.querySelectorAll('[data-mkt-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-mkt-tab') === state.tab);
    });
    document.getElementById('mktViewCoupons').style.display = state.tab === 'coupons' ? 'block' : 'none';
    document.getElementById('mktViewCombos').style.display = state.tab === 'combos' ? 'block' : 'none';
    document.getElementById('mktViewCampaigns').style.display = state.tab === 'campaigns' ? 'block' : 'none';
    document.getElementById('mktViewReferrals').style.display = state.tab === 'referrals' ? 'block' : 'none';
    document.getElementById('mktViewCarts').style.display = state.tab === 'carts' ? 'block' : 'none';
    document.getElementById('mktViewAutomation').style.display = state.tab === 'automation' ? 'block' : 'none';
  }

  async function loadAll() {
    var c = A.client();
    var [cp, cb, us, cm, rf, ct, rl, lg] = await Promise.all([
      c.from('coupons').select('*').order('created_at', { ascending: false }),
      c.from('bundle_pricing_rules').select('*').order('category_slug', { ascending: true }).order('edition_type', { ascending: true }).order('min_qty', { ascending: true }),
      c.from('coupon_usages').select('*').order('created_at', { ascending: false }).limit(500),
      c.from('marketing_campaigns').select('*').order('created_at', { ascending: false }),
      c.from('referral_codes').select('*').order('created_at', { ascending: false }),
      c.from('abandoned_carts').select('*').order('last_activity_at', { ascending: false }).limit(300),
      c.from('automation_rules').select('*').order('rule_key', { ascending: true }),
      c.from('automation_logs').select('*').order('created_at', { ascending: false }).limit(50)
    ]);
    state.coupons = cp.data || [];
    state.combos = (!cb.error && cb.data) ? cb.data : [];
    state.usages = (!us.error && us.data) ? us.data : [];
    state.campaigns = (!cm.error && cm.data) ? cm.data : [];
    state.referrals = (!rf.error && rf.data) ? rf.data : [];
    state.carts = (!ct.error && ct.data) ? ct.data : [];
    state.rules = (!rl.error && rl.data) ? rl.data : [];
    state.logs = (!lg.error && lg.data) ? lg.data : [];

    renderStats();
    renderCoupons();
    renderCombos();
    renderCampaigns();
    renderReferrals();
    renderCarts();
    renderAutomation();
    A.warnIfTruncated('mktStats', state.usages.length, 500, 'coupon usages');
    A.warnIfTruncated('mktStats', state.carts.length, 300, 'abandoned carts');
  }

  function renderStats() {
    var openCarts = state.carts.filter(function (x) { return x.status === 'open' || x.status === 'reminded'; });
    var openVal = openCarts.reduce(function (s, x) { return s + Number(x.cart_value || 0); }, 0);
    var convCarts = state.carts.filter(function (x) { return x.status === 'converted' || x.status === 'recovered'; }).length;
    var recRate = state.carts.length ? ((convCarts / state.carts.length) * 100).toFixed(1) : '0';
    var totalDisc = state.usages.filter(function (u) { return u.status === 'applied'; }).reduce(function (s, u) { return s + Number(u.discount_amount || 0); }, 0);

    document.getElementById('mktStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Active Coupons</div><div class="hba-kpi-val">' + state.coupons.filter(function (c) { return c.is_active; }).length + '</div><div class="hba-kpi-sub">Discounts given: ' + A.fmtINR(totalDisc) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Combo Rules</div><div class="hba-kpi-val">' + state.combos.filter(function (c) { return c.is_active; }).length + '</div><div class="hba-kpi-sub">Active bundle tiers</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Active Campaigns</div><div class="hba-kpi-val">' + state.campaigns.filter(function (c) { return c.status === 'active'; }).length + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Referral Codes</div><div class="hba-kpi-val">' + state.referrals.filter(function (r) { return r.is_active; }).length + '</div></div>' +
      '<div class="hba-kpi ' + (openCarts.length > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">Open Abandoned Carts</div><div class="hba-kpi-val">' + openCarts.length + '</div><div class="hba-kpi-sub">Value: ' + A.fmtINR(openVal) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Cart Conversion</div><div class="hba-kpi-val">' + recRate + '%</div></div>';
  }

  function matchesSearch(fields) {
    var q = String(state.search || '').toLowerCase().trim();
    if (!q) return true;
    return fields.join(' ').toLowerCase().indexOf(q) !== -1;
  }

  function renderCoupons() {
    var wrap = document.getElementById('mktCouponsTable');
    var list = state.coupons.filter(function (c) { return matchesSearch([c.code, c.description, c.category_slug]); });
    if (!list.length) { wrap.innerHTML = '<div class="hba-empty"><strong>' + (state.coupons.length ? 'No matching coupons' : 'No coupons yet') + '</strong></div>'; return; }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Code</th><th>Discount</th><th>Min Order</th><th>Usage</th><th>Rules</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
      list.map(function (c) {
        var disc = c.discount_type === 'percent' ? (c.discount_value + '%' + (c.max_discount ? ' (max ₹' + c.max_discount + ')' : '')) : ('₹' + c.discount_value);
        var rules = [c.is_first_order_only ? 'First order' : '', c.per_customer_limit ? ('Max ' + c.per_customer_limit + '/cust') : '', c.category_slug ? ('Cat: ' + c.category_slug) : '', c.expires_at ? ('Exp ' + A.fmtDate(c.expires_at)) : ''].filter(Boolean).join(' · ') || 'Standard';
        return '<tr><td class="hba-cell-main">' + A.esc(c.code) + '<div class="hba-cell-sub">' + A.esc(c.description || '') + '</div></td><td><strong>' + A.esc(disc) + '</strong></td><td>' + A.fmtINR(c.min_order_amount) + '</td><td>' + (c.used_count || 0) + (c.usage_limit ? (' / ' + c.usage_limit) : ' / ∞') + '</td><td class="hba-cell-sub">' + A.esc(rules) + '</td><td>' + (c.is_active ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Off</span>') + '</td><td><button type="button" class="hba-btn hba-btn-sm" data-cp-edit="' + A.esc(c.code) + '">Edit</button></td></tr>';
      }).join('') + '</tbody></table>';
    wrap.querySelectorAll('[data-cp-edit]').forEach(function (b) {
      b.onclick = function () { openCouponDrawer(state.coupons.find(function (x) { return x.code === b.getAttribute('data-cp-edit'); })); };
    });
  }

  function openCouponDrawer(existing) {
    var c = existing || { code: '', description: '', discount_type: 'percent', discount_value: 10, min_order_amount: 300, max_discount: 150, usage_limit: '', per_customer_limit: '', is_first_order_only: false, category_slug: '', expires_at: '', is_active: true };
    A.openDrawer({
      title: existing ? ('Edit Coupon: ' + c.code) : 'Create Coupon',
      subtitle: 'Enforced atomically in Supabase checkout RPC.',
      bodyHtml:
        '<form id="cpForm" class="hba-form-grid">' +
          '<div class="hba-field"><label>Code *</label><input id="cfCode" class="hba-input" value="' + A.esc(c.code) + '" ' + (existing ? 'readonly' : 'required') + ' style="text-transform:uppercase;" /></div>' +
          '<div class="hba-field"><label>Type</label><select id="cfType" class="hba-select"><option value="percent"' + (c.discount_type === 'percent' ? ' selected' : '') + '>Percent (%)</option><option value="flat"' + (c.discount_type === 'flat' ? ' selected' : '') + '>Flat (₹)</option></select></div>' +
          '<div class="hba-field"><label>Value *</label><input id="cfVal" type="number" min="1" step="0.01" class="hba-input" value="' + Number(c.discount_value || 10) + '" required /></div>' +
          '<div class="hba-field"><label>Min Order (₹)</label><input id="cfMin" type="number" min="0" class="hba-input" value="' + Number(c.min_order_amount || 0) + '" /></div>' +
          '<div class="hba-field"><label>Max Discount (₹, % only)</label><input id="cfMax" type="number" min="0" class="hba-input" value="' + (c.max_discount != null ? c.max_discount : '') + '" /></div>' +
          '<div class="hba-field"><label>Total Usage Limit</label><input id="cfLim" type="number" min="1" class="hba-input" value="' + (c.usage_limit || '') + '" placeholder="Unlimited" /></div>' +
          '<div class="hba-field"><label>Per-Customer Limit</label><input id="cfCustLim" type="number" min="1" class="hba-input" value="' + (c.per_customer_limit || '') + '" placeholder="Unlimited" /></div>' +
          '<div class="hba-field"><label>Expiry Date</label><input id="cfExp" type="date" class="hba-input" value="' + (c.expires_at ? String(c.expires_at).slice(0, 10) : '') + '" /></div>' +
          '<div class="hba-field hba-form-full"><label>Category Restriction</label><select id="cfCat" class="hba-select"><option value="">All Categories</option><option value="theme_books"' + (c.category_slug === 'theme_books' ? ' selected' : '') + '>Theme Based Books</option><option value="ocean_kits"' + (c.category_slug === 'ocean_kits' ? ' selected' : '') + '>Ocean Kits</option><option value="divine_stories"' + (c.category_slug === 'divine_stories' ? ' selected' : '') + '>Divine Stories</option><option value="return_gifts"' + (c.category_slug === 'return_gifts' ? ' selected' : '') + '>Return Gifts</option><option value="charts"' + (c.category_slug === 'charts' ? ' selected' : '') + '>Reusable Charts</option></select></div>' +
          '<div class="hba-field hba-form-full"><label>Description</label><input id="cfDesc" class="hba-input" value="' + A.esc(c.description || '') + '" /></div>' +
          '<div class="hba-field"><label class="hba-check"><input type="checkbox" id="cfFirst" ' + (c.is_first_order_only ? 'checked' : '') + ' /> First order only</label></div>' +
          '<div class="hba-field"><label class="hba-check"><input type="checkbox" id="cfActive" ' + (c.is_active !== false ? 'checked' : '') + ' /> Active</label></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Coupon</button></div>' +
        '</form>'
    });
    document.getElementById('cpForm').onsubmit = async function (ev) {
      ev.preventDefault();
      var dType = document.getElementById('cfType').value;
      var dVal = Math.max(1, Number(document.getElementById('cfVal').value || 1));
      if (dType === 'percent' && dVal > 100) { A.toast('Percentage discount cannot exceed 100%.', 'err'); return; }
      var payload = {
        code: document.getElementById('cfCode').value.trim().toUpperCase(),
        description: document.getElementById('cfDesc').value.trim() || null,
        discount_type: dType,
        discount_value: dVal,
        min_order_amount: Math.max(0, Number(document.getElementById('cfMin').value || 0)),
        max_discount: document.getElementById('cfMax').value !== '' ? Math.max(0, Number(document.getElementById('cfMax').value)) : null,
        usage_limit: document.getElementById('cfLim').value !== '' ? Math.max(1, parseInt(document.getElementById('cfLim').value, 10)) : null,
        per_customer_limit: document.getElementById('cfCustLim').value !== '' ? Math.max(1, parseInt(document.getElementById('cfCustLim').value, 10)) : null,
        category_slug: document.getElementById('cfCat').value || null,
        expires_at: document.getElementById('cfExp').value ? (document.getElementById('cfExp').value + 'T23:59:59+05:30') : null,
        is_first_order_only: document.getElementById('cfFirst').checked,
        is_active: document.getElementById('cfActive').checked
      };
      var res = existing
        ? await A.client().from('coupons').update(payload).eq('code', c.code)
        : await A.client().from('coupons').insert(payload);
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer(); A.toast('Coupon saved!', 'ok'); loadAll();
    };
  }

  function renderCampaigns() {
    var wrap = document.getElementById('mktCampaignsTable');
    var list = state.campaigns.filter(function (cm) { return matchesSearch([cm.name, cm.channel, cm.utm_campaign, cm.status]); });
    if (!list.length) { wrap.innerHTML = '<div class="hba-empty"><strong>' + (state.campaigns.length ? 'No matching campaigns' : 'No campaigns yet') + '</strong></div>'; return; }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Campaign</th><th>Channel</th><th>Budget</th><th>UTM Link</th><th>Status</th></tr></thead><tbody>' +
      list.map(function (cm) {
        var url = 'https://honeybeelearning.co.in/?utm_source=' + encodeURIComponent(cm.channel) + '&utm_campaign=' + encodeURIComponent(cm.utm_campaign);
        return '<tr><td class="hba-cell-main">' + A.esc(cm.name) + '</td><td>' + A.esc(cm.channel) + '</td><td>' + A.fmtINR(cm.budget_inr) + '</td><td><button type="button" class="hba-btn hba-btn-sm" data-copy-utm="' + A.esc(url) + '">Copy URL</button></td><td>' + A.statusBadge(cm.status) + '</td></tr>';
      }).join('') + '</tbody></table>';
    wrap.querySelectorAll('[data-copy-utm]').forEach(function (b) {
      b.onclick = function () {
        if (!navigator.clipboard || !navigator.clipboard.writeText) { A.toast('Clipboard unavailable.', 'err'); return; }
        navigator.clipboard.writeText(b.getAttribute('data-copy-utm'))
          .then(function () { A.toast('Campaign UTM URL copied!', 'ok'); })
          .catch(function () { A.toast('Could not copy URL.', 'err'); });
      };
    });
  }

  function openCampaignDrawer() {
    A.openDrawer({
      title: 'Add Campaign',
      bodyHtml: '<form id="cmForm" class="hba-form-grid"><div class="hba-field"><label>Name *</label><input id="cmName" class="hba-input" required /></div><div class="hba-field"><label>UTM Campaign Slug *</label><input id="cmSlug" class="hba-input" required placeholder="summer_2027" /></div><div class="hba-field"><label>Channel</label><select id="cmChan" class="hba-select"><option value="instagram">Instagram</option><option value="google">Google</option><option value="email">Email</option><option value="referral">Referral</option><option value="other">Other</option></select></div><div class="hba-field"><label>Budget (₹)</label><input id="cmBudget" type="number" min="0" class="hba-input" value="0" /></div><div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Campaign</button></div></form>'
    });
    document.getElementById('cmForm').onsubmit = async function (ev) {
      ev.preventDefault();
      var res = await A.client().from('marketing_campaigns').insert({
        name: document.getElementById('cmName').value.trim(),
        utm_campaign: document.getElementById('cmSlug').value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_'),
        channel: document.getElementById('cmChan').value,
        budget_inr: Math.max(0, Number(document.getElementById('cmBudget').value || 0)),
        created_by: (A.getState().user && A.getState().user.email) || 'admin'
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer(); A.toast('Campaign added!', 'ok'); loadAll();
    };
  }

  function renderReferrals() {
    var wrap = document.getElementById('mktReferralsTable');
    var list = state.referrals.filter(function (r) { return matchesSearch([r.code, r.referrer_name, r.referrer_phone, r.referrer_email]); });
    if (!list.length) { wrap.innerHTML = '<div class="hba-empty"><strong>' + (state.referrals.length ? 'No matching referral codes' : 'No referral codes yet') + '</strong></div>'; return; }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Code</th><th>Referrer</th><th>Reward (Bee Pts)</th><th>Friend Discount</th><th>Uses</th><th>Status</th></tr></thead><tbody>' +
      list.map(function (r) {
        return '<tr><td class="hba-cell-main">' + A.esc(r.code) + '</td><td>' + A.esc(r.referrer_name) + '<div class="hba-cell-sub">' + A.esc(r.referrer_phone || r.referrer_email || '') + '</div></td><td>' + r.reward_points + ' pts</td><td>' + A.fmtINR(r.friend_discount_inr) + '</td><td>' + r.used_count + (r.usage_limit ? (' / ' + r.usage_limit) : ' / ∞') + '</td><td>' + (r.is_active ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Off</span>') + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function openReferralDrawer() {
    A.openDrawer({
      title: 'Add Referral Code',
      bodyHtml: '<form id="rfForm" class="hba-form-grid"><div class="hba-field"><label>Code *</label><input id="rfCode" class="hba-input" required style="text-transform:uppercase;" /></div><div class="hba-field"><label>Referrer Name *</label><input id="rfName" class="hba-input" required /></div><div class="hba-field"><label>Reward Points</label><input id="rfPts" type="number" min="0" class="hba-input" value="50" /></div><div class="hba-field"><label>Friend Discount (₹)</label><input id="rfDisc" type="number" min="0" class="hba-input" value="50" /></div><div class="hba-field"><label>Phone</label><input id="rfPhone" class="hba-input" /></div><div class="hba-field"><label>Email</label><input id="rfEmail" type="email" class="hba-input" /></div><div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Create Referral Code</button></div></form>'
    });
    document.getElementById('rfForm').onsubmit = async function (ev) {
      ev.preventDefault();
      var res = await A.client().from('referral_codes').insert({
        code: document.getElementById('rfCode').value.trim().toUpperCase(),
        referrer_name: document.getElementById('rfName').value.trim(),
        reward_points: Math.max(0, parseInt(document.getElementById('rfPts').value, 10) || 0),
        friend_discount_inr: Math.max(0, Number(document.getElementById('rfDisc').value || 0)),
        referrer_phone: document.getElementById('rfPhone').value.trim() || null,
        referrer_email: document.getElementById('rfEmail').value.trim() || null
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer(); A.toast('Referral code created!', 'ok'); loadAll();
    };
  }

  function renderCarts() {
    var wrap = document.getElementById('mktCartsTable');
    var list = state.carts.filter(function (ct) { return matchesSearch([ct.customer_email, ct.customer_name, ct.converted_order_number, ct.status]); });
    if (!list.length) { wrap.innerHTML = '<div class="hba-empty"><strong>' + (state.carts.length ? 'No matching abandoned carts' : 'No abandoned carts recorded yet') + '</strong></div>'; return; }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Last Activity</th><th>Customer (Opt-in Only)</th><th>Items</th><th>Value</th><th>Consent</th><th>Status</th><th>Reminders</th></tr></thead><tbody>' +
      list.map(function (ct) {
        return '<tr><td class="hba-cell-sub">' + A.fmtDateTime(ct.last_activity_at) + '</td><td>' + A.esc(ct.customer_email || ct.customer_name || 'Anonymous') + (ct.converted_order_number ? '<div class="hba-cell-sub">Order: ' + A.esc(ct.converted_order_number) + '</div>' : '') + '</td><td>' + ct.item_count + '</td><td><strong>' + A.fmtINR(ct.cart_value) + '</strong></td><td>' + (ct.communication_consent ? '<span class="hba-badge green">Opt-in</span>' : '<span class="hba-badge">No</span>') + '</td><td>' + A.statusBadge(ct.status) + '</td><td>' + (ct.reminder_count || 0) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }

  function renderAutomation() {
    var rWrap = document.getElementById('mktRulesTable');
    rWrap.innerHTML = state.rules.length
      ? '<table class="hba-table"><thead><tr><th>Rule</th><th>Channel</th><th>Delay (hrs)</th><th>Consent Req.</th><th>Enabled</th></tr></thead><tbody>' +
        state.rules.map(function (r) {
          return '<tr><td class="hba-cell-main">' + A.esc(r.label) + '<div class="hba-cell-sub">' + A.esc(r.description || '') + '</div></td><td>' + A.esc(r.channel) + '</td><td>' + r.delay_hours + '</td><td>' + (r.requires_consent ? 'Yes' : 'No') + '</td><td><input type="checkbox" data-rule-toggle="' + A.esc(r.rule_key) + '" ' + (r.is_enabled ? 'checked' : '') + ' /></td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No automation rules loaded</strong></div>';
    rWrap.querySelectorAll('[data-rule-toggle]').forEach(function (chk) {
      chk.onchange = async function () {
        var key = chk.getAttribute('data-rule-toggle');
        var res = await A.client().from('automation_rules').update({
          is_enabled: chk.checked, updated_by: (A.getState().user && A.getState().user.email) || 'admin'
        }).eq('rule_key', key);
        if (res.error) { A.toast(res.error.message, 'err'); chk.checked = !chk.checked; return; }
        A.toast('Rule updated', 'ok');
      };
    });

    var lWrap = document.getElementById('mktLogsTable');
    lWrap.innerHTML = state.logs.length
      ? '<table class="hba-table"><thead><tr><th>Time</th><th>Rule</th><th>Recipient</th><th>Status</th><th>Error</th></tr></thead><tbody>' +
        state.logs.map(function (l) {
          return '<tr><td class="hba-cell-sub">' + A.fmtDateTime(l.sent_at || l.created_at) + '</td><td>' + A.esc(l.rule_key) + '</td><td>' + A.esc(l.recipient) + '</td><td>' + A.statusBadge(l.status) + '</td><td class="hba-cell-sub">' + A.esc(l.error_message || '—') + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<div class="hba-empty"><strong>No automation deliveries logged yet</strong></div>';
  }

  function renderCombos() {
    var wrap = document.getElementById('mktCombosTable');
    if (!wrap) return;
    var list = state.combos.filter(function (r) { return matchesSearch([r.label, r.category_slug, r.edition_type, r.notes]); });
    if (!list.length) {
      wrap.innerHTML = state.combos.length
        ? '<div class="hba-empty"><strong>No matching combo rules</strong></div>'
        : '<div class="hba-empty"><strong>No combo rules loaded</strong>Apply migration <code>20261226000001_divine_combo_pricing_rules.sql</code> or click "+ Add Combo Rule".</div>';
      return;
    }
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Label</th><th>Category</th><th>Edition</th><th>Pack Qty</th><th>Combo Price</th><th>Savings Hint</th><th>Status</th><th>Actions</th></tr></thead><tbody>' +
      list.map(function (r) {
        return '<tr>' +
          '<td class="hba-cell-main">' + A.esc(r.label) + '<div class="hba-cell-sub">' + A.esc(r.notes || '') + '</div></td>' +
          '<td>' + A.esc(r.category_slug) + '</td>' +
          '<td><span class="hba-badge">' + A.esc(r.edition_type) + '</span></td>' +
          '<td><strong>' + Number(r.min_qty) + ' books</strong></td>' +
          '<td><strong>' + A.fmtINR(r.combo_price) + '</strong></td>' +
          '<td>' + (r.savings_hint != null ? A.fmtINR(r.savings_hint) : 'Auto') + '</td>' +
          '<td>' + (r.is_active ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Off</span>') + '</td>' +
          '<td><div style="display:flex;gap:6px;"><button type="button" class="hba-btn hba-btn-sm" data-cb-edit="' + A.esc(r.id) + '">Edit</button><button type="button" class="hba-btn hba-btn-sm hba-btn-danger" data-cb-del="' + A.esc(r.id) + '">Delete</button></div></td>' +
        '</tr>';
      }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-cb-edit]').forEach(function (b) {
      b.onclick = function () { openComboDrawer(state.combos.find(function (x) { return x.id === b.getAttribute('data-cb-edit'); })); };
    });
    wrap.querySelectorAll('[data-cb-del]').forEach(function (b) {
      b.onclick = async function () {
        var r = state.combos.find(function (x) { return x.id === b.getAttribute('data-cb-del'); });
        if (!r) return;
        var ok = await A.confirm({ title: 'Delete "' + r.label + '"?', message: 'Removes this combo rule from Cart and checkout immediately.', confirmText: 'Delete' });
        if (!ok) return;
        var res = await A.client().from('bundle_pricing_rules').delete().eq('id', r.id);
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.toast('Combo rule deleted', 'ok');
        loadAll();
      };
    });
  }

  function openComboDrawer(existing) {
    var r = existing || { category_slug: 'divine_stories', edition_type: 'standard', label: '', min_qty: 3, combo_price: 215, savings_hint: '', notes: '', sort_order: 10, is_active: true };
    A.openDrawer({
      title: existing ? ('Edit Combo Rule: ' + r.label) : 'Add Combo Rule',
      subtitle: 'Server-enforced inside create_store_order and live in Cart & Divine Stories page.',
      bodyHtml:
        '<form id="cbForm" class="hba-form-grid">' +
          '<div class="hba-field hba-form-full"><label>Rule Label *</label><input id="cbfLabel" class="hba-input" value="' + A.esc(r.label) + '" placeholder="e.g. 14 Books Complete Set Combo" required /></div>' +
          '<div class="hba-field"><label>Category <span class="hba-muted-sm" style="font-weight:400;">(live in Cart/Checkout for Divine Stories)</span></label><select id="cbfCat" class="hba-select"><option value="divine_stories"' + (r.category_slug === 'divine_stories' ? ' selected' : '') + '>Divine Stories</option><option value="theme_books"' + (r.category_slug === 'theme_books' ? ' selected' : '') + '>Theme Based Books</option><option value="ocean_kits"' + (r.category_slug === 'ocean_kits' ? ' selected' : '') + '>Ocean Kits</option><option value="return_gifts"' + (r.category_slug === 'return_gifts' ? ' selected' : '') + '>Return Gifts</option><option value="charts"' + (r.category_slug === 'charts' ? ' selected' : '') + '>Reusable Charts</option></select></div>' +
          '<div class="hba-field"><label>Edition</label><select id="cbfEd" class="hba-select"><option value="standard"' + (r.edition_type === 'standard' ? ' selected' : '') + '>Standard</option><option value="customized"' + (r.edition_type === 'customized' ? ' selected' : '') + '>Customized</option><option value="any"' + (r.edition_type === 'any' ? ' selected' : '') + '>Any Edition</option></select></div>' +
          '<div class="hba-field"><label>Pack Qty (min_qty) *</label><input id="cbfQty" type="number" min="2" max="100" class="hba-input" value="' + Number(r.min_qty || 3) + '" required /></div>' +
          '<div class="hba-field"><label>Combo Price (₹) *</label><input id="cbfPrice" type="number" min="0" step="0.01" class="hba-input" value="' + Number(r.combo_price || 0) + '" required /></div>' +
          '<div class="hba-field"><label>Savings Hint (₹, optional)</label><input id="cbfSave" type="number" min="0" step="0.01" class="hba-input" value="' + (r.savings_hint != null ? r.savings_hint : '') + '" /></div>' +
          '<div class="hba-field"><label>Sort Order</label><input id="cbfSort" type="number" class="hba-input" value="' + Number(r.sort_order || 10) + '" /></div>' +
          '<div class="hba-field hba-form-full"><label>Notes</label><input id="cbfNotes" class="hba-input" value="' + A.esc(r.notes || '') + '" placeholder="e.g. 3 × ₹75 = ₹225 → ₹215 (Save ₹10)" /></div>' +
          '<div class="hba-field"><label class="hba-check"><input type="checkbox" id="cbfActive" ' + (r.is_active !== false ? 'checked' : '') + ' /> Active</label></div>' +
          '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Combo Rule</button></div>' +
        '</form>'
    });
    document.getElementById('cbForm').onsubmit = async function (ev) {
      ev.preventDefault();
      var saveRaw = document.getElementById('cbfSave').value;
      var payload = {
        category_slug: document.getElementById('cbfCat').value,
        edition_type: document.getElementById('cbfEd').value,
        label: document.getElementById('cbfLabel').value.trim(),
        min_qty: Math.max(2, parseInt(document.getElementById('cbfQty').value, 10) || 2),
        combo_price: Math.max(0, Number(document.getElementById('cbfPrice').value || 0)),
        savings_hint: saveRaw === '' ? null : Math.max(0, Number(saveRaw)),
        notes: document.getElementById('cbfNotes').value.trim() || null,
        sort_order: parseInt(document.getElementById('cbfSort').value, 10) || 10,
        is_active: document.getElementById('cbfActive').checked
      };
      var res = existing
        ? await A.client().from('bundle_pricing_rules').update(payload).eq('id', existing.id)
        : await A.client().from('bundle_pricing_rules').insert(payload);
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast('Combo rule saved!', 'ok');
      loadAll();
    };
  }

  A.onReady(function () {
    document.querySelectorAll('[data-mkt-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-mkt-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();
    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) {
      searchEl.addEventListener('input', A.debounce(function () {
        state.search = searchEl.value;
        renderCoupons();
        renderCombos();
        renderCampaigns();
        renderReferrals();
        renderCarts();
      }, 180));
    }
    document.getElementById('mktAddCouponBtn').addEventListener('click', function () { openCouponDrawer(null); });
    document.getElementById('mktAddComboBtn').addEventListener('click', function () { openComboDrawer(null); });
    document.getElementById('mktAddCampBtn').addEventListener('click', openCampaignDrawer);
    document.getElementById('mktAddRefBtn').addEventListener('click', openReferralDrawer);
    document.getElementById('mktExportCartsBtn').addEventListener('click', function () {
      A.csvExport('honeybee-abandoned-carts.csv', ['Last Activity', 'Email', 'Items', 'Value INR', 'Consent', 'Status', 'Reminders'],
        state.carts.map(function (x) { return [x.last_activity_at, x.customer_email || '', x.item_count, x.cart_value, x.communication_consent, x.status, x.reminder_count]; }));
    });
    loadAll();
  });
})(window);
