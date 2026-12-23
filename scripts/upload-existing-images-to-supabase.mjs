/**
 * HoneyBee Learning — Optional Existing Image Migration Script
 *
 * Uploads local repo product & homepage images to Supabase Storage
 * ('product-images' bucket) and updates products, product_images,
 * and site_content rows to use the live Supabase Storage public URLs.
 *
 * NEVER commit your SUPABASE_SERVICE_ROLE_KEY to Git.
 *
 * Usage:
 *   SUPABASE_URL="https://ahoxenaspjpnddpnctss.supabase.co" \
 *   SUPABASE_SERVICE_ROLE_KEY="your-service-role-key" \
 *   node scripts/upload-existing-images-to-supabase.mjs
 */

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const BUCKET = "product-images";

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error("Missing required env vars: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const HEADERS = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
};

function mimeFor(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".webp") return "image/webp";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  return "application/octet-stream";
}

function folderForProduct(cat, slug) {
  if (cat === "theme_books") return `theme-based/${slug}/default`;
  if (cat === "ocean_kits") return `ocean-kits/${slug}`;
  if (cat === "divine_stories") return `divine-stories/${slug}`;
  if (cat === "return_gifts") return `return-gifts/${slug}`;
  return `${cat}/${slug}`;
}

async function uploadLocalFile(localRelPath, storagePath) {
  const cleanRel = localRelPath.replace(/^\/+/, "");
  const abs = path.join(ROOT, cleanRel);
  const info = await stat(abs);
  if (!info.isFile()) throw new Error(`Not a file: ${cleanRel}`);

  const buf = await readFile(abs);
  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${storagePath}`, {
    method: "POST",
    headers: {
      ...HEADERS,
      "Content-Type": mimeFor(abs),
      "x-upsert": "true",
      "Cache-Control": "31536000",
    },
    body: buf,
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Upload failed (${res.status}) for ${storagePath}: ${t.slice(0, 200)}`);
  }
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${storagePath}`;
}

async function rest(method, route, body) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${route}`, {
    method,
    headers: {
      ...HEADERS,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`REST ${method} ${route} failed (${res.status}): ${t.slice(0, 240)}`);
  }
  return res.json();
}

const uploadedCache = new Map();

async function ensureUploaded(relPath, storageFolder) {
  if (!relPath || /^https?:\/\//i.test(relPath)) return null;
  const key = `${storageFolder}::${relPath}`;
  if (uploadedCache.has(key)) return uploadedCache.get(key);

  const ext = path.extname(relPath).toLowerCase() || ".jpg";
  const base = path.basename(relPath, ext).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40) || "image";
  const storagePath = `${storageFolder}/${base}${ext}`;
  const publicUrl = await uploadLocalFile(relPath, storagePath);
  const entry = { storagePath, publicUrl };
  uploadedCache.set(key, entry);
  return entry;
}

async function migrateProducts() {
  const products = await rest("GET", "products?select=id,slug,category_slug,default_image_url,default_image_path");
  let count = 0;

  for (const p of products) {
    if (!p.default_image_url || /^https?:\/\//i.test(p.default_image_url)) continue;
    try {
      const folder = folderForProduct(p.category_slug, p.slug);
      const up = await ensureUploaded(p.default_image_url, folder);
      if (!up) continue;

      await rest("PATCH", `products?id=eq.${p.id}`, {
        default_image_url: up.publicUrl,
        default_thumbnail_url: up.publicUrl,
        default_image_path: up.storagePath,
      });

      const existingImgs = await rest("GET", `product_images?product_id=eq.${p.id}&image_role=eq.default`);
      if (existingImgs.length) {
        await rest("PATCH", `product_images?id=eq.${existingImgs[0].id}`, {
          storage_bucket: BUCKET,
          storage_path: up.storagePath,
          public_url: up.publicUrl,
          thumbnail_url: up.publicUrl,
        });
      } else {
        await rest("POST", "product_images", {
          product_id: p.id,
          image_role: "default",
          storage_bucket: BUCKET,
          storage_path: up.storagePath,
          public_url: up.publicUrl,
          thumbnail_url: up.publicUrl,
          alt_text: p.slug,
          sort_order: 0,
          is_primary: true,
        });
      }
      count++;
      console.log(`✓ [${p.category_slug}] ${p.slug} -> ${up.storagePath}`);
    } catch (err) {
      console.warn(`⚠ Skipped ${p.slug}:`, err.message);
    }
  }
  console.log(`\nMigrated ${count} product cover images to Supabase Storage.`);
}

async function migrateSiteContent() {
  const rows = await rest("GET", "site_content?select=id,content_key,gallery");
  let count = 0;
  for (const row of rows) {
    const gal = Array.isArray(row.gallery) ? row.gallery : [];
    if (!gal.length) continue;
    let changed = false;
    const nextGal = [];
    for (const g of gal) {
      if (g.url && !/^https?:\/\//i.test(g.url)) {
        try {
          const up = await ensureUploaded(g.url, `homepage/${row.content_key}`);
          if (up) {
            nextGal.push({ ...g, url: up.publicUrl, thumbnail_url: up.publicUrl, path: up.storagePath });
            changed = true;
            count++;
            continue;
          }
        } catch (err) {
          console.warn(`⚠ Skipped slide image ${g.url}:`, err.message);
        }
      }
      nextGal.push(g);
    }
    if (changed) {
      await rest("PATCH", `site_content?id=eq.${row.id}`, { gallery: nextGal });
      console.log(`✓ [site_content] ${row.content_key} updated`);
    }
  }
  console.log(`Migrated ${count} homepage slide images to Supabase Storage.`);
}

await migrateProducts();
await migrateSiteContent();
console.log("\nDone! All existing catalog images now load from Supabase Storage CDN.");
