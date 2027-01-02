/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Dynamic Catalog Page Loader (/products.html)
   Single authoritative controller for search, category, price,
   sort, active filter chips, URL query sync, and live Supabase data.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var C = global.HBLCatalog;
  if (!C) return;

  var CAT_META = {
    theme_books:    { label: 'Theme Books', icon: '📚', cls: 'badge-custom' },
    ocean_kits:     { label: 'Ocean Kits', icon: '🌊', cls: 'badge-reusable' },
    divine_stories: { label: 'Divine Stories', icon: '🪔', cls: 'badge-divine' },
    return_gifts:   { label: 'Return Gifts', icon: '🎁', cls: 'badge-gift' },
    charts:         { label: 'Reusable Charts', icon: '📋', cls: 'badge-reusable' }
  };

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }
  function fmtINR(v) {
    return '₹' + Number(v || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  }
  function hasActiveVariations(p) {
    return Array.isArray(p.product_variations) && p.product_variations.some(function (v) { return v.is_active !== false; });
  }
  function productPrice(p) {
    return (p.category_slug === 'theme_books' || hasActiveVariations(p)) ? C.themeMinPrice(p) : C.effectivePrice(p.base_price, p.discount_price);
  }

  var state = { products: [], categories: [], loading: false, listenersBound: false };

  function isNetworkError(err) {
    if (!err) return false;
    var msg = String(err.message || err.details || err || '');
    return /failed to fetch|networkerror|load failed|fetch failed|network request failed|timed out|err_network|err_internet/i.test(msg);
  }

  function renderLoadError(grid, title, message, onRetry) {
    state.products = [];
    state.categories = [];
    var empty = document.getElementById('catalogEmptyState');
    var countEl = document.getElementById('gridResultCount');
    var liveBadge = document.getElementById('catalogLiveCount');
    var strip = document.getElementById('activeChipsStrip');
    if (empty) empty.style.display = 'none';
    if (strip) strip.style.display = 'none';
    if (countEl) countEl.textContent = 'Unavailable';
    if (liveBadge) liveBadge.textContent = '—';

    grid.innerHTML =
      '<div style="grid-column:1/-1;text-align:center;padding:56px 20px;background:#fff;border:1.5px solid var(--sf-border,#e5e7eb);border-radius:16px;" role="alert">' +
        '<h2 style="margin:0 0 8px;">' + esc(title) + '</h2>' +
        '<p style="color:var(--sf-muted,#6b7280);margin:0 0 18px;">' + esc(message) + '</p>' +
        '<button type="button" id="productsRetryBtn" class="sf-btn sf-btn-primary">Retry</button>' +
      '</div>';

    var btn = document.getElementById('productsRetryBtn');
    if (btn) {
      btn.addEventListener('click', function () {
        if (state.loading) return;
        btn.disabled = true;
        btn.textContent = 'Retrying…';
        onRetry();
      });
    }
  }

  function renderEmptyCatalog(grid) {
    state.products = [];
    state.categories = [];
    var empty = document.getElementById('catalogEmptyState');
    var countEl = document.getElementById('gridResultCount');
    var liveBadge = document.getElementById('catalogLiveCount');
    var strip = document.getElementById('activeChipsStrip');
    if (empty) empty.style.display = 'none';
    if (strip) strip.style.display = 'none';
    if (countEl) countEl.innerHTML = 'Showing <strong>0</strong> of 0 products';
    if (liveBadge) liveBadge.textContent = '0 Items';
    grid.innerHTML =
      '<div style="grid-column:1/-1;text-align:center;padding:56px 20px;background:#fff;border:1.5px dashed var(--sf-border-strong,#d1d5db);border-radius:16px;">' +
        '<p style="font-weight:700;color:var(--sf-muted,#6b7280);margin:0;">No products are currently available.</p>' +
      '</div>';
  }

  function parseFallbackFromDom(grid, catEl) {
    var cards = Array.from(grid.querySelectorAll('article.product-card'));
    var catSet = {};
    var parsed = cards.map(function (card, idx) {
      var cat = card.getAttribute('data-category') || 'other';
      catSet[cat] = true;
      var titleEl = card.querySelector('.card-title');
      var descEl = card.querySelector('.card-desc');
      var subEl = card.querySelector('.card-sub-label');
      var imgEl = card.querySelector('img.product-thumbnail');
      var linkEl = card.querySelector('a.card-media-box, a.btn-details');
      var mrpEl = card.querySelector('.price-mrp');
      var price = Number(card.getAttribute('data-price') || 0);
      var orig = mrpEl ? Number(String(mrpEl.textContent || '').replace(/[^0-9.]/g, '')) || price : price;
      var href = linkEl ? (linkEl.getAttribute('href') || '#') : '#';
      return {
        id: 'ssr-' + idx,
        slug: '',
        category_slug: cat,
        name: titleEl ? titleEl.textContent.trim() : (card.getAttribute('data-title') || 'Product'),
        short_description: descEl ? descEl.textContent.trim() : (card.getAttribute('data-desc') || ''),
        badge: subEl ? subEl.textContent.trim() : '',
        base_price: orig,
        discount_price: price < orig ? price : null,
        default_thumbnail_url: imgEl ? imgEl.getAttribute('src') : '',
        default_image_url: imgEl ? imgEl.getAttribute('src') : '',
        sort_order: idx,
        _ssrHref: href,
        _ssrHtml: card.outerHTML,
        attributes: {}
      };
    });
    var cats = Object.keys(catSet).map(function (slug) {
      var opt = catEl ? catEl.querySelector('option[value="' + slug + '"]') : null;
      var label = opt ? opt.textContent.replace(/\s*\(\d+\)\s*$/, '').trim() : (CAT_META[slug] ? CAT_META[slug].label : slug);
      return { slug: slug, label: label };
    });
    return { products: parsed, categories: cats };
  }

  function renderCard(p) {
    if (p._ssrHtml) return p._ssrHtml;
    var meta = CAT_META[p.category_slug] || { label: p.category_slug, icon: '📦', cls: 'badge-standard' };
    var hasVars = hasActiveVariations(p);
    var eff = productPrice(p);
    var orig = Number(p.base_price || 0);
    var thumb = p.default_thumbnail_url || p.default_image_url;
    var href = C.productHref(p.slug);
    var attrs = p.attributes || {};
    var desc = p.short_description || p.description || '';
    var hasDisc = !hasVars && eff < orig;
    var isDivine = p.category_slug === 'divine_stories';
    var isContain = isDivine || p.category_slug === 'return_gifts' || p.category_slug === 'charts';

    return '<article class="product-card' + (isDivine ? ' is-divine-card' : '') + '" data-category="' + esc(p.category_slug) + '" data-price="' + eff + '" data-title="' + esc(p.name.toLowerCase()) + '" data-desc="' + esc(desc.toLowerCase()) + '">' +
      '<a href="' + esc(href) + '" class="card-media-box' + (isContain ? ' is-contain' : '') + '" style="text-decoration:none;">' +
        '<span class="cat-badge ' + meta.cls + '">' + esc(meta.icon + ' ' + meta.label) + '</span>' +
        (hasDisc ? '<span class="discount-badge">' + Math.round(((orig - eff) / orig) * 100) + '% OFF</span>' : '') +
        (thumb
          ? '<div class="product-img-wrap"><img src="' + esc(C.resolveAssetUrl(thumb)) + '" alt="' + esc(p.name) + '" loading="lazy" class="product-thumbnail' + (isContain ? ' is-contain' : '') + '" onerror="this.style.display=\'none\';" /></div>'
          : '<div class="gift-art-cover"><span class="gift-art-emoji">' + esc(p.fallback_emoji || meta.icon) + '</span><span class="gift-art-text">' + esc(meta.label) + '</span></div>') +
      '</a>' +
      '<div class="card-details">' +
        '<span class="card-sub-label">' + esc(p.badge || attrs.series_name || attrs.age_group || meta.label) + '</span>' +
        '<h2 class="card-title" title="' + esc(p.name) + '">' + esc(p.name) + '</h2>' +
        '<p class="card-desc">' + esc(desc) + '</p>' +
        '<div class="card-price-row">' +
          '<div class="price-stack">' +
            '<span class="price-current">' + (hasVars ? 'From ' : '') + fmtINR(eff) + '</span>' +
            (hasDisc ? '<span class="price-mrp">' + fmtINR(orig) + '</span>' : '') +
          '</div>' +
          (p.min_order_qty > 1 ? '<span class="pack-note">MOQ ' + p.min_order_qty + '</span>' : '') +
        '</div>' +
        '<div class="card-actions-row">' +
          '<a href="' + esc(href) + '" class="btn-details" style="width:100%;"><span>View &amp; Order →</span></a>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function renderChips(cat, pr, q) {
    var strip = document.getElementById('activeChipsStrip');
    var listEl = document.getElementById('activeChipsList');
    if (!strip || !listEl) return;

    var chips = [];
    if (cat && cat !== 'all') {
      var found = state.categories.find(function (c) { return c.slug === cat; });
      chips.push({ type: 'category', label: 'Category: ' + (found ? found.label : cat) });
    }
    if (pr && pr !== 'all') {
      var pLabels = { 'under-100': 'Under ₹100', '100-300': '₹100 – ₹300', '300-500': '₹300 – ₹500', 'above-500': 'Above ₹500' };
      chips.push({ type: 'price', label: 'Price: ' + (pLabels[pr] || pr) });
    }
    if (q) {
      chips.push({ type: 'query', label: 'Search: "' + q + '"' });
    }

    if (chips.length) {
      strip.style.display = 'flex';
      listEl.innerHTML = chips.map(function (ch) {
        return '<span class="filter-chip">' + esc(ch.label) +
          ' <button type="button" class="filter-chip-remove" data-chip-type="' + esc(ch.type) + '" aria-label="Remove filter">✕</button></span>';
      }).join('');
    } else {
      strip.style.display = 'none';
      listEl.innerHTML = '';
    }
  }

  function syncUrl(cat, pr, sort, q) {
    try {
      var params = new URLSearchParams();
      if (cat && cat !== 'all') params.set('category', cat);
      if (pr && pr !== 'all') params.set('price', pr);
      if (sort && sort !== 'featured') params.set('sort', sort);
      if (q) params.set('q', q);
      var qs = params.toString();
      global.history.replaceState({}, '', global.location.pathname + (qs ? ('?' + qs) : ''));
    } catch (_) {}
  }

  function applyFilters() {
    var grid = document.getElementById('productsGrid');
    var empty = document.getElementById('catalogEmptyState');
    var countEl = document.getElementById('gridResultCount');
    var liveBadge = document.getElementById('catalogLiveCount');
    var searchEl = document.getElementById('productSearchInput');
    var clearBtn = document.getElementById('clearSearchBtn');
    var catEl = document.getElementById('categoryFilter');
    var priceEl = document.getElementById('priceFilter');
    var sortEl = document.getElementById('sortFilter');

    var q = (searchEl ? searchEl.value : '').trim();
    var qLower = q.toLowerCase();
    var cat = catEl ? catEl.value : 'all';
    var pr = priceEl ? priceEl.value : 'all';
    var sort = sortEl ? sortEl.value : 'featured';

    if (clearBtn) clearBtn.style.display = q ? 'inline-flex' : 'none';

    var list = state.products.filter(function (p) {
      if (cat !== 'all' && p.category_slug !== cat) return false;
      var eff = productPrice(p);
      if (pr === 'under-100' && eff >= 100) return false;
      if (pr === '100-300' && (eff < 100 || eff > 300)) return false;
      if (pr === '300-500' && (eff < 300 || eff > 500)) return false;
      if (pr === 'above-500' && eff <= 500) return false;
      if (qLower) {
        var hay = (p.name + ' ' + (p.short_description || '') + ' ' + (p.badge || '') + ' ' + JSON.stringify(p.attributes || {})).toLowerCase();
        if (hay.indexOf(qLower) === -1) return false;
      }
      return true;
    });

    if (sort === 'price-asc') list.sort(function (a, b) { return productPrice(a) - productPrice(b); });
    else if (sort === 'price-desc') list.sort(function (a, b) { return productPrice(b) - productPrice(a); });
    else if (sort === 'name-asc') list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    else list.sort(function (a, b) { return (a.sort_order || 100) - (b.sort_order || 100); });

    if (grid) grid.innerHTML = list.map(renderCard).join('');
    if (empty) empty.style.display = list.length ? 'none' : 'block';
    if (countEl) countEl.innerHTML = 'Showing <strong>' + list.length + '</strong> of ' + state.products.length + ' products';
    if (liveBadge) liveBadge.textContent = state.products.length + ' Items';

    renderChips(cat, pr, q);
    syncUrl(cat, pr, sort, q);
  }

  function resetAll() {
    var searchEl = document.getElementById('productSearchInput');
    var catEl = document.getElementById('categoryFilter');
    var priceEl = document.getElementById('priceFilter');
    var sortEl = document.getElementById('sortFilter');
    if (searchEl) searchEl.value = '';
    if (catEl) catEl.value = 'all';
    if (priceEl) priceEl.value = 'all';
    if (sortEl) sortEl.value = 'featured';
    applyFilters();
  }

  function bindControlsOnce() {
    if (state.listenersBound) return;
    state.listenersBound = true;
    var catEl = document.getElementById('categoryFilter');
    var priceEl = document.getElementById('priceFilter');
    var searchEl = document.getElementById('productSearchInput');

    ['productSearchInput', 'categoryFilter', 'priceFilter', 'sortFilter'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener(id === 'productSearchInput' ? 'input' : 'change', applyFilters);
    });

    var clearBtn = document.getElementById('clearSearchBtn');
    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (searchEl) { searchEl.value = ''; searchEl.focus(); }
        applyFilters();
      });
    }

    ['resetFiltersBtn', 'emptyStateResetBtn', 'clearAllFiltersLink'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', resetAll);
    });

    var chipsList = document.getElementById('activeChipsList');
    if (chipsList) {
      chipsList.addEventListener('click', function (ev) {
        var btn = ev.target && ev.target.closest ? ev.target.closest('.filter-chip-remove') : null;
        if (!btn) return;
        var t = btn.getAttribute('data-chip-type');
        if (t === 'category' && catEl) catEl.value = 'all';
        else if (t === 'price' && priceEl) priceEl.value = 'all';
        else if (t === 'query' && searchEl) searchEl.value = '';
        applyFilters();
      });
    }
  }

  async function loadCatalog() {
    var grid = document.getElementById('productsGrid');
    if (!grid || state.loading) return;
    state.loading = true;

    if (!global.HBLAuth || !global.HBLAuth.getClient()) {
      state.loading = false;
      renderLoadError(
        grid,
        'Could not load products',
        'Unable to connect to our store service right now. Please try again.',
        loadCatalog
      );
      return;
    }

    var pRes, cRes;
    try {
      var results = await Promise.all([C.fetchProducts(), C.fetchCategories()]);
      pRes = results[0];
      cRes = results[1];
    } catch (err) {
      state.loading = false;
      renderLoadError(
        grid,
        isNetworkError(err) ? 'Connection error' : 'Could not load products',
        isNetworkError(err)
          ? 'Could not connect to load our catalog. Please check your internet connection and try again.'
          : 'We encountered a temporary server error while loading our catalog. Please try again.',
        loadCatalog
      );
      return;
    }
    state.loading = false;

    if (!pRes || pRes.error) {
      var pErr = pRes && pRes.error ? pRes.error : null;
      renderLoadError(
        grid,
        isNetworkError(pErr) ? 'Connection error' : 'Could not load products',
        isNetworkError(pErr)
          ? 'Could not connect to load our catalog. Please check your internet connection and try again.'
          : 'We encountered a temporary server error while loading our catalog. Please try again.',
        loadCatalog
      );
      return;
    }

    if (!Array.isArray(pRes.data)) {
      renderLoadError(
        grid,
        'Could not load products',
        'Received invalid catalog data from the server. Please try again.',
        loadCatalog
      );
      return;
    }

    if (!pRes.data.length) {
      renderEmptyCatalog(grid);
      return;
    }

    var catEl = document.getElementById('categoryFilter');
    var priceEl = document.getElementById('priceFilter');
    var sortEl = document.getElementById('sortFilter');
    var searchEl = document.getElementById('productSearchInput');
    var params = new URLSearchParams(global.location.search);

    state.products = pRes.data;
    state.categories = (cRes && !cRes.error && Array.isArray(cRes.data) && cRes.data.length)
      ? cRes.data
      : Object.keys(CAT_META).map(function (slug) { return { slug: slug, label: CAT_META[slug].label }; });

    if (catEl) {
      var opts = '<option value="all">All Products (' + state.products.length + ')</option>';
      state.categories.forEach(function (c) {
        var cnt = state.products.filter(function (p) { return p.category_slug === c.slug; }).length;
        opts += '<option value="' + esc(c.slug) + '">' + esc(c.label) + ' (' + cnt + ')</option>';
      });
      catEl.innerHTML = opts;

      var urlCat = params.get('category');
      if (urlCat) {
        var catMap = { customized: 'theme_books', 'divine-stories': 'divine_stories', 'return-gifts': 'return_gifts', 'ocean-kits': 'ocean_kits' };
        var mapped = catMap[urlCat] || urlCat;
        if (state.categories.some(function (c) { return c.slug === mapped; })) catEl.value = mapped;
      }
    }
    if (priceEl && params.get('price')) priceEl.value = params.get('price');
    if (sortEl && params.get('sort')) sortEl.value = params.get('sort');
    if (searchEl && params.get('q')) searchEl.value = params.get('q');

    bindControlsOnce();
    applyFilters();
  }

  async function init() {
    if (!document.getElementById('productsGrid')) return;
    await loadCatalog();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window);
