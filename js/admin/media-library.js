/* HoneyBee Learning Admin — Image Library (/admin/media)
   Browse, upload (WebP + thumb), preview, check DB references & safely delete
   orphaned files in the public 'product-images' Supabase Storage bucket. */
(function (global) {
  'use strict';
  var A = global.HBLAdmin;
  var M = global.HBLMedia;

  var ROOTS = ['theme-based', 'ocean-kits', 'divine-stories', 'return-gifts', 'charts', 'homepage', 'categories'];
  var state = {
    files: [],
    refMap: {}, // path -> true/false
    scannedRefs: false,
    folder: 'all',
    refFilter: 'all',
    search: '',
    loadErrors: []
  };
  var _inFlight = {
    upload: false,
    del: false,
    load: false,
    scan: false
  };

  async function listFolderRecursive(prefix, acc, errors, depth) {
    if (depth > 4) return;
    var res = await A.client().storage.from(M.PUBLIC_BUCKET).list(prefix, {
      limit: 200,
      sortBy: { column: 'name', order: 'asc' }
    });
    if (res.error) {
      errors.push((prefix || 'root') + ': ' + (res.error.message || 'Storage list error'));
      return;
    }
    if (!Array.isArray(res.data)) return;
    for (var i = 0; i < res.data.length; i++) {
      var entry = res.data[i];
      if (!entry.name || entry.name === '.emptyFolderPlaceholder') continue;
      var fullPath = prefix ? (prefix + '/' + entry.name) : entry.name;
      if (entry.id === null) {
        await listFolderRecursive(fullPath, acc, errors, depth + 1);
      } else {
        var pub = A.client().storage.from(M.PUBLIC_BUCKET).getPublicUrl(fullPath);
        acc.push({
          name: entry.name,
          path: fullPath,
          folder: fullPath.split('/')[0] || 'root',
          size: (entry.metadata && entry.metadata.size) || 0,
          mime: (entry.metadata && entry.metadata.mimetype) || '',
          updated_at: entry.updated_at || entry.created_at || null,
          public_url: pub && pub.data ? pub.data.publicUrl : ''
        });
      }
    }
  }

  async function loadFiles() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    var reloadBtn = document.getElementById('mlReloadBtn');
    if (reloadBtn) reloadBtn.disabled = true;
    var grid = document.getElementById('mlGrid');
    grid.innerHTML = '<div class="hba-loading">Listing files in <code>product-images</code>…</div>';
    try {
      var acc = [];
      var errors = [];
      for (var i = 0; i < ROOTS.length; i++) {
        await listFolderRecursive(ROOTS[i], acc, errors, 0);
      }
      state.files = acc;
      state.loadErrors = errors;
      state.scannedRefs = false;
      state.refMap = {};
      renderStats();
      renderGrid();
    } finally {
      _inFlight.load = false;
      if (reloadBtn && reloadBtn.isConnected) reloadBtn.disabled = false;
    }
  }

  async function scanReferences() {
    if (_inFlight.scan) return;
    _inFlight.scan = true;
    var btn = document.getElementById('mlScanRefsBtn');
    btn.disabled = true;
    btn.textContent = 'Scanning…';
    try {
      var c = A.client();
      var fetchAllRows = async function (table, cols) {
        var rows = [];
        var pageSize = 1000;
        for (var from = 0; from < 20000; from += pageSize) {
          var r = await c.from(table).select(cols).range(from, from + pageSize - 1);
          if (r.error) throw r.error;
          var chunk = Array.isArray(r.data) ? r.data : [];
          rows = rows.concat(chunk);
          if (chunk.length < pageSize) break;
        }
        return rows;
      };
      var [pRows, imgRows, itRows, scRows, catRows] = await Promise.all([
        fetchAllRows('products', 'default_image_path, default_thumbnail_url'),
        fetchAllRows('product_images', 'storage_path, thumbnail_path'),
        fetchAllRows('product_included_items', 'image_path'),
        fetchAllRows('site_content', 'image_path, gallery'),
        fetchAllRows('product_categories', 'banner_path, thumbnail_path')
      ]);
      var used = {};
      var mark = function (p) {
        if (!p) return;
        var s = String(p).trim();
        used[s] = true;
        // Also protect paired _thumb.<ext> sibling generated on upload
        var thumb = s.replace(/(\.[^./]+)$/, '_thumb$1');
        if (thumb !== s && s.indexOf('_thumb.') === -1) used[thumb] = true;
      };
      pRows.forEach(function (r) {
        mark(r.default_image_path);
        var tu = String(r.default_thumbnail_url || '');
        var idx = tu.indexOf('/product-images/');
        if (idx !== -1) mark(tu.slice(idx + '/product-images/'.length));
      });
      imgRows.forEach(function (r) { mark(r.storage_path); mark(r.thumbnail_path); });
      itRows.forEach(function (r) { mark(r.image_path); });
      catRows.forEach(function (r) { mark(r.banner_path); mark(r.thumbnail_path); });
      scRows.forEach(function (r) {
        mark(r.image_path);
        (Array.isArray(r.gallery) ? r.gallery : []).forEach(function (g) {
          if (g) { mark(g.path); mark(g.thumbnail_path); }
        });
      });
      state.refMap = used;
      state.scannedRefs = true;
      renderStats();
      renderGrid();
      A.toast('Reference check complete!', 'ok');
    } catch (err) {
      A.toast('Reference scan failed: ' + err.message, 'err');
    } finally {
      _inFlight.scan = false;
      btn.disabled = false;
      btn.textContent = 'Check References';
    }
  }

  function renderStats() {
    var totalBytes = state.files.reduce(function (s, f) { return s + Number(f.size || 0); }, 0);
    var inUse = state.scannedRefs ? state.files.filter(function (f) { return Boolean(state.refMap[f.path]); }).length : '—';
    var orphans = state.scannedRefs ? state.files.filter(function (f) { return !state.refMap[f.path]; }).length : '—';
    document.getElementById('mlStats').innerHTML =
      '<div class="hba-kpi"><div class="hba-kpi-label">Total Images</div><div class="hba-kpi-val">' + A.fmtNum(state.files.length) + '</div></div>' +
      '<div class="hba-kpi"><div class="hba-kpi-label">Total Storage</div><div class="hba-kpi-val">' + A.esc(M.fmtBytes(totalBytes)) + '</div></div>' +
      '<div class="hba-kpi is-good"><div class="hba-kpi-label">In Use</div><div class="hba-kpi-val">' + A.esc(inUse) + '</div></div>' +
      '<div class="hba-kpi ' + (orphans !== '—' && orphans > 0 ? 'is-warn' : '') + '"><div class="hba-kpi-label">Orphaned</div><div class="hba-kpi-val">' + A.esc(orphans) + '</div></div>';
  }

  function filtered() {
    var q = state.search.toLowerCase().trim();
    return state.files.filter(function (f) {
      if (state.folder !== 'all' && f.folder !== state.folder) return false;
      if (state.refFilter === 'referenced' && state.scannedRefs && !state.refMap[f.path]) return false;
      if (state.refFilter === 'orphaned' && state.scannedRefs && state.refMap[f.path]) return false;
      if (q && f.path.toLowerCase().indexOf(q) === -1) return false;
      return true;
    });
  }

  function renderGrid() {
    var grid = document.getElementById('mlGrid');
    var rows = filtered();
    var errBanner = '';
    if (state.loadErrors.length > 0) {
      errBanner = '<div class="hba-alert err" style="margin-bottom:12px;">Could not list ' + state.loadErrors.length + ' folder(s): ' + A.esc(state.loadErrors[0]) + ' <button type="button" class="hba-btn hba-btn-sm" data-ml-retry="1" style="margin-left:8px;">Retry</button></div>';
    }
    if (!rows.length) {
      if (state.loadErrors.length > 0 && state.files.length === 0) {
        grid.innerHTML = errBanner;
        grid.querySelector('[data-ml-retry]').addEventListener('click', loadFiles);
        return;
      }
      grid.innerHTML = errBanner + '<div class="hba-empty"><strong>No images match these filters</strong>Upload images above or run the optional migration script to copy local assets to Supabase Storage.</div>';
      var rBtn = grid.querySelector('[data-ml-retry]');
      if (rBtn) rBtn.addEventListener('click', loadFiles);
      return;
    }
    grid.innerHTML = errBanner + '<div class="hba-img-grid" style="grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:12px;">' +
      rows.map(function (f) {
        var refBadge = state.scannedRefs
          ? (state.refMap[f.path] ? '<span class="hba-badge green">In Use</span>' : '<span class="hba-badge amber">Orphan</span>')
          : '';
        return '<div class="hba-img-tile">' +
          '<div class="hba-img-tile-media" style="height:126px;"><img src="' + A.esc(f.public_url) + '" alt="' + A.esc(f.name) + '" loading="lazy" /></div>' +
          '<div class="hba-img-tile-meta" style="display:flex;justify-content:space-between;align-items:center;gap:4px;"><span title="' + A.esc(f.path) + '" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + A.esc(f.name) + '</span>' + refBadge + '</div>' +
          '<div class="hba-cell-sub" style="padding:0 8px 4px;">' + A.esc(f.folder) + ' · ' + A.esc(M.fmtBytes(f.size)) + '</div>' +
          '<div class="hba-img-tile-actions">' +
            '<button type="button" class="hba-mini-btn" data-ml-copy="' + A.esc(f.public_url) + '">Copy URL</button>' +
            '<button type="button" class="hba-mini-btn" data-ml-prev="' + A.esc(f.path) + '">View</button>' +
            '<button type="button" class="hba-mini-btn danger" data-ml-del="' + A.esc(f.path) + '">Delete</button>' +
          '</div>' +
        '</div>';
      }).join('') + '</div>';

    var retryBtn = grid.querySelector('[data-ml-retry]');
    if (retryBtn) retryBtn.addEventListener('click', loadFiles);

    grid.querySelectorAll('[data-ml-copy]').forEach(function (b) {
      b.onclick = function () {
        var u = b.getAttribute('data-ml-copy');
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(u)
            .then(function () { A.toast('Public URL copied!', 'ok'); })
            .catch(function () { A.toast(u, 'ok'); });
        } else {
          A.toast(u, 'ok');
        }
      };
    });
    grid.querySelectorAll('[data-ml-prev]').forEach(function (b) {
      b.onclick = function () {
        var f = state.files.find(function (x) { return x.path === b.getAttribute('data-ml-prev'); });
        if (!f) return;
        A.openDrawer({
          title: f.name,
          subtitle: f.path + ' · ' + M.fmtBytes(f.size),
          bodyHtml: '<img src="' + A.esc(f.public_url) + '" alt="' + A.esc(f.name) + '" style="width:100%;border-radius:10px;border:1px solid var(--border);margin-bottom:12px;" />' +
            '<div class="hba-field"><label>Public URL</label><input class="hba-input" readonly value="' + A.esc(f.public_url) + '" /></div>'
        });
      };
    });
    grid.querySelectorAll('[data-ml-del]').forEach(function (b) {
      b.onclick = async function () {
        if (_inFlight.del || b.disabled) return;
        var p = b.getAttribute('data-ml-del');
        _inFlight.del = true;
        b.disabled = true;
        try {
          var ok = await A.confirm({
            title: 'Safely delete image?',
            message: 'Checks all database references before removing "' + p + '" from Supabase Storage. Referenced files are skipped automatically.',
            confirmText: 'Verify & Delete'
          });
          if (!ok) return;
          var res = await M.safeRemoveStoragePaths([p], M.PUBLIC_BUCKET);
          if (res.removed > 0) {
            A.toast('Removed orphaned image.', 'ok');
            await loadFiles();
          } else if (res.error) {
            A.toast(res.error, 'err');
          } else if (res.skipped > 0) {
            A.toast('Skipped — image is still referenced by a product or banner.', 'err');
          } else {
            A.toast('Could not delete file.', 'err');
          }
        } finally {
          _inFlight.del = false;
          if (b.isConnected) b.disabled = false;
        }
      };
    });
  }

  A.onReady(function () {
    M.bindDropzone(document.getElementById('mlDropzone'), {
      multiple: true,
      onFiles: async function (files) {
        if (_inFlight.upload) {
          A.toast('An upload is already in progress.', 'err');
          return;
        }
        var dz = document.getElementById('mlDropzone');
        var fileInp = dz ? dz.querySelector('input[type="file"]') : null;
        var prog = document.getElementById('mlProg');
        var fill = prog.querySelector('.hba-progress-fill');
        var msg = document.getElementById('mlUploadMsg');
        var folder = document.getElementById('mlUploadFolder').value;
        _inFlight.upload = true;
        if (fileInp) fileInp.disabled = true;
        if (dz) dz.classList.add('is-uploading');
        prog.style.display = 'block';
        msg.style.display = 'block';
        msg.className = 'hba-upload-msg';
        var uploaded = 0;
        var failed = 0;
        var lastErr = '';
        try {
          for (var i = 0; i < files.length; i++) {
            try {
              await M.uploadProductImage(files[i], {
                customFolder: folder,
                preset: 'product',
                onProgress: function (pct, txt) { fill.style.width = pct + '%'; msg.textContent = txt; }
              });
              uploaded++;
            } catch (err) {
              failed++;
              lastErr = err.message || 'Upload failed.';
              A.toast(lastErr, 'err');
            }
          }
          if (failed > 0 && uploaded === 0) {
            msg.className = 'hba-upload-msg err';
            msg.textContent = lastErr;
          } else if (failed > 0) {
            msg.className = 'hba-upload-msg err';
            msg.textContent = uploaded + ' uploaded, ' + failed + ' failed: ' + lastErr;
          } else if (uploaded > 0) {
            msg.className = 'hba-upload-msg ok';
          }
          if (uploaded > 0) {
            await loadFiles();
          }
        } finally {
          _inFlight.upload = false;
          if (fileInp) fileInp.disabled = false;
          if (dz) dz.classList.remove('is-uploading');
        }
      }
    });

    var searchEl = document.getElementById('hbaTopSearch');
    if (searchEl) searchEl.addEventListener('input', A.debounce(function () { state.search = searchEl.value; renderGrid(); }, 180));
    document.getElementById('mlFolderFilter').addEventListener('change', function (e) { state.folder = e.target.value; renderGrid(); });
    document.getElementById('mlRefFilter').addEventListener('change', function (e) {
      state.refFilter = e.target.value;
      if (state.refFilter !== 'all' && !state.scannedRefs) scanReferences();
      else renderGrid();
    });
    document.getElementById('mlScanRefsBtn').addEventListener('click', scanReferences);
    document.getElementById('mlReloadBtn').addEventListener('click', loadFiles);

    loadFiles();
  });
})(window);
