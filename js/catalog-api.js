/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Shared Storefront Dynamic Catalog Helper
   Loads products, categories, variations, images, included items,
   and site content dynamically from Supabase.
   Resolves responsive URLs, fallbacks & variation-specific galleries
   with zero hardcoded product image paths.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  function basePath() {
    return (typeof global.HBL_BASE_PATH === 'string' ? global.HBL_BASE_PATH : '').replace(/\/+$/, '');
  }

  function client() {
    return global.HBLAuth ? global.HBLAuth.getClient() : null;
  }

  function resolveAssetUrl(path) {
    if (!path) return basePath() + '/images/logo/logo.png';
    var p = String(path).trim();
    if (/^https?:\/\//i.test(p) || /^data:/i.test(p) || /^blob:/i.test(p)) return p;
    var rel = p.replace(/^\/+/, '');
    if (/^images\/.+\.(png|jpe?g)$/i.test(rel) && !/^images\/logo\/logo\.(png|jpe?g)$/i.test(rel)) {
      rel = rel.replace(/\.(png|jpe?g)$/i, '.webp');
    }
    return basePath() + '/' + rel;
  }

  function effectivePrice(basePrice, discountPrice) {
    var b = Number(basePrice || 0);
    var d = discountPrice != null && discountPrice !== '' ? Number(discountPrice) : null;
    if (d !== null && Number.isFinite(d) && d >= 0 && d < b) return d;
    return b;
  }

  function productHref(slug) {
    return basePath() + '/products/detail.html?slug=' + encodeURIComponent(slug);
  }

  /**
   * Resolves the ordered gallery image list for the current customer selection:
   *  - When an age group is selected and has age_main / age_gallery images -> show those first.
   *  - Else when Standard or Customized is selected and has its own images -> show those.
   *  - Always gracefully fall back to the default product image & general gallery.
   *
   * Returns array of { url, thumbUrl, alt, role }.
   */
  function resolveGalleryForSelection(product, images, selection) {
    selection = selection || {};
    var all = Array.isArray(images) ? images.slice() : [];
    all.sort(function (a, b) {
      if ((a.is_primary ? 0 : 1) !== (b.is_primary ? 0 : 1)) {
        return (a.is_primary ? 0 : 1) - (b.is_primary ? 0 : 1);
      }
      return Number(a.sort_order || 0) - Number(b.sort_order || 0);
    });

    function mapImg(img) {
      return {
        url: resolveAssetUrl(img.public_url || img.url),
        thumbUrl: resolveAssetUrl(img.thumbnail_url || img.public_url || img.url),
        alt: img.alt_text || (product && product.name) || 'HoneyBee Learning product',
        role: img.image_role || 'default'
      };
    }

    var ageId = selection.ageGroupId || null;
    var edition = selection.editionType || null; // 'standard' | 'customized'
    var priority = selection.priority || (ageId ? 'age' : 'edition');

    var ageImgs = ageId
      ? all.filter(function (i) {
          return i.age_group_id === ageId && (i.image_role === 'age_main' || i.image_role === 'age_gallery');
        }).sort(function (a, b) {
          return (a.image_role === 'age_main' ? 0 : 1) - (b.image_role === 'age_main' ? 0 : 1) || (Number(a.sort_order || 0) - Number(b.sort_order || 0));
        })
      : [];

    var editionMainRole = edition === 'customized' ? 'customized_main' : 'standard_main';
    var editionGalRole = edition === 'customized' ? 'customized_gallery' : 'standard_gallery';
    var editionImgs = edition
      ? all.filter(function (i) {
          return i.image_role === editionMainRole || i.image_role === editionGalRole;
        }).sort(function (a, b) {
          return (a.image_role === editionMainRole ? 0 : 1) - (b.image_role === editionMainRole ? 0 : 1) || (Number(a.sort_order || 0) - Number(b.sort_order || 0));
        })
      : [];

    var defaultImgs = all.filter(function (i) {
      return i.image_role === 'default' || i.image_role === 'gallery';
    }).sort(function (a, b) {
      return (a.image_role === 'default' ? 0 : 1) - (b.image_role === 'default' ? 0 : 1) || (Number(a.sort_order || 0) - Number(b.sort_order || 0));
    });

    var chosen = [];
    if (priority === 'age' && ageImgs.length) {
      chosen = ageImgs;
    } else if (priority === 'edition' && editionImgs.length) {
      chosen = editionImgs;
    } else if (ageImgs.length) {
      chosen = ageImgs;
    } else if (editionImgs.length) {
      chosen = editionImgs;
    } else if (defaultImgs.length) {
      chosen = defaultImgs;
    }

    // Deduplicate by URL
    var seen = {};
    var out = [];
    chosen.forEach(function (img) {
      var mapped = mapImg(img);
      if (!seen[mapped.url]) {
        seen[mapped.url] = true;
        out.push(mapped);
      }
    });

    // Final graceful fallback to product.default_image_url
    if (!out.length && product && product.default_image_url) {
      var fbUrl = resolveAssetUrl(product.default_image_url);
      out.push({
        url: fbUrl,
        thumbUrl: resolveAssetUrl(product.default_thumbnail_url || product.default_image_url),
        alt: product.name || 'HoneyBee Learning product',
        role: 'default'
      });
    }
    return out;
  }

  async function fetchProducts(opts) {
    opts = opts || {};
    var c = client();
    if (!c) return { data: [], error: new Error('Supabase client unavailable') };
    var q = c.from('products')
      .select('*, product_age_groups(*), product_variations(*), product_images(*), product_included_items(*)')
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (opts.categorySlug) q = q.eq('category_slug', opts.categorySlug);
    if (opts.featuredOnly) q = q.eq('is_featured', true);
    if (opts.limit) q = q.limit(opts.limit);
    return await q;
  }

  async function fetchProductBySlug(slug) {
    var c = client();
    if (!c || !slug) return { data: null, error: null };
    return await c.from('products')
      .select('*, product_age_groups(*), product_variations(*), product_images(*), product_included_items(*)')
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();
  }

  async function fetchSiteContent(contentType) {
    var c = client();
    if (!c) return { data: [], error: null };
    var q = c.from('site_content').select('*').eq('is_active', true).order('sort_order', { ascending: true });
    if (contentType) q = q.eq('content_type', contentType);
    return await q;
  }

  async function fetchCategories() {
    var c = client();
    if (!c) return { data: [], error: null };
    return await c.from('product_categories').select('*').eq('is_active', true).order('sort_order', { ascending: true });
  }

  function themeMinPrice(product) {
    var vars = (product.product_variations || []).filter(function (v) { return v.is_active !== false; });
    if (!vars.length) return effectivePrice(product.base_price, product.discount_price);
    var prices = vars.map(function (v) { return effectivePrice(v.price_inr, v.discount_price_inr); });
    return Math.min.apply(null, prices);
  }

  global.HBLCatalog = {
    resolveAssetUrl: resolveAssetUrl,
    effectivePrice: effectivePrice,
    productHref: productHref,
    resolveGalleryForSelection: resolveGalleryForSelection,
    fetchProducts: fetchProducts,
    fetchProductBySlug: fetchProductBySlug,
    fetchSiteContent: fetchSiteContent,
    fetchCategories: fetchCategories,
    themeMinPrice: themeMinPrice
  };
})(window);
