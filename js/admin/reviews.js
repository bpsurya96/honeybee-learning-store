/* HoneyBee Learning Admin — Reviews (/admin/reviews) */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;

  var state = { reviews: [], status: 'all', category: 'all', search: '', error: '' };
  var _inFlight = { load: false };
  var _reviewInFlight = {};

  function safeRating(val, digits) {
    var n = Number(val);
    return Number.isFinite(n) ? n.toFixed(digits) : '—';
  }

  async function loadReviews() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    try {
      var res = await A.client().from('customer_reviews').select('*').order('created_at', { ascending: false }).limit(300);
      if (res.error) {
        state.error = res.error.message || 'Unknown error';
        state.reviews = [];
        document.getElementById('revStats').innerHTML = '';
        var wrap = document.getElementById('revTable');
        wrap.innerHTML = '<div class="hba-alert err" style="margin:16px;">Could not load reviews: ' + A.esc(state.error) + ' <button type="button" id="revRetryBtn" class="hba-btn hba-btn-sm" style="margin-left:8px;">Retry</button></div>';
        var retryBtn = document.getElementById('revRetryBtn');
        if (retryBtn) retryBtn.onclick = loadReviews;
        return;
      }
      state.error = '';
      state.reviews = res.data || [];
      renderStats();
      renderTable();
      A.warnIfTruncated('revStats', state.reviews.length, 300, 'reviews');
    } finally {
      _inFlight.load = false;
    }
  }

  function renderStats() {
    var pending = state.reviews.filter(function (r) { return r.status === 'pending'; }).length;
    var approved = state.reviews.filter(function (r) { return r.status === 'approved'; }).length;
    var featured = state.reviews.filter(function (r) { return r.is_featured; }).length;
    var approvedRows = state.reviews.filter(function (r) { return r.status === 'approved'; });
    var avg = approvedRows.length
      ? (approvedRows.reduce(function (s, r) { return s + Number(r.overall_rating || 5); }, 0) / approvedRows.length).toFixed(2)
      : '—';
    document.getElementById('revStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Total Reviews</div><div class="hba-kpi-val">' + state.reviews.length + '</div></div>' +
      '<div class="hba-kpi ' + (pending ? 'is-warn' : '') + '"><div class="hba-kpi-label">Pending</div><div class="hba-kpi-val">' + pending + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">Approved</div><div class="hba-kpi-val">' + approved + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Featured</div><div class="hba-kpi-val">' + featured + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Avg Rating</div><div class="hba-kpi-val">' + avg + '</div></div>';
  }

  function filtered() {
    var q = state.search.toLowerCase().trim();
    return state.reviews.filter(function (r) {
      if (state.status === 'featured' && !r.is_featured) return false;
      else if (state.status !== 'all' && state.status !== 'featured' && r.status !== state.status) return false;
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (q && [r.name, r.location, r.parent_quote, r.product_name, r.category].join(' ').toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderTable() {
    var wrap = document.getElementById('revTable');
    if (state.error) {
      wrap.innerHTML = '<div class="hba-alert err" style="margin:16px;">Could not load reviews: ' + A.esc(state.error) + ' <button type="button" id="revRetryBtn" class="hba-btn hba-btn-sm" style="margin-left:8px;">Retry</button></div>';
      var retryBtn = document.getElementById('revRetryBtn');
      if (retryBtn) retryBtn.onclick = loadReviews;
      return;
    }
    var rows = filtered();
    if (!rows.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No reviews match these filters</strong>Submitted parent reviews from <code>/write-review</code> appear here for moderation.</div>';
      return;
    }
    wrap.innerHTML = '<table class="hba-table"><thead><tr>' +
      '<th>Parent</th><th>Category / Rating</th><th>Quote</th><th>Status</th><th>Visibility</th><th>Actions</th>' +
    '</tr></thead><tbody>' +
    rows.map(function (r) {
      var quote = String(r.parent_quote || '');
      if (quote.length > 120) quote = quote.slice(0, 120) + '…';
      return '<tr>' +
        '<td><div class="hba-cell-main">' + A.esc(r.name) + '</div><div class="hba-cell-sub">' + A.esc(r.location) + ' · ' + A.fmtDate(r.created_at) + '</div></td>' +
        '<td>' + A.statusBadge(r.category) + '<div class="hba-cell-sub">' + safeRating(r.overall_rating, 1) + ' / 5</div></td>' +
        '<td style="max-width:300px;">"' + A.esc(quote) + '"</td>' +
        '<td>' + A.statusBadge(r.status) + (r.is_featured ? ' <span class="hba-badge amber">Featured</span>' : '') + '</td>' +
        '<td>' + (r.is_visible !== false ? '<span class="hba-badge green">Shown</span>' : '<span class="hba-badge">Hidden</span>') + '</td>' +
        '<td class="hba-td-actions">' +
          '<button type="button" class="hba-btn hba-btn-sm" data-r-view="' + A.esc(r.id) + '">Details</button>' +
          (r.status !== 'approved' ? '<button type="button" class="hba-btn hba-btn-sm hba-btn-green" data-r-act="approve" data-r-id="' + A.esc(r.id) + '">Approve</button>' : '') +
          (r.status !== 'rejected' ? '<button type="button" class="hba-btn hba-btn-sm hba-btn-danger" data-r-act="reject" data-r-id="' + A.esc(r.id) + '">Reject</button>' : '') +
        '</td>' +
      '</tr>';
    }).join('') + '</tbody></table>';

    wrap.querySelectorAll('[data-r-act]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-r-id');
        var st = b.getAttribute('data-r-act') === 'approve' ? 'approved' : 'rejected';
        updateReview(id, { status: st });
      });
    });
    wrap.querySelectorAll('[data-r-view]').forEach(function (b) {
      b.addEventListener('click', function () { openReviewDrawer(b.getAttribute('data-r-view')); });
    });
  }

  async function updateReview(id, patch) {
    if (!id || _reviewInFlight[id]) return;
    _reviewInFlight[id] = true;
    var rowBtns = Array.prototype.slice.call(document.querySelectorAll('[data-r-id="' + id.replace(/"/g, '\\"') + '"]'));
    rowBtns.forEach(function (b) { b.disabled = true; });
    try {
      var st = A.getState ? A.getState() : {};
      patch.moderated_by = (st.user && st.user.email) || 'admin';
      patch.moderated_at = new Date().toISOString();
      var res = await A.client().from('customer_reviews').update(patch).eq('id', id);
      if (res.error) { A.toast(res.error.message, 'err'); return; }
      A.toast('Review updated', 'ok');
      A.refreshNotifications();
      loadReviews();
    } finally {
      delete _reviewInFlight[id];
      rowBtns.forEach(function (b) { if (b.isConnected) b.disabled = false; });
    }
  }

  function openReviewDrawer(id) {
    var r = state.reviews.find(function (x) { return x.id === id; });
    if (!r) return;
    A.openDrawer({
      title: r.name,
      subtitle: r.location + ' · ' + A.fmtDateTime(r.created_at),
      bodyHtml:
        '<dl class="hba-kv-grid">' +
          '<div><dt>Rating</dt><dd><strong>' + safeRating(r.overall_rating, 2) + ' / 5</strong></dd></div>' +
          '<div><dt>Category</dt><dd>' + A.esc(r.category) + '</dd></div>' +
          '<div><dt>Phone</dt><dd>' + A.esc(r.phone || '—') + '</dd></div>' +
          '<div><dt>Child Info</dt><dd>' + A.esc(r.child_info || '—') + '</dd></div>' +
          '<div><dt>Status</dt><dd>' + A.statusBadge(r.status) + '</dd></div>' +
          '<div><dt>Moderated By</dt><dd>' + A.esc(r.moderated_by || '—') + '</dd></div>' +
        '</dl>' +
        '<h3 style="margin:0 0 6px;font-size:0.88rem;">Parent Quote</h3>' +
        '<p style="background:var(--surface-soft);padding:12px;border-radius:8px;border:1px solid var(--border);margin:0 0 14px;">"' + A.esc(r.parent_quote) + '"</p>' +
        (r.open_feedback ? '<h3 style="margin:0 0 6px;font-size:0.88rem;">Open Feedback</h3><p class="hba-muted-sm" style="margin-bottom:14px;">' + A.esc(r.open_feedback) + '</p>' : '') +
        (r.media_link && /^https?:\/\//i.test(String(r.media_link).trim()) ? '<p style="margin-bottom:14px;"><a href="' + A.esc(String(r.media_link).trim()) + '" target="_blank" rel="noopener noreferrer" class="hba-btn hba-btn-sm">View Submitted Media</a></p>' : '') +
        '<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:14px;">' +
          '<button type="button" class="hba-btn hba-btn-green" id="rdApprove">Approve</button>' +
          '<button type="button" class="hba-btn hba-btn-danger" id="rdReject">Reject</button>' +
          '<button type="button" class="hba-btn hba-btn-honey" id="rdFeature">' + (r.is_featured ? 'Unfeature' : 'Mark Featured') + '</button>' +
          '<button type="button" class="hba-btn" id="rdVis">' + (r.is_visible !== false ? 'Hide from Storefront' : 'Show on Storefront') + '</button>' +
        '</div>'
    });
    document.getElementById('rdApprove').onclick = function () { A.closeDrawer(); updateReview(r.id, { status: 'approved', is_visible: true }); };
    document.getElementById('rdReject').onclick = function () { A.closeDrawer(); updateReview(r.id, { status: 'rejected', is_featured: false }); };
    document.getElementById('rdFeature').onclick = function () { A.closeDrawer(); updateReview(r.id, { is_featured: !r.is_featured }); };
    document.getElementById('rdVis').onclick = function () { A.closeDrawer(); updateReview(r.id, { is_visible: r.is_visible === false }); };
  }

  A.onReady(function () {
    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; renderTable(); }, 180));
    document.getElementById('revStatusFilter').addEventListener('change', function (e) { state.status = e.target.value; renderTable(); });
    document.getElementById('revCatFilter').addEventListener('change', function (e) { state.category = e.target.value; renderTable(); });
    document.getElementById('revExportBtn').addEventListener('click', function () {
      A.csvExport('honeybee-reviews.csv',
        ['Name', 'Location', 'Category', 'Rating', 'Quote', 'Status', 'Featured', 'Visible', 'Date'],
        filtered().map(function (r) { return [r.name, r.location, r.category, r.overall_rating, r.parent_quote, r.status, r.is_featured, r.is_visible, r.created_at]; })
      );
    });
    loadReviews();
  });
})(window);
