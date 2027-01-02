/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning Admin — Website Content Manager (/admin/content)
   Manages homepage hero slides, promo banner, section headers,
   and collection banners/thumbnails in Supabase + Storage.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var A = global.HBLAdmin;
  var M = global.HBLMedia;
  var C = global.HBLCatalog;

  var state = {
    tab: 'hero',
    content: [],
    categories: [],
    errors: { content: '', categories: '' }
  };
  var _inFlight = { load: false, heroSave: false, promo: false };
  var _heroDelInFlight = {};
  var _secInFlight = {};
  var _catInFlight = {};

  function userEmail() {
    var st = A.getState ? A.getState() : {};
    return (st.user && st.user.email) || 'admin';
  }

  function bindRetry(el) {
    if (!el) return;
    el.querySelectorAll('[data-cnt-retry]').forEach(function (b) {
      b.onclick = function () { loadAll(); };
    });
  }

  function imgSrc(url) {
    return C ? C.resolveAssetUrl(url) : (url || A.url('/images/logo/logo.png'));
  }

  function setTabFromHash() {
    var h = (global.location.hash || '').replace(/^#/, '');
    state.tab = ['hero', 'promo', 'sections', 'categories'].indexOf(h) !== -1 ? h : 'hero';
    document.querySelectorAll('[data-cnt-tab]').forEach(function (b) {
      b.classList.toggle('active', b.getAttribute('data-cnt-tab') === state.tab);
    });
    document.getElementById('cntViewHero').style.display = state.tab === 'hero' ? 'block' : 'none';
    document.getElementById('cntViewPromo').style.display = state.tab === 'promo' ? 'block' : 'none';
    document.getElementById('cntViewSections').style.display = state.tab === 'sections' ? 'block' : 'none';
    document.getElementById('cntViewCategories').style.display = state.tab === 'categories' ? 'block' : 'none';
    render();
  }

  async function loadAll() {
    if (_inFlight.load) return;
    _inFlight.load = true;
    try {
      var c = A.client();
      var warn = document.getElementById('cntWarn');
      warn.style.display = 'none';
      var [sRes, cRes] = await Promise.all([
        c.from('site_content').select('*').order('sort_order', { ascending: true }),
        c.from('product_categories').select('*').order('sort_order', { ascending: true })
      ]);
      state.errors.content = sRes.error ? (sRes.error.message || 'Unknown error') : '';
      state.errors.categories = cRes.error ? (cRes.error.message || 'Unknown error') : '';
      state.content = (!sRes.error && sRes.data) ? sRes.data : [];
      state.categories = (!cRes.error && cRes.data) ? cRes.data : [];
      if (sRes.error) {
        warn.innerHTML = '<strong>Database setup required:</strong> Apply <code>supabase/migrations/20261223000001_dynamic_catalog_and_storage.sql</code> and <code>20261223000002_seed_dynamic_catalog.sql</code> to enable <code>public.site_content</code>. (' + A.esc(state.errors.content) + ') <button type="button" class="hba-btn hba-btn-sm" data-cnt-retry style="margin-left:8px;">Retry</button>';
        warn.style.display = 'block';
        bindRetry(warn);
      }
      render();
    } finally {
      _inFlight.load = false;
    }
  }

  function render() {
    if (state.tab === 'hero') renderHero();
    else if (state.tab === 'promo') renderPromo();
    else if (state.tab === 'sections') renderSections();
    else if (state.tab === 'categories') renderCategories();
  }

  function renderHero() {
    var wrap = document.getElementById('cntHeroList');
    if (state.errors.content) {
      wrap.innerHTML = '<div class="hba-alert warn">Failed to load hero slides. (' + A.esc(state.errors.content) + ') <button type="button" class="hba-btn hba-btn-sm" data-cnt-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var slides = state.content.filter(function (x) { return x.content_type === 'hero_slide'; });
    if (!slides.length) {
      wrap.innerHTML = '<div class="hba-empty"><strong>No hero slides</strong>Click "+ Add Hero Slide" to create one.</div>';
      return;
    }
    wrap.innerHTML = slides.map(function (s) {
      var gal = Array.isArray(s.gallery) ? s.gallery : [];
      var thumbs = gal.map(function (g) {
        return '<img src="' + A.esc(imgSrc(g.thumbnail_url || g.url)) + '" style="width:52px;height:52px;border-radius:8px;object-fit:cover;border:1px solid var(--border);" />';
      }).join('');
      return '<div class="hba-repeater-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">' +
          '<div style="flex:1;min-width:220px;">' +
            '<div style="display:flex;gap:8px;align-items:center;margin-bottom:4px;">' +
              '<strong>' + A.esc(s.title || s.content_key) + '</strong>' +
              (s.is_active ? '<span class="hba-badge green">Active</span>' : '<span class="hba-badge red">Hidden</span>') +
              '<span class="hba-badge">Order ' + (s.sort_order || 0) + '</span>' +
            '</div>' +
            '<div class="hba-cell-sub">' + A.esc(s.eyebrow || '') + ' · ' + A.esc(s.subtitle || '') + '</div>' +
            '<div style="display:flex;gap:6px;margin-top:8px;">' + thumbs + '</div>' +
          '</div>' +
          '<div class="hba-td-actions">' +
            '<button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-hero-edit="' + A.esc(s.id) + '">Edit Slide</button>' +
            '<button type="button" class="hba-btn hba-btn-sm hba-btn-danger" data-hero-del="' + A.esc(s.id) + '">Delete</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');

    wrap.querySelectorAll('[data-hero-edit]').forEach(function (b) {
      b.onclick = function () {
        openHeroDrawer(state.content.find(function (x) { return x.id === b.getAttribute('data-hero-edit'); }));
      };
    });
    wrap.querySelectorAll('[data-hero-del]').forEach(function (b) {
      b.onclick = async function () {
        var id = b.getAttribute('data-hero-del');
        if (!id || _heroDelInFlight[id]) return;
        var s = state.content.find(function (x) { return x.id === id; });
        if (!s) return;
        var ok = await A.confirm({ title: 'Delete hero slide?', message: 'Remove "' + (s.title || s.content_key) + '" from homepage carousel?', confirmText: 'Delete' });
        if (!ok) return;
        _heroDelInFlight[id] = true;
        b.disabled = true;
        try {
          var paths = [];
          if (s.image_path) paths.push(s.image_path);
          (s.gallery || []).forEach(function (g) { if (g.path) paths.push(g.path); if (g.thumbnail_path) paths.push(g.thumbnail_path); });
          var del = await A.client().from('site_content').delete().eq('id', s.id);
          if (del.error) { A.toast(del.error.message, 'err'); return; }
          if (paths.length) await M.safeRemoveStoragePaths(paths, M.PUBLIC_BUCKET);
          A.toast('Slide deleted', 'ok');
          loadAll();
        } finally {
          delete _heroDelInFlight[id];
          if (b.isConnected) b.disabled = false;
        }
      };
    });
  }

  function openHeroDrawer(slide) {
    var isNew = !slide;
    var s = slide ? JSON.parse(JSON.stringify(slide)) : {
      content_key: 'hero_slide_' + Date.now().toString(36),
      content_type: 'hero_slide',
      eyebrow: '',
      title: '',
      subtitle: '',
      badge_text: '',
      cta_label: 'Explore →',
      cta_url: '/products.html',
      secondary_cta_label: 'Jump Below',
      secondary_cta_url: '#themes',
      gallery: [],
      metadata: { themeClass: 'hc-slide-honey', decor: ['⭐', '✏️', '🧩'], tabLabel: 'Slide' },
      sort_order: 50,
      is_active: true
    };
    var pendingDeletePaths = [];

    function renderDrawer() {
      var gal = Array.isArray(s.gallery) ? s.gallery : [];
      var cardsHtml = gal.map(function (g, idx) {
        return '<div class="hba-img-tile">' +
          '<div class="hba-img-tile-media"><img src="' + A.esc(imgSrc(g.thumbnail_url || g.url)) + '" alt="" /></div>' +
          '<div class="hba-img-tile-meta">Card ' + (idx + 1) + '</div>' +
          '<div class="hba-img-tile-actions">' +
            '<button type="button" class="hba-mini-btn" data-hg-mv="' + idx + '" data-dir="-1" ' + (idx === 0 ? 'disabled' : '') + '>◀</button>' +
            '<button type="button" class="hba-mini-btn" data-hg-mv="' + idx + '" data-dir="1" ' + (idx === gal.length - 1 ? 'disabled' : '') + '>▶</button>' +
            '<button type="button" class="hba-mini-btn danger" data-hg-rm="' + idx + '">✕</button>' +
          '</div>' +
        '</div>';
      }).join('');

      var meta = s.metadata || {};
      A.openDrawer({
        wide: true,
        title: isNew ? 'Add Hero Slide' : 'Edit Hero Slide',
        subtitle: 'Changes update the homepage carousel live without redeploying.',
        bodyHtml:
          '<div class="hba-form-grid">' +
            '<div class="hba-field"><label>Title *</label><input id="hdTitle" class="hba-input" value="' + A.esc(s.title || '') + '" /></div>' +
            '<div class="hba-field"><label>Eyebrow</label><input id="hdEye" class="hba-input" value="' + A.esc(s.eyebrow || '') + '" /></div>' +
            '<div class="hba-field hba-form-full"><label>Subtitle / Description</label><textarea id="hdSub" class="hba-textarea">' + A.esc(s.subtitle || '') + '</textarea></div>' +
            '<div class="hba-field"><label>CTA Label</label><input id="hdCtaL" class="hba-input" value="' + A.esc(s.cta_label || '') + '" /></div>' +
            '<div class="hba-field"><label>CTA URL</label><input id="hdCtaU" class="hba-input" value="' + A.esc(s.cta_url || '') + '" /></div>' +
            '<div class="hba-field"><label>Floating Badge Text</label><input id="hdBadge" class="hba-input" value="' + A.esc(s.badge_text || '') + '" /></div>' +
            '<div class="hba-field"><label>Tab Label</label><input id="hdTab" class="hba-input" value="' + A.esc(meta.tabLabel || '') + '" /></div>' +
            '<div class="hba-field"><label>Color Theme</label><select id="hdTheme" class="hba-select">' +
              '<option value="hc-slide-honey"' + (meta.themeClass === 'hc-slide-honey' ? ' selected' : '') + '>Honey Gold</option>' +
              '<option value="hc-slide-divine"' + (meta.themeClass === 'hc-slide-divine' ? ' selected' : '') + '>Warm Divine</option>' +
              '<option value="hc-slide-ocean"' + (meta.themeClass === 'hc-slide-ocean' ? ' selected' : '') + '>Ocean Blue</option>' +
              '<option value="hc-slide-gifts"' + (meta.themeClass === 'hc-slide-gifts' ? ' selected' : '') + '>Party Pink</option>' +
            '</select></div>' +
            '<div class="hba-field"><label>Order &amp; Visibility</label><div style="display:flex;gap:12px;align-items:center;"><input type="number" id="hdSort" class="hba-input" style="width:90px;" value="' + Number(s.sort_order || 10) + '" /><label class="hba-check"><input type="checkbox" id="hdActive" ' + (s.is_active !== false ? 'checked' : '') + ' /> Active</label></div></div>' +
          '</div>' +
          '<div class="hba-section-box" style="margin-top:12px;">' +
            '<div class="hba-section-box-head"><div><h4 class="hba-section-box-title">Slide Images (Up to 3 fanned cards)</h4><p class="hba-section-box-sub">Auto-optimized to WebP inside <code>homepage/</code> in Supabase Storage.</p></div></div>' +
            '<div class="hba-dropzone" id="hdDropzone"><input type="file" accept="image/jpeg,image/png,image/webp" multiple /><strong>Drop slide images or click to upload</strong><small>Recommended: 3 square/portrait images</small></div>' +
            '<div class="hba-progress" id="hdProg" style="display:none;"><div class="hba-progress-fill"></div></div>' +
            '<div class="hba-upload-msg" id="hdMsg" style="display:none;"></div>' +
            '<div class="hba-img-grid">' + cardsHtml + '</div>' +
          '</div>',
        footerHtml:
          '<button type="button" class="hba-btn" id="hdCancel">Cancel</button>' +
          '<button type="button" class="hba-btn hba-btn-honey" id="hdSave">Save Slide</button>'
      });

      function sync() {
        s.title = document.getElementById('hdTitle').value.trim();
        s.eyebrow = document.getElementById('hdEye').value.trim();
        s.subtitle = document.getElementById('hdSub').value.trim();
        s.cta_label = document.getElementById('hdCtaL').value.trim();
        s.cta_url = document.getElementById('hdCtaU').value.trim();
        s.badge_text = document.getElementById('hdBadge').value.trim();
        s.sort_order = parseInt(document.getElementById('hdSort').value, 10) || 10;
        s.is_active = document.getElementById('hdActive').checked;
        s.metadata = Object.assign({}, s.metadata || {}, {
          tabLabel: document.getElementById('hdTab').value.trim() || s.title.slice(0, 14),
          themeClass: document.getElementById('hdTheme').value
        });
      }

      M.bindDropzone(document.getElementById('hdDropzone'), {
        multiple: true,
        onFiles: async function (files) {
          sync();
          var prog = document.getElementById('hdProg');
          var fill = prog.querySelector('.hba-progress-fill');
          var msg = document.getElementById('hdMsg');
          prog.style.display = 'block'; msg.style.display = 'block';
          for (var i = 0; i < files.length; i++) {
            try {
              var up = await M.uploadProductImage(files[i], {
                categorySlug: 'homepage',
                contentKey: s.content_key,
                preset: 'hero',
                altText: s.title || 'Hero slide',
                onProgress: function (p, t) { fill.style.width = p + '%'; msg.textContent = t; }
              });
              s.gallery = s.gallery || [];
              s.gallery.push({ url: up.public_url, thumbnail_url: up.thumbnail_url, path: up.storage_path, thumbnail_path: up.thumbnail_path, alt: s.title || 'Hero slide' });
              msg.className = 'hba-upload-msg ok';
            } catch (err) {
              msg.className = 'hba-upload-msg err'; msg.textContent = err.message;
              A.toast(err.message, 'err');
            }
          }
          renderDrawer();
        }
      });

      document.getElementById('hbaDrawerBody').querySelectorAll('[data-hg-rm]').forEach(function (b) {
        b.onclick = function () {
          sync();
          var idx = parseInt(b.getAttribute('data-hg-rm'), 10);
          var g = s.gallery[idx];
          if (g && g.path) pendingDeletePaths.push(g.path);
          if (g && g.thumbnail_path) pendingDeletePaths.push(g.thumbnail_path);
          s.gallery.splice(idx, 1);
          renderDrawer();
        };
      });
      document.getElementById('hbaDrawerBody').querySelectorAll('[data-hg-mv]').forEach(function (b) {
        b.onclick = function () {
          sync();
          var idx = parseInt(b.getAttribute('data-hg-mv'), 10);
          var dir = parseInt(b.getAttribute('data-dir'), 10);
          var sw = idx + dir;
          if (sw < 0 || sw >= s.gallery.length) return;
          var tmp = s.gallery[idx]; s.gallery[idx] = s.gallery[sw]; s.gallery[sw] = tmp;
          renderDrawer();
        };
      });

      document.getElementById('hdCancel').onclick = A.closeDrawer;
      document.getElementById('hdSave').onclick = async function () {
        if (_inFlight.heroSave) return;
        sync();
        if (!s.title) { A.toast('Title is required.', 'err'); return; }
        if (s.cta_url && !/^(https?:\/\/|\/(?!\/)|#)/i.test(s.cta_url)) {
          A.toast('CTA URL must start with https://, http://, /, or #', 'err');
          return;
        }
        var btn = document.getElementById('hdSave');
        _inFlight.heroSave = true;
        if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
        try {
          var payload = {
            content_key: s.content_key,
            content_type: 'hero_slide',
            eyebrow: s.eyebrow || null,
            title: s.title,
            subtitle: s.subtitle || null,
            badge_text: s.badge_text || null,
            cta_label: s.cta_label || null,
            cta_url: s.cta_url || null,
            secondary_cta_label: s.secondary_cta_label || null,
            secondary_cta_url: s.secondary_cta_url || null,
            gallery: s.gallery || [],
            metadata: s.metadata || {},
            sort_order: s.sort_order,
            is_active: s.is_active,
            updated_by: userEmail()
          };
          var res = isNew
            ? await A.client().from('site_content').insert(payload)
            : await A.client().from('site_content').update(payload).eq('id', s.id);
          if (res.error) { A.toast(res.error.message, 'err'); return; }
          if (pendingDeletePaths.length) await M.safeRemoveStoragePaths(pendingDeletePaths, M.PUBLIC_BUCKET);
          A.closeDrawer();
          A.toast('Hero slide saved!', 'ok');
          loadAll();
        } finally {
          _inFlight.heroSave = false;
          if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Slide'; }
        }
      };
    }
    renderDrawer();
  }

  function renderPromo() {
    var wrap = document.getElementById('cntPromoBody');
    if (state.errors.content) {
      wrap.innerHTML = '<div class="hba-alert warn">Failed to load promo banner. (' + A.esc(state.errors.content) + ') <button type="button" class="hba-btn hba-btn-sm" data-cnt-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var p = state.content.find(function (x) { return x.content_key === 'promo_banner'; }) || {
      content_key: 'promo_banner', content_type: 'promo_banner', title: '', subtitle: '', cta_label: '', cta_url: '', is_active: false
    };
    wrap.innerHTML =
      '<form id="promoForm" class="hba-form-grid">' +
        '<div class="hba-field hba-form-full"><label class="hba-check"><input type="checkbox" id="pmActive" ' + (p.is_active ? 'checked' : '') + ' /> Show Promotional Banner on Homepage</label></div>' +
        '<div class="hba-field hba-form-full"><label>Banner Message</label><input id="pmText" class="hba-input" value="' + A.esc(p.subtitle || '') + '" placeholder="Use code WELCOME10 for 10% off!" /></div>' +
        '<div class="hba-field"><label>Button Label</label><input id="pmCtaL" class="hba-input" value="' + A.esc(p.cta_label || '') + '" placeholder="Shop Now" /></div>' +
        '<div class="hba-field"><label>Button URL</label><input id="pmCtaU" class="hba-input" value="' + A.esc(p.cta_url || '') + '" placeholder="/products.html" /></div>' +
        '<div class="hba-form-full"><button type="submit" class="hba-btn hba-btn-honey">Save Promo Banner</button></div>' +
      '</form>';
    document.getElementById('promoForm').addEventListener('submit', async function (ev) {
      ev.preventDefault();
      if (_inFlight.promo) return;
      var pmCtaU = document.getElementById('pmCtaU').value.trim();
      if (pmCtaU && !/^(https?:\/\/|\/(?!\/)|#)/i.test(pmCtaU)) {
        A.toast('Promo CTA URL must start with https://, http://, /, or #', 'err');
        return;
      }
      var btn = ev.currentTarget.querySelector('button[type="submit"]');
      _inFlight.promo = true;
      if (btn) { btn.disabled = true; btn.textContent = 'Saving…'; }
      try {
        var res = await A.client().from('site_content').upsert({
          content_key: 'promo_banner',
          content_type: 'promo_banner',
          subtitle: document.getElementById('pmText').value.trim(),
          cta_label: document.getElementById('pmCtaL').value.trim() || null,
          cta_url: pmCtaU || null,
          is_active: document.getElementById('pmActive').checked,
          updated_by: userEmail()
        }, { onConflict: 'content_key' });
        if (res.error) { A.toast(res.error.message, 'err'); return; }
        A.toast('Promo banner saved!', 'ok');
        loadAll();
      } finally {
        _inFlight.promo = false;
        if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = 'Save Promo Banner'; }
      }
    });
  }

  function renderSections() {
    var wrap = document.getElementById('cntSectionsBody');
    if (state.errors.content) {
      wrap.innerHTML = '<div class="hba-alert warn">Failed to load section headers. (' + A.esc(state.errors.content) + ') <button type="button" class="hba-btn hba-btn-sm" data-cnt-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    var secs = state.content.filter(function (x) { return x.content_type === 'section_header'; });
    if (!secs.length) { wrap.innerHTML = '<div class="hba-empty">No section headers found.</div>'; return; }
    wrap.innerHTML = secs.map(function (s) {
      var limit = (s.metadata && s.metadata.limit) || 4;
      return '<div class="hba-repeater-card">' +
        '<div class="hba-form-grid">' +
          '<div class="hba-field"><label>Heading (' + A.esc(s.content_key) + ')</label><input class="hba-input" data-sec-title="' + A.esc(s.id) + '" value="' + A.esc(s.title || '') + '" /></div>' +
          '<div class="hba-field"><label>Button Label</label><input class="hba-input" data-sec-cta="' + A.esc(s.id) + '" value="' + A.esc(s.cta_label || '') + '" /></div>' +
          '<div class="hba-field"><label>Subtitle</label><input class="hba-input" data-sec-sub="' + A.esc(s.id) + '" value="' + A.esc(s.subtitle || '') + '" /></div>' +
          '<div class="hba-field"><label>Homepage Card Limit</label><input type="number" min="1" max="20" class="hba-input" data-sec-lim="' + A.esc(s.id) + '" value="' + limit + '" /></div>' +
        '</div>' +
        '<button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-sec-save="' + A.esc(s.id) + '">Save Section</button>' +
      '</div>';
    }).join('');
    wrap.querySelectorAll('[data-sec-save]').forEach(function (b) {
      b.onclick = async function () {
        var id = b.getAttribute('data-sec-save');
        if (!id || _secInFlight[id]) return;
        var orig = secs.find(function (x) { return x.id === id; });
        var limRaw = parseInt(document.querySelector('[data-sec-lim="' + id + '"]').value, 10);
        if (!Number.isFinite(limRaw) || limRaw < 1 || limRaw > 20) {
          A.toast('Card limit must be between 1 and 20.', 'err'); return;
        }
        _secInFlight[id] = true;
        b.disabled = true;
        try {
          var res = await A.client().from('site_content').update({
            title: document.querySelector('[data-sec-title="' + id + '"]').value.trim(),
            subtitle: document.querySelector('[data-sec-sub="' + id + '"]').value.trim(),
            cta_label: document.querySelector('[data-sec-cta="' + id + '"]').value.trim(),
            metadata: Object.assign({}, orig.metadata || {}, { limit: limRaw }),
            updated_by: userEmail()
          }).eq('id', id);
          if (res.error) { A.toast(res.error.message, 'err'); return; }
          A.toast('Section header updated!', 'ok');
          loadAll();
        } finally {
          delete _secInFlight[id];
          if (b.isConnected) b.disabled = false;
        }
      };
    });
  }

  function renderCategories() {
    var wrap = document.getElementById('cntCategoriesBody');
    if (state.errors.categories) {
      wrap.innerHTML = '<div class="hba-alert warn">Failed to load categories. (' + A.esc(state.errors.categories) + ') <button type="button" class="hba-btn hba-btn-sm" data-cnt-retry style="margin-left:8px;">Retry</button></div>';
      bindRetry(wrap);
      return;
    }
    if (!state.categories.length) { wrap.innerHTML = '<div class="hba-empty">No categories found.</div>'; return; }
    wrap.innerHTML = state.categories.map(function (c) {
      return '<div class="hba-repeater-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;">' +
          '<strong>' + A.esc((c.icon ? c.icon + ' ' : '') + c.label) + '</strong>' +
          '<span class="hba-cell-sub">' + A.esc(c.slug) + '</span>' +
        '</div>' +
        '<div class="hba-form-grid">' +
          '<div class="hba-field hba-form-full"><label>Collection Description</label><textarea class="hba-textarea" style="min-height:54px;" data-cc-desc="' + A.esc(c.slug) + '">' + A.esc(c.description || '') + '</textarea></div>' +
          '<div class="hba-field"><label>Banner Image</label>' +
            (c.banner_url ? '<img src="' + A.esc(imgSrc(c.banner_url)) + '" style="width:100%;max-height:110px;object-fit:cover;border-radius:8px;margin-bottom:6px;border:1px solid var(--border);" />' : '') +
            '<input type="file" accept="image/jpeg,image/png,image/webp" class="hba-input" data-cc-banner="' + A.esc(c.slug) + '" /></div>' +
          '<div class="hba-field"><label>Thumbnail Image</label>' +
            (c.thumbnail_url ? '<img src="' + A.esc(imgSrc(c.thumbnail_url)) + '" style="width:90px;height:90px;object-fit:cover;border-radius:8px;margin-bottom:6px;border:1px solid var(--border);" />' : '') +
            '<input type="file" accept="image/jpeg,image/png,image/webp" class="hba-input" data-cc-thumb="' + A.esc(c.slug) + '" /></div>' +
        '</div>' +
        '<button type="button" class="hba-btn hba-btn-sm hba-btn-primary" data-cc-save="' + A.esc(c.slug) + '">Save Collection</button>' +
      '</div>';
    }).join('');

    wrap.querySelectorAll('[data-cc-banner]').forEach(function (inp) {
      inp.onchange = async function () {
        var file = inp.files && inp.files[0]; if (!file) return;
        var slug = inp.getAttribute('data-cc-banner');
        var cat = state.categories.find(function (x) { return x.slug === slug; });
        try {
          A.toast('Compressing & uploading banner…');
          var up = await M.uploadProductImage(file, { categorySlug: 'categories', contentKey: slug + '-banner', preset: 'banner', altText: cat.label });
          var oldPath = cat.banner_path;
          var r = await A.client().from('product_categories').update({ banner_url: up.public_url, banner_path: up.storage_path }).eq('slug', slug);
          if (r.error) throw r.error;
          if (oldPath) await M.safeRemoveStoragePaths([oldPath], M.PUBLIC_BUCKET);
          A.toast('Banner updated!', 'ok');
          loadAll();
        } catch (err) { A.toast(err.message, 'err'); }
      };
    });
    wrap.querySelectorAll('[data-cc-thumb]').forEach(function (inp) {
      inp.onchange = async function () {
        var file = inp.files && inp.files[0]; if (!file) return;
        var slug = inp.getAttribute('data-cc-thumb');
        var cat = state.categories.find(function (x) { return x.slug === slug; });
        try {
          A.toast('Compressing & uploading thumbnail…');
          var up = await M.uploadProductImage(file, { categorySlug: 'categories', contentKey: slug + '-thumb', preset: 'category', altText: cat.label });
          var oldPath = cat.thumbnail_path;
          var r = await A.client().from('product_categories').update({ thumbnail_url: up.public_url, thumbnail_path: up.storage_path }).eq('slug', slug);
          if (r.error) throw r.error;
          if (oldPath) await M.safeRemoveStoragePaths([oldPath], M.PUBLIC_BUCKET);
          A.toast('Thumbnail updated!', 'ok');
          loadAll();
        } catch (err) { A.toast(err.message, 'err'); }
      };
    });
    wrap.querySelectorAll('[data-cc-save]').forEach(function (b) {
      b.onclick = async function () {
        var slug = b.getAttribute('data-cc-save');
        if (!slug || _catInFlight[slug]) return;
        _catInFlight[slug] = true;
        b.disabled = true;
        try {
          var desc = document.querySelector('[data-cc-desc="' + slug + '"]').value.trim();
          var r = await A.client().from('product_categories').update({ description: desc }).eq('slug', slug);
          if (r.error) { A.toast(r.error.message, 'err'); return; }
          A.toast('Collection description saved!', 'ok');
          loadAll();
        } finally {
          delete _catInFlight[slug];
          if (b.isConnected) b.disabled = false;
        }
      };
    });
  }

  A.onReady(function () {
    document.querySelectorAll('[data-cnt-tab]').forEach(function (b) {
      b.addEventListener('click', function () { global.location.hash = b.getAttribute('data-cnt-tab'); });
    });
    global.addEventListener('hashchange', setTabFromHash);
    setTabFromHash();
    document.getElementById('cntAddHeroBtn').addEventListener('click', function () { openHeroDrawer(null); });
    loadAll();
  });
})(window);
