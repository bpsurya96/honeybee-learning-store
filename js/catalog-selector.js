/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning Store (v2) — Guided Homepage Selector
   Selection sequence:
     1. Theme
     2. Age group (exact labels: 2–5 years, 5–8 years, 8–12 years)
     3. Book type (Standard vs Customized)
     4. Price summary, personalization (only if Customized), Add to Cart
   Reads live inventory from Supabase v2; falls back safely to
   data/v2_sample_catalog.json before Supabase is configured.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var AGE_BANDS = [
    { id: '2-5', label: '2–5 years', desc: 'Tracing, colouring, phonics & playful early math' },
    { id: '5-8', label: '5–8 years', desc: 'Reading fluency, logic puzzles, writing & math skills' },
    { id: '8-12', label: '8–12 years', desc: 'Brain teasers, comprehension & independent mastery' }
  ];

  var MAX_PHOTO_BYTES = 5 * 1024 * 1024;
  var ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

  var state = {
    themes: [],
    variants: [],
    isSampleSource: false,
    categoryFilter: 'all',
    selectedThemeId: null,
    selectedAgeBand: null,
    selectedBookType: null,
    childName: '',
    photoFile: null,
    photoPreviewUrl: '',
    uploadedPhotoPath: '',
    personalisationStartedFired: false
  };

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  function trackSafe(eventName, meta, dedupeKey) {
    try {
      if (global.HBLTracker && typeof global.HBLTracker.track === 'function') {
        global.HBLTracker.track(eventName, {
          dedupeKey: dedupeKey,
          metadata: meta || {}
        });
      }
    } catch (_) {}
  }

  function getTheme(id) {
    return state.themes.find(function (t) { return t.id === id; }) || null;
  }

  function getVariantsForTheme(themeId) {
    return state.variants.filter(function (v) { return v.theme_id === themeId && v.is_active !== false; });
  }

  function getVariant(themeId, ageBand, bookType) {
    return state.variants.find(function (v) {
      return v.theme_id === themeId && v.age_band === ageBand && v.book_type === bookType && v.is_active !== false;
    }) || null;
  }

  async function loadCatalog() {
    var sourceBadge = global.document.getElementById('v2SourceBadge');
    if (global.HBLAuth && global.HBLAuth.isConfigured()) {
      try {
        var client = global.HBLAuth.getClient();
        var tRes = await client.from('themes').select('*').eq('is_active', true).order('sort_order', { ascending: true });
        var vRes = await client.from('product_variants').select('*').eq('is_active', true);
        if (!tRes.error && !vRes.error && Array.isArray(tRes.data) && tRes.data.length) {
          state.themes = tRes.data;
          state.variants = vRes.data || [];
          state.isSampleSource = state.variants.some(function (v) { return v.is_sample_price; });
          if (sourceBadge) {
            sourceBadge.style.display = state.isSampleSource ? 'inline-flex' : 'none';
            sourceBadge.textContent = 'ℹ️ Connected to live inventory · Some sample prices awaiting update in Admin';
          }
          renderAll();
          return;
        }
      } catch (e) {
        console.warn('Falling back to sample catalog JSON:', e);
      }
    }

    try {
      var res = await global.fetch('data/v2_sample_catalog.json');
      var json = await res.json();
      state.themes = json.themes || [];
      state.variants = json.variants || [];
      state.isSampleSource = true;
      if (sourceBadge) {
        sourceBadge.style.display = 'inline-flex';
        sourceBadge.textContent = 'ℹ️ Example prices shown for preview — editable anytime in Admin Inventory';
      }
    } catch (err) {
      var grid = global.document.getElementById('v2ThemeGrid');
      if (grid) grid.innerHTML = '<p class="v2-error">Could not load themes right now. Please refresh.</p>';
      return;
    }
    renderAll();
  }

  function renderStepper() {
    var theme = getTheme(state.selectedThemeId);
    var variant = (theme && state.selectedAgeBand && state.selectedBookType)
      ? getVariant(theme.id, state.selectedAgeBand, state.selectedBookType)
      : null;

    var steps = [
      { id: 'v2Chip1', done: Boolean(theme), active: !theme, text: theme ? theme.name : 'Pick a theme' },
      { id: 'v2Chip2', done: Boolean(state.selectedAgeBand), active: Boolean(theme && !state.selectedAgeBand), text: state.selectedAgeBand ? (state.selectedAgeBand.replace('-', '–') + ' years') : 'Choose age band' },
      { id: 'v2Chip3', done: Boolean(state.selectedBookType), active: Boolean(state.selectedAgeBand && !state.selectedBookType), text: state.selectedBookType ? (state.selectedBookType === 'customized' ? 'Customized' : 'Standard') : 'Standard / Customized' },
      { id: 'v2Chip4', done: Boolean(variant), active: Boolean(variant), text: variant ? ('₹' + Number(variant.price_inr).toLocaleString('en-IN')) : 'Price & cart' }
    ];

    steps.forEach(function (s) {
      var el = global.document.getElementById(s.id);
      if (!el) return;
      el.classList.toggle('done', s.done);
      el.classList.toggle('active', s.active);
      var span = el.querySelector('span');
      if (span) span.textContent = s.text;
    });
  }

  function renderThemes() {
    var grid = global.document.getElementById('v2ThemeGrid');
    if (!grid) return;

    var list = state.themes.filter(function (t) {
      return state.categoryFilter === 'all' || t.category === state.categoryFilter;
    });

    grid.innerHTML = list.map(function (t) {
      var vars = getVariantsForTheme(t.id);
      var bands = AGE_BANDS.filter(function (b) {
        return vars.some(function (v) { return v.age_band === b.id; });
      }).map(function (b) { return b.id.replace('-', '–'); });
      var hasStd = vars.some(function (v) { return v.book_type === 'standard'; });
      var hasCust = vars.some(function (v) { return v.book_type === 'customized'; });
      var isSel = state.selectedThemeId === t.id;

      return '<button type="button" class="v2-theme-card' + (isSel ? ' selected' : '') + '" data-theme-id="' + esc(t.id) + '" aria-pressed="' + (isSel ? 'true' : 'false') + '">' +
        '<div class="v2-theme-img-wrap">' +
          '<img src="' + esc(t.image_url) + '" alt="' + esc(t.name) + '" loading="lazy" onerror="this.src=\'images/logo/logo.png\'" />' +
          (t.badge ? '<span class="v2-theme-badge">' + esc(t.badge) + '</span>' : '') +
          (isSel ? '<span class="v2-theme-check" aria-hidden="true">✓</span>' : '') +
        '</div>' +
        '<div class="v2-theme-body">' +
          '<div class="v2-theme-name">' + esc(t.fallback_emoji || '') + ' ' + esc(t.name) + '</div>' +
          '<div class="v2-theme-desc">' + esc(t.short_desc || '') + '</div>' +
          '<div class="v2-theme-tags">' +
            (bands.length ? '<span class="v2-mini-tag">Ages ' + esc(bands.join(', ')) + '</span>' : '<span class="v2-mini-tag">No variants</span>') +
            (hasStd ? '<span class="v2-mini-tag std">Standard</span>' : '') +
            (hasCust ? '<span class="v2-mini-tag cust">Customized</span>' : '') +
          '</div>' +
        '</div>' +
      '</button>';
    }).join('');

    grid.querySelectorAll('[data-theme-id]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var tid = btn.getAttribute('data-theme-id');
        if (state.selectedThemeId !== tid) {
          state.selectedThemeId = tid;
          state.selectedAgeBand = null;
          state.selectedBookType = null;
          var t = getTheme(tid);
          if (t) {
            trackSafe('theme_selected', { theme_id: t.slug }, 'theme_' + t.slug);
          }
        }
        renderAll();
        var step2 = global.document.getElementById('v2Step2');
        if (step2) step2.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  }

  function renderAgeBands() {
    var panel = global.document.getElementById('v2Step2');
    var grid = global.document.getElementById('v2AgeGrid');
    var sub = global.document.getElementById('v2Step2Sub');
    if (!panel || !grid) return;

    var theme = getTheme(state.selectedThemeId);
    panel.classList.toggle('locked', !theme);

    if (!theme) {
      if (sub) sub.textContent = 'Select a theme in Step 1 first.';
      grid.innerHTML = AGE_BANDS.map(function (b) {
        return '<button type="button" class="v2-option-card" disabled>' +
          '<div class="v2-option-title">' + esc(b.label) + '</div>' +
          '<div class="v2-option-desc">' + esc(b.desc) + '</div>' +
        '</button>';
      }).join('');
      return;
    }

    if (sub) sub.textContent = 'Choose the best age band for ' + theme.name + ' (if your child is 5 or 8, pick whichever band fits their level best).';

    var themeVars = getVariantsForTheme(theme.id);
    grid.innerHTML = AGE_BANDS.map(function (b) {
      var matching = themeVars.filter(function (v) { return v.age_band === b.id; });
      var available = matching.length > 0;
      var inStock = matching.some(function (v) { return Number(v.stock_qty) > 0; });
      var minPrice = available ? Math.min.apply(null, matching.map(function (v) { return Number(v.price_inr); })) : null;
      var isSel = state.selectedAgeBand === b.id;

      return '<button type="button" class="v2-option-card' + (isSel ? ' selected' : '') + '" data-age-band="' + esc(b.id) + '" ' + (!available ? 'disabled' : '') + ' aria-pressed="' + (isSel ? 'true' : 'false') + '">' +
        '<div class="v2-option-title">' + esc(b.label) + '</div>' +
        '<div class="v2-option-desc">' + esc(b.desc) + '</div>' +
        (available
          ? '<div class="v2-option-price">' + (inStock ? ('From ₹' + minPrice.toLocaleString('en-IN')) : 'Out of stock') + '</div>'
          : '<div class="v2-option-unavail">Not available for this theme</div>') +
      '</button>';
    }).join('');

    grid.querySelectorAll('[data-age-band]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var band = btn.getAttribute('data-age-band');
        if (state.selectedAgeBand !== band) {
          state.selectedAgeBand = band;
          state.selectedBookType = null;
          trackSafe('age_group_selected', { theme_id: theme.slug, age_group: band }, 'age_' + theme.slug + '_' + band);
        }
        renderAll();
        var step3 = global.document.getElementById('v2Step3');
        if (step3) step3.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  }

  function renderBookTypes() {
    var panel = global.document.getElementById('v2Step3');
    var grid = global.document.getElementById('v2TypeGrid');
    var sub = global.document.getElementById('v2Step3Sub');
    if (!panel || !grid) return;

    var theme = getTheme(state.selectedThemeId);
    var ready = Boolean(theme && state.selectedAgeBand);
    panel.classList.toggle('locked', !ready);

    if (!ready) {
      if (sub) sub.textContent = 'Select a theme and age band first.';
      grid.innerHTML =
        '<button type="button" class="v2-option-card" disabled><div class="v2-option-title">📘 Standard</div><div class="v2-option-desc">Regular book — no name or photo personalization required.</div></button>' +
        '<button type="button" class="v2-option-card" disabled><div class="v2-option-title">✨ Customized</div><div class="v2-option-desc">Personalized with your child\'s name and photo.</div></button>';
      return;
    }

    if (sub) sub.textContent = 'For ' + theme.name + ' · ' + state.selectedAgeBand.replace('-', '–') + ' years:';

    var options = [
      {
        type: 'standard',
        title: '📘 Standard',
        desc: 'Regular book with no child-specific personalization. Ready to order straight away.'
      },
      {
        type: 'customized',
        title: '✨ Customized',
        desc: 'Personalized with your child\'s name and photo. Our team prepares a custom cover just for your little one.'
      }
    ];

    grid.innerHTML = options.map(function (opt) {
      var v = getVariant(theme.id, state.selectedAgeBand, opt.type);
      var available = Boolean(v);
      var inStock = Boolean(v && Number(v.stock_qty) > 0);
      var isSel = state.selectedBookType === opt.type;

      return '<button type="button" class="v2-option-card' + (isSel ? ' selected' : '') + '" data-book-type="' + esc(opt.type) + '" ' + (!available || !inStock ? 'disabled' : '') + ' aria-pressed="' + (isSel ? 'true' : 'false') + '">' +
        '<div class="v2-option-title">' + esc(opt.title) + '</div>' +
        '<div class="v2-option-desc">' + esc(opt.desc) + '</div>' +
        (available
          ? (inStock
            ? '<div class="v2-option-price">₹' + Number(v.price_inr).toLocaleString('en-IN') + (v.is_sample_price ? ' <span style="font-size:0.72rem;color:#1e40af;font-weight:800;">(sample)</span>' : '') + '</div>'
            : '<div class="v2-option-unavail">Out of stock</div>')
          : '<div class="v2-option-unavail">Not available for this combination</div>') +
      '</button>';
    }).join('');

    grid.querySelectorAll('[data-book-type]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var bt = btn.getAttribute('data-book-type');
        state.selectedBookType = bt;
        var v = getVariant(theme.id, state.selectedAgeBand, bt);
        trackSafe('book_type_selected', {
          theme_id: theme.slug,
          age_group: state.selectedAgeBand,
          book_type: bt,
          product_id: v ? String(v.sku || v.id) : undefined
        }, 'bt_' + theme.slug + '_' + state.selectedAgeBand + '_' + bt);
        renderAll();
        var step4 = global.document.getElementById('v2Step4');
        if (step4) step4.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    });
  }

  function renderSummary() {
    var panel = global.document.getElementById('v2Step4');
    var container = global.document.getElementById('v2SummaryContainer');
    if (!panel || !container) return;

    var theme = getTheme(state.selectedThemeId);
    var variant = (theme && state.selectedAgeBand && state.selectedBookType)
      ? getVariant(theme.id, state.selectedAgeBand, state.selectedBookType)
      : null;

    panel.classList.toggle('locked', !variant);
    if (!variant) {
      container.innerHTML = '<p style="color:#64748b;font-weight:700;margin:0;">Complete Steps 1–3 to see the exact price, personalization options, and Add to Cart button.</p>';
      return;
    }

    var stock = Number(variant.stock_qty) || 0;
    var lowThresh = Number(variant.low_stock_threshold) || 5;
    var stockClass = stock <= 0 ? 'out' : (stock <= lowThresh ? 'low' : '');
    var stockLabel = stock <= 0 ? 'Out of stock' : (stock <= lowThresh ? ('Only ' + stock + ' left') : 'In stock (' + stock + ')');
    var freebiesHtml = Array.isArray(variant.freebies) && variant.freebies.length
      ? '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;">' + variant.freebies.map(function (f) { return '<span class="v2-mini-tag">' + esc(f) + '</span>'; }).join('') + '</div>'
      : '';

    var persHtml = '';
    if (variant.book_type === 'customized') {
      var previewHtml = state.photoPreviewUrl
        ? '<div class="v2-photo-preview-row">' +
            '<img src="' + esc(state.photoPreviewUrl) + '" alt="Selected child photo preview" />' +
            '<div style="flex:1;min-width:0;">' +
              '<div style="font-weight:800;font-size:0.84rem;color:#1a6b3c;">✅ Photo ready (' + esc(state.photoFile ? state.photoFile.name : 'Selected') + ')</div>' +
              '<div style="font-size:0.75rem;color:#64748b;">Stored privately — never public or sent in analytics/email.</div>' +
            '</div>' +
            '<button type="button" id="v2ReplacePhotoBtn" class="v2-btn-secondary" style="padding:7px 12px;font-size:0.78rem;">Replace</button>' +
          '</div>'
        : '';

      persHtml =
        '<div class="v2-pers-box">' +
          '<h4 style="font-family:Fredoka One,cursive;color:#be185d;margin:0 0 6px;font-size:1.15rem;">✨ Personalize Your Customized Book</h4>' +
          '<p style="font-size:0.82rem;color:#6b7280;margin:0 0 14px;">Both your child\'s name and photo are required. Photos are kept strictly private.</p>' +
          '<div class="v2-field">' +
            '<label for="v2ChildName">Child\'s Name *</label>' +
            '<input type="text" id="v2ChildName" class="v2-input" maxlength="40" placeholder="Enter child\'s name (e.g. Aarav, Diya)" value="' + esc(state.childName) + '" />' +
          '</div>' +
          '<div class="v2-field">' +
            '<label for="v2ChildPhoto">Child\'s Photo * (JPEG, PNG, or WebP · Max 5 MB)</label>' +
            '<input type="file" id="v2ChildPhoto" class="v2-input" accept="image/jpeg,image/png,image/webp" ' + (state.photoPreviewUrl ? 'style="display:none;"' : '') + ' />' +
            previewHtml +
          '</div>' +
          '<p id="v2PersError" class="v2-error" style="display:none;"></p>' +
        '</div>';
    } else {
      persHtml =
        '<div class="v2-summary-box" style="background:#eef8f1;border-color:#b7dfc4;">' +
          '<h4 style="font-family:Fredoka One,cursive;color:#1a6b3c;margin:0 0 6px;font-size:1.15rem;">📘 Standard Edition Selected</h4>' +
          '<p style="font-size:0.86rem;color:#374151;margin:0;">No child name or photo is needed for the Standard edition. Ready to add directly to your cart!</p>' +
        '</div>';
    }

    container.innerHTML =
      '<div class="v2-summary-grid">' +
        '<div class="v2-summary-box">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">' +
            '<span class="v2-stock-pill ' + stockClass + '">' + esc(stockLabel) + '</span>' +
            (variant.is_sample_price ? '<span style="font-size:0.74rem;font-weight:800;color:#1e40af;">Sample Price</span>' : '') +
          '</div>' +
          '<div class="v2-summary-row"><span>Theme</span><strong>' + esc(theme.name) + '</strong></div>' +
          '<div class="v2-summary-row"><span>Age Group</span><strong>' + esc(variant.age_band.replace('-', '–')) + ' years</strong></div>' +
          '<div class="v2-summary-row"><span>Book Type</span><strong>' + (variant.book_type === 'customized' ? 'Customized (Name + Photo)' : 'Standard') + '</strong></div>' +
          '<div class="v2-summary-row"><span>Format</span><strong>' + esc(variant.format_label + ' · ' + (variant.pages_info || '')) + '</strong></div>' +
          '<div style="margin:14px 0 8px;">' +
            '<span class="v2-summary-price">₹' + Number(variant.price_inr).toLocaleString('en-IN') + '</span>' +
            (variant.mrp_inr && Number(variant.mrp_inr) > Number(variant.price_inr) ? '<span class="v2-mrp">₹' + Number(variant.mrp_inr).toLocaleString('en-IN') + '</span>' : '') +
          '</div>' +
          freebiesHtml +
          '<button type="button" id="v2AddToCartBtn" class="v2-btn-primary" style="width:100%;margin-top:16px;" ' + (stock <= 0 ? 'disabled' : '') + '>Add to Cart 🛒</button>' +
          '<p style="font-size:0.78rem;color:#64748b;margin:8px 0 0;text-align:center;">No payment now · Google Sign-In required only when placing the order.</p>' +
        '</div>' +
        persHtml +
      '</div>';

    var nameInput = global.document.getElementById('v2ChildName');
    if (nameInput) {
      nameInput.addEventListener('input', function () {
        state.childName = nameInput.value;
        if (!state.personalisationStartedFired && state.childName.trim()) {
          state.personalisationStartedFired = true;
          trackSafe('personalisation_started', {
            theme_id: theme.slug,
            age_group: variant.age_band,
            book_type: variant.book_type,
            product_id: String(variant.sku || variant.id)
          }, 'ps_' + theme.slug + '_' + variant.age_band);
        }
      });
    }

    var photoInput = global.document.getElementById('v2ChildPhoto');
    var replaceBtn = global.document.getElementById('v2ReplacePhotoBtn');
    if (replaceBtn && photoInput) {
      replaceBtn.addEventListener('click', function () {
        photoInput.click();
      });
    }
    if (photoInput) {
      photoInput.addEventListener('change', function () {
        var errEl = global.document.getElementById('v2PersError');
        if (errEl) errEl.style.display = 'none';
        var file = photoInput.files && photoInput.files[0];
        if (!file) return;

        if (ALLOWED_TYPES.indexOf(file.type) === -1) {
          if (errEl) {
            errEl.textContent = 'Invalid file format. Please upload a JPEG, PNG, or WebP image.';
            errEl.style.display = 'block';
          }
          photoInput.value = '';
          return;
        }
        if (file.size > MAX_PHOTO_BYTES) {
          if (errEl) {
            errEl.textContent = 'Photo is too large (max 5 MB). Please choose a smaller image.';
            errEl.style.display = 'block';
          }
          photoInput.value = '';
          return;
        }

        if (state.photoPreviewUrl) {
          try { URL.revokeObjectURL(state.photoPreviewUrl); } catch (_) {}
        }
        state.photoFile = file;
        state.uploadedPhotoPath = '';
        state.photoPreviewUrl = URL.createObjectURL(file);

        if (!state.personalisationStartedFired) {
          state.personalisationStartedFired = true;
          trackSafe('personalisation_started', {
            theme_id: theme.slug,
            age_group: variant.age_band,
            book_type: variant.book_type,
            product_id: String(variant.sku || variant.id)
          }, 'ps_' + theme.slug + '_' + variant.age_band);
        }
        renderSummary();
      });
    }

    var addBtn = global.document.getElementById('v2AddToCartBtn');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        var errEl = global.document.getElementById('v2PersError');
        if (errEl) errEl.style.display = 'none';

        if (variant.book_type === 'customized') {
          var cleanName = (state.childName || '').trim();
          if (!cleanName) {
            if (errEl) {
              errEl.textContent = "Please enter your child's name for the customized book.";
              errEl.style.display = 'block';
            }
            if (nameInput) nameInput.focus();
            return;
          }
          if (!state.photoFile && !state.uploadedPhotoPath) {
            if (errEl) {
              errEl.textContent = "Please upload your child's photo (JPEG, PNG, or WebP, max 5 MB).";
              errEl.style.display = 'block';
            }
            return;
          }
          trackSafe('personalisation_completed', {
            theme_id: theme.slug,
            age_group: variant.age_band,
            book_type: variant.book_type,
            product_id: String(variant.sku || variant.id)
          }, 'pc_' + theme.slug + '_' + variant.age_band + '_' + Math.floor(Date.now() / 5000));
        }

        if (!global.HBLCart) return;
        global.HBLCart.addItem({
          item_kind: 'book_variant',
          variant_id: variant.id,
          theme_slug: theme.slug,
          title: theme.name + ' (' + variant.format_label + ')',
          age_band: variant.age_band,
          book_type: variant.book_type,
          unit_price_inr: Number(variant.price_inr),
          quantity: 1,
          image_url: theme.image_url,
          child_name: variant.book_type === 'customized' ? state.childName.trim() : null,
          child_photo_path: state.uploadedPhotoPath || null,
          photo_token: variant.book_type === 'customized' ? String(Date.now()) : ''
        }, variant.book_type === 'customized' ? state.photoFile : null);
      });
    }
  }

  function renderAll() {
    renderStepper();
    renderThemes();
    renderAgeBands();
    renderBookTypes();
    renderSummary();
  }

  function bindCategoryPills() {
    global.document.querySelectorAll('[data-v2-cat]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.categoryFilter = btn.getAttribute('data-v2-cat') || 'all';
        global.document.querySelectorAll('[data-v2-cat]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderThemes();
      });
    });

    ['v2Chip1', 'v2Chip2', 'v2Chip3', 'v2Chip4'].forEach(function (id, idx) {
      var chip = global.document.getElementById(id);
      if (chip) {
        chip.addEventListener('click', function () {
          var target = global.document.getElementById('v2Step' + (idx + 1));
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    });
  }

  function boot() {
    if (!global.document.getElementById('v2ThemeGrid')) return;
    bindCategoryPills();
    loadCatalog();
  }

  if (global.document.readyState === 'loading') {
    global.document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})(window);
