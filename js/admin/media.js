/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Client Image Optimizer & Supabase Storage
   • Validates MIME type & size (images only; never compresses PDFs).
   • Resizes large images (never upscales) & converts to WebP.
   • Automatically generates optimized thumbnail alongside main image.
   • Organizes uploads in public 'product-images' bucket.
   • Safe deletion checks DB references before removing storage objects.
   • Signed URL helper for private 'child-photos' bucket.
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var PUBLIC_BUCKET = 'product-images';
  var PRIVATE_BUCKET = 'child-photos';
  var ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
  var MAX_INPUT_BYTES = 20 * 1024 * 1024; // 20 MB raw before compression
  var MAX_OUTPUT_BYTES = 5 * 1024 * 1024; // 5 MB bucket limit

  var PRESETS = {
    product:   { maxW: 1400, maxH: 1400, quality: 0.82, thumbW: 480, thumbH: 480, thumbQ: 0.76 },
    hero:      { maxW: 1600, maxH: 1000, quality: 0.82, thumbW: 600, thumbH: 400, thumbQ: 0.76 },
    banner:    { maxW: 1600, maxH: 800,  quality: 0.82, thumbW: 640, thumbH: 320, thumbQ: 0.76 },
    item:      { maxW: 800,  maxH: 800,  quality: 0.80, thumbW: 320, thumbH: 320, thumbQ: 0.75 },
    category:  { maxW: 1200, maxH: 800,  quality: 0.82, thumbW: 480, thumbH: 320, thumbQ: 0.76 }
  };

  function getClient() {
    if (global.HBLAdmin && typeof global.HBLAdmin.client === 'function') return global.HBLAdmin.client();
    if (global.HBLAuth && typeof global.HBLAuth.getClient === 'function') return global.HBLAuth.getClient();
    return null;
  }

  function slugPart(s) {
    return String(s || 'item')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'item';
  }

  function uniqueFileBase() {
    var ts = Date.now().toString(36);
    var rnd = Math.random().toString(36).slice(2, 8);
    return ts + '-' + rnd;
  }

  function fmtBytes(bytes) {
    var b = Number(bytes || 0);
    if (b < 1024) return b + ' B';
    if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
    return (b / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function validateImageFile(file) {
    if (!file) return 'No file selected.';
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name || '')) {
      return 'PDF files cannot be uploaded as product images. Please select a JPG, PNG, or WebP image.';
    }
    if (ALLOWED_IMAGE_TYPES.indexOf(file.type) === -1) {
      return 'Unsupported file type (' + (file.type || 'unknown') + '). Allowed: JPEG, PNG, WebP.';
    }
    if (file.size > MAX_INPUT_BYTES) {
      return 'Image is too large (' + fmtBytes(file.size) + '). Maximum allowed before compression is 20 MB.';
    }
    return null;
  }

  function loadImageFromFile(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('Could not decode image file. It may be corrupted.'));
      };
      img.src = url;
    });
  }

  function canvasToBlob(canvas, mime, quality) {
    return new Promise(function (resolve) {
      canvas.toBlob(function (blob) {
        if (blob) {
          resolve({ blob: blob, mime: blob.type || mime });
        } else if (mime !== 'image/jpeg') {
          canvas.toBlob(function (fb) {
            resolve({ blob: fb, mime: 'image/jpeg' });
          }, 'image/jpeg', quality);
        } else {
          resolve({ blob: null, mime: mime });
        }
      }, mime, quality);
    });
  }

  function fitDimensions(srcW, srcH, maxW, maxH) {
    // Never upscale small images
    var scale = Math.min(1, maxW / Math.max(1, srcW), maxH / Math.max(1, srcH));
    return {
      width: Math.max(1, Math.round(srcW * scale)),
      height: Math.max(1, Math.round(srcH * scale))
    };
  }

  async function renderResized(img, maxW, maxH, quality) {
    var dim = fitDimensions(img.naturalWidth || img.width, img.naturalHeight || img.height, maxW, maxH);
    var canvas = document.createElement('canvas');
    canvas.width = dim.width;
    canvas.height = dim.height;
    var ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, dim.width, dim.height);

    var out = await canvasToBlob(canvas, 'image/webp', quality);
    if (!out.blob) throw new Error('Image compression failed in this browser.');
    return {
      blob: out.blob,
      mime: out.mime,
      ext: out.mime === 'image/webp' ? 'webp' : 'jpg',
      width: dim.width,
      height: dim.height,
      size: out.blob.size
    };
  }

  /**
   * Optimizes an image file into main WebP + thumbnail WebP before upload.
   */
  async function optimizeImage(file, presetName) {
    var err = validateImageFile(file);
    if (err) throw new Error(err);

    var preset = PRESETS[presetName] || PRESETS.product;
    var img = await loadImageFromFile(file);

    var main = await renderResized(img, preset.maxW, preset.maxH, preset.quality);
    // If still above 5 MB (extremely rare), step quality down once
    if (main.size > MAX_OUTPUT_BYTES) {
      main = await renderResized(img, Math.min(preset.maxW, 1200), Math.min(preset.maxH, 1200), 0.70);
    }
    if (main.size > MAX_OUTPUT_BYTES) {
      throw new Error('Compressed image still exceeds 5 MB limit. Please use a smaller image.');
    }

    var thumb = await renderResized(img, preset.thumbW, preset.thumbH, preset.thumbQ);
    var savingsPct = file.size > 0 ? Math.max(0, Math.round((1 - main.size / file.size) * 100)) : 0;

    return {
      originalSize: file.size,
      originalName: file.name,
      main: main,
      thumb: thumb,
      savingsPct: savingsPct
    };
  }

  /**
   * Builds logical Supabase Storage folder paths for all 4 categories + site content.
   */
  function buildFolderPath(opts) {
    opts = opts || {};
    var cat = opts.categorySlug || 'misc';
    var slug = slugPart(opts.productSlug || 'product');
    if (opts.customFolder) return String(opts.customFolder).replace(/^\/+|\/+$/g, '');

    if (cat === 'theme_books') {
      var role = opts.imageRole || 'default';
      if (role === 'standard_main' || role === 'standard_gallery') {
        return 'theme-based/' + slug + '/standard';
      }
      if (role === 'customized_main' || role === 'customized_gallery') {
        return 'theme-based/' + slug + '/customized';
      }
      if (role === 'age_main' || role === 'age_gallery') {
        return 'theme-based/' + slug + '/age-groups/' + slugPart(opts.ageGroupSlug || 'age');
      }
      return 'theme-based/' + slug + '/default';
    }
    if (cat === 'ocean_kits') {
      return opts.imageRole === 'included_item'
        ? 'ocean-kits/' + slug + '/items'
        : 'ocean-kits/' + slug;
    }
    if (cat === 'divine_stories') {
      return 'divine-stories/' + slug;
    }
    if (cat === 'return_gifts') {
      return opts.imageRole === 'included_item'
        ? 'return-gifts/' + slug + '/items'
        : 'return-gifts/' + slug;
    }
    if (cat === 'homepage') {
      return 'homepage/' + slugPart(opts.contentKey || 'banner');
    }
    if (cat === 'categories') {
      return 'categories/' + slugPart(opts.contentKey || slug);
    }
    return slugPart(cat) + '/' + slug;
  }

  /**
   * Optimizes & uploads main image + thumbnail to Supabase Storage 'product-images'.
   */
  async function uploadProductImage(file, opts) {
    opts = opts || {};
    var onProgress = typeof opts.onProgress === 'function' ? opts.onProgress : function () {};
    var client = getClient();
    if (!client) throw new Error('Supabase client is not initialized.');

    onProgress(10, 'Validating & compressing image…');
    var optimized = await optimizeImage(file, opts.preset || 'product');

    var folder = buildFolderPath(opts);
    var baseName = uniqueFileBase();
    var mainPath = folder + '/' + baseName + '.' + optimized.main.ext;
    var thumbPath = folder + '/' + baseName + '_thumb.' + optimized.thumb.ext;

    onProgress(45, 'Uploading optimized image (' + fmtBytes(optimized.main.size) + ', saved ' + optimized.savingsPct + '%)…');
    var upMain = await client.storage.from(PUBLIC_BUCKET).upload(mainPath, optimized.main.blob, {
      contentType: optimized.main.mime,
      cacheControl: '31536000',
      upsert: false
    });
    if (upMain.error) {
      if (global.HBLAuth && global.HBLAuth.getSession && global.HBL_CONFIG && global.HBL_CONFIG.SUPABASE_URL) {
        global.HBLAuth.getSession().then(function (sess) {
          if (!sess || !sess.access_token) return;
          fetch(global.HBL_CONFIG.SUPABASE_URL + '/functions/v1/telegram-notify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              apikey: global.HBL_CONFIG.SUPABASE_ANON_KEY,
              Authorization: 'Bearer ' + sess.access_token
            },
            body: JSON.stringify({
              action: 'event',
              event_type: 'image_upload_failed',
              page: global.location.pathname,
              metadata: { error: upMain.error.message || 'Storage upload failed' }
            })
          }).catch(function () {});
        }).catch(function () {});
      }
      throw new Error('Upload failed: ' + upMain.error.message);
    }

    onProgress(80, 'Uploading thumbnail…');
    var upThumb = await client.storage.from(PUBLIC_BUCKET).upload(thumbPath, optimized.thumb.blob, {
      contentType: optimized.thumb.mime,
      cacheControl: '31536000',
      upsert: false
    });
    if (upThumb.error) {
      // Fallback: use main image as thumbnail if thumb fails
      thumbPath = mainPath;
    }

    var mainUrlData = client.storage.from(PUBLIC_BUCKET).getPublicUrl(mainPath);
    var thumbUrlData = client.storage.from(PUBLIC_BUCKET).getPublicUrl(thumbPath);

    onProgress(100, 'Uploaded! (' + fmtBytes(optimized.originalSize) + ' → ' + fmtBytes(optimized.main.size) + ')');

    return {
      bucket: PUBLIC_BUCKET,
      storage_path: mainPath,
      thumbnail_path: thumbPath,
      public_url: mainUrlData.data.publicUrl,
      thumbnail_url: thumbUrlData.data.publicUrl,
      width: optimized.main.width,
      height: optimized.main.height,
      file_size_bytes: optimized.main.size,
      original_size_bytes: optimized.originalSize,
      savings_pct: optimized.savingsPct,
      mime_type: optimized.main.mime,
      alt_text: opts.altText || ''
    };
  }

  /**
   * Removes storage objects ONLY if no database record still references them.
   */
  async function safeRemoveStoragePaths(paths, bucket) {
    bucket = bucket || PUBLIC_BUCKET;
    var client = getClient();
    if (!client || !Array.isArray(paths) || !paths.length) return { removed: 0, skipped: 0 };

    var unique = [];
    paths.forEach(function (p) {
      var clean = String(p || '').trim();
      if (clean && unique.indexOf(clean) === -1) unique.push(clean);
    });
    if (!unique.length) return { removed: 0, skipped: 0 };

    var toDelete = [];
    var skipped = 0;
    var refErrors = [];
    for (var i = 0; i < unique.length; i++) {
      var p = unique[i];
      var refRes = await client.rpc('is_storage_path_referenced', { p_bucket: bucket, p_path: p });
      if (refRes.error) {
        refErrors.push(refRes.error.message || 'Reference check failed');
      } else if (refRes.data === true) {
        skipped++;
      } else {
        toDelete.push(p);
      }
    }

    if (toDelete.length) {
      var delRes = await client.storage.from(bucket).remove(toDelete);
      if (delRes.error) {
        console.warn('Storage cleanup warning:', delRes.error.message);
        return { removed: 0, skipped: skipped, errors: refErrors.length + 1, error: delRes.error.message };
      }
    }
    var out = { removed: toDelete.length, skipped: skipped, errors: refErrors.length };
    if (refErrors.length) out.error = 'Reference check failed: ' + refErrors[0];
    return out;
  }

  /**
   * Creates a short-lived signed URL for private customer-uploaded child photos.
   */
  async function createSignedCustomerPhotoUrl(path, expiresSec) {
    var client = getClient();
    if (!client || !path) return null;
    var res = await client.storage.from(PRIVATE_BUCKET).createSignedUrl(path, expiresSec || 180);
    if (res.error || !res.data) return null;
    return res.data.signedUrl;
  }

  /**
   * Binds drag-and-drop & file picker behavior to a dropzone element.
   */
  function bindDropzone(el, opts) {
    if (!el) return;
    opts = opts || {};
    var input = el.querySelector('input[type="file"]');
    var multiple = Boolean(opts.multiple);

    function handleFiles(fileList) {
      var arr = Array.prototype.slice.call(fileList || []);
      if (!arr.length) return;
      if (!multiple) arr = [arr[0]];
      if (typeof opts.onFiles === 'function') opts.onFiles(arr);
    }

    el.addEventListener('dragover', function (e) {
      e.preventDefault();
      e.stopPropagation();
      el.classList.add('is-dragover');
    });
    el.addEventListener('dragleave', function (e) {
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('is-dragover');
    });
    el.addEventListener('drop', function (e) {
      e.preventDefault();
      e.stopPropagation();
      el.classList.remove('is-dragover');
      handleFiles(e.dataTransfer && e.dataTransfer.files);
    });
    if (input) {
      input.addEventListener('change', function () {
        handleFiles(input.files);
        input.value = '';
      });
    }
  }

  global.HBLMedia = {
    PUBLIC_BUCKET: PUBLIC_BUCKET,
    PRIVATE_BUCKET: PRIVATE_BUCKET,
    fmtBytes: fmtBytes,
    slugPart: slugPart,
    validateImageFile: validateImageFile,
    optimizeImage: optimizeImage,
    buildFolderPath: buildFolderPath,
    uploadProductImage: uploadProductImage,
    safeRemoveStoragePaths: safeRemoveStoragePaths,
    createSignedCustomerPhotoUrl: createSignedCustomerPhotoUrl,
    bindDropzone: bindDropzone
  };
})(window);
