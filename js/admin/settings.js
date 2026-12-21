/* HoneyBee Learning Admin — Settings (/admin/settings) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var state = { settings: {}, admins: [] };

  async function loadAll() {
    var c = A.client();
    var [sRes, aRes] = await Promise.all([
      c.from('store_settings').select('*'),
      c.from('admin_allowlist').select('email, role, display_name, is_active, created_at').order('role', { ascending: false }).order('email', { ascending: true })
    ]);
    if (sRes.error) { A.toast(sRes.error.message, 'err'); return; }
    state.settings = {};
    (sRes.data || []).forEach(function (row) { state.settings[row.key] = row.value_json || {}; });
    state.admins = aRes.data || [];

    var sp = state.settings.store_profile || {};
    document.getElementById('stName').value = sp.name || '';
    document.getElementById('stTagline').value = sp.tagline || '';
    document.getElementById('stCity').value = sp.city || '';
    document.getElementById('stState').value = sp.state || '';
    document.getElementById('stPin').value = sp.pincode || '';
    document.getElementById('stPhone').value = sp.support_phone || '';
    document.getElementById('stEmail').value = sp.support_email || '';
    document.getElementById('stInsta').value = sp.instagram_url || '';

    var wa = state.settings.whatsapp_config || {};
    document.getElementById('waNum').value = wa.number || '';
    document.getElementById('waGreet').value = wa.default_greeting || '';
    document.getElementById('waHours').value = wa.business_hours || '';

    var bp = state.settings.loyalty_rules || {};
    document.getElementById('bpRate').value = bp.points_per_100_inr || 10;
    document.getElementById('bpChan').value = bp.redemption_channel || 'WhatsApp';

    var pc = state.settings.product_config || {};
    document.getElementById('pcMinGift').value = pc.min_return_gift_qty || 10;
    document.getElementById('pcLowStock').value = pc.low_stock_default_threshold || 5;
    document.getElementById('pcMaxMb').value = pc.max_child_photo_mb || 5;

    var an = state.settings.analytics_config || {};
    document.getElementById('anGa4').value = an.ga4_measurement_id || '';
    document.getElementById('anPixel').value = an.meta_pixel_id || '';
    document.getElementById('anEnabled').checked = an.first_party_tracking_enabled !== false;

    renderAdmins();
  }

  async function saveSetting(key, category, value, isPublic) {
    var res = await A.client().from('store_settings').upsert({
      key: key,
      category: category,
      value_json: value,
      is_public: isPublic,
      updated_by: A.getState().user.email
    });
    if (res.error) throw res.error;
  }

  function renderAdmins() {
    var isOwner = A.getState().isOwner;
    var addBtn = document.getElementById('admAddBtn');
    if (addBtn) addBtn.style.display = isOwner ? 'inline-flex' : 'none';

    var wrap = document.getElementById('setAdminsTable');
    wrap.innerHTML = '<table class="hba-table"><thead><tr><th>Email</th><th>Role</th><th>Status</th>' + (isOwner ? '<th>Action</th>' : '') + '</tr></thead><tbody>' +
      state.admins.map(function (ad) {
        return '<tr>' +
          '<td><div class="hba-cell-main">' + A.esc(ad.display_name || ad.email) + '</div><div class="hba-cell-sub">' + A.esc(ad.email) + '</div></td>' +
          '<td><span class="hba-badge ' + (ad.role === 'owner' ? 'amber' : 'blue') + '">' + A.esc(ad.role) + '</span></td>' +
          '<td>' + (ad.is_active !== false ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Disabled</span>') + '</td>' +
          (isOwner ? '<td><button type="button" class="hba-btn hba-btn-sm" data-adm-edit="' + A.esc(ad.email) + '">Edit</button></td>' : '') +
        '</tr>';
      }).join('') + '</tbody></table>';

    if (isOwner) {
      wrap.querySelectorAll('[data-adm-edit]').forEach(function (b) {
        b.addEventListener('click', function () {
          openAdminDrawer(state.admins.find(function (x) { return x.email === b.getAttribute('data-adm-edit'); }));
        });
      });
    }
  }

  function openAdminDrawer(admin) {
    var isEdit = Boolean(admin);
    var ad = admin || { email: '', display_name: '', role: 'admin', is_active: true };
    A.openDrawer({
      title: isEdit ? 'Edit Admin Account' : 'Add Admin Account',
      subtitle: 'Only store owners can modify access permissions.',
      bodyHtml:
        '<form id="admPermForm" class="hba-form-grid">' +
          '<div class="hba-field hba-form-full"><label>Google Account Email *</label><input type="email" id="apEmail" class="hba-input" value="' + A.esc(ad.email) + '" ' + (isEdit ? 'readonly' : 'required') + ' /></div>' +
          '<div class="hba-field hba-form-full"><label>Display Name</label><input id="apName" class="hba-input" value="' + A.esc(ad.display_name || '') + '" /></div>' +
          '<div class="hba-field"><label>Role</label><select id="apRole" class="hba-select"><option value="admin"' + (ad.role === 'admin' ? ' selected' : '') + '>Admin</option><option value="owner"' + (ad.role === 'owner' ? ' selected' : '') + '>Owner</option></select></div>' +
          '<div class="hba-field"><label>Access</label><label class="hba-check" style="margin-top:8px;"><input type="checkbox" id="apActive" ' + (ad.is_active !== false ? 'checked' : '') + ' /> Active</label></div>' +
          '<div class="hba-form-full" style="display:flex;gap:8px;">' +
            '<button type="submit" class="hba-btn hba-btn-honey">Save Permissions</button>' +
            (isEdit && ad.email.toLowerCase() !== A.getState().user.email.toLowerCase() ? '<button type="button" id="apRemove" class="hba-btn hba-btn-danger">Remove</button>' : '') +
          '</div>' +
        '</form>'
    });
    document.getElementById('admPermForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var res = await A.client().rpc('admin_manage_allowlist', {
        p_action: 'upsert',
        p_email: document.getElementById('apEmail').value.trim(),
        p_role: document.getElementById('apRole').value,
        p_display_name: document.getElementById('apName').value.trim() || null,
        p_is_active: document.getElementById('apActive').checked
      });
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.closeDrawer();
      A.toast('Admin permissions updated', 'ok');
      loadAll();
    });
    var rm = document.getElementById('apRemove');
    if (rm) {
      rm.addEventListener('click', async function () {
        var ok = await A.confirm({ title: 'Remove admin?', message: 'Revoke access for ' + ad.email + '?', confirmText: 'Remove' });
        if (!ok) return;
        var res = await A.client().rpc('admin_manage_allowlist', { p_action: 'remove', p_email: ad.email });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.closeDrawer();
        A.toast('Admin removed', 'ok');
        loadAll();
      });
    }
  }

  A.onReady(function () {
    document.getElementById('setStoreForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      try {
        await saveSetting('store_profile', 'store', {
          name: document.getElementById('stName').value.trim(),
          tagline: document.getElementById('stTagline').value.trim(),
          city: document.getElementById('stCity').value.trim(),
          state: document.getElementById('stState').value.trim(),
          pincode: document.getElementById('stPin').value.trim(),
          support_phone: document.getElementById('stPhone').value.trim(),
          support_email: document.getElementById('stEmail').value.trim(),
          instagram_url: document.getElementById('stInsta').value.trim()
        }, true);
        A.toast('Store info saved', 'ok');
      } catch (err) { A.toast(err.message, 'err'); }
    });

    document.getElementById('setWaForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      try {
        await Promise.all([
          saveSetting('whatsapp_config', 'whatsapp', {
            number: document.getElementById('waNum').value.replace(/[^0-9]/g, ''),
            default_greeting: document.getElementById('waGreet').value.trim(),
            business_hours: document.getElementById('waHours').value.trim()
          }, true),
          saveSetting('loyalty_rules', 'loyalty', {
            points_per_100_inr: Math.max(1, parseInt(document.getElementById('bpRate').value, 10) || 10),
            expiry_enabled: false,
            redemption_channel: document.getElementById('bpChan').value.trim() || 'WhatsApp'
          }, true)
        ]);
        A.toast('WhatsApp & Loyalty rules saved', 'ok');
      } catch (err) { A.toast(err.message, 'err'); }
    });

    document.getElementById('setProdForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      try {
        await Promise.all([
          saveSetting('product_config', 'products', {
            min_return_gift_qty: Math.max(1, parseInt(document.getElementById('pcMinGift').value, 10) || 10),
            low_stock_default_threshold: Math.max(0, parseInt(document.getElementById('pcLowStock').value, 10) || 5),
            max_child_photo_mb: Math.max(1, Math.min(10, parseInt(document.getElementById('pcMaxMb').value, 10) || 5)),
            allowed_age_bands: ['2-5', '5-8', '8-12'],
            require_photo_for_customized: true
          }, false),
          saveSetting('analytics_config', 'analytics', {
            ga4_measurement_id: document.getElementById('anGa4').value.trim(),
            meta_pixel_id: document.getElementById('anPixel').value.trim(),
            first_party_tracking_enabled: document.getElementById('anEnabled').checked
          }, false)
        ]);
        A.toast('Product & Analytics config saved', 'ok');
      } catch (err) { A.toast(err.message, 'err'); }
    });

    document.getElementById('admAddBtn').addEventListener('click', function () { openAdminDrawer(null); });
    loadAll();
  });
})(window);
