#!/usr/bin/env python3
"""
HoneyBee Learning — Upload Divine Stories WebP Images to Supabase Storage
AND Rebuild Divine Stories Catalog (New UUIDs, Old Archived/Removed Safely).

Zero external dependencies (Python stdlib only).
NEVER commit your SUPABASE_SERVICE_ROLE_KEY to Git.

Usage:
  SUPABASE_URL="https://ahoxenaspjpnddpnctss.supabase.co" \
  SUPABASE_SERVICE_ROLE_KEY="your-service-role-key" \
  python3 scripts/upload-divine-stories.py
"""
import json
import os
import sys
import urllib.error
import urllib.request

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://ahoxenaspjpnddpnctss.supabase.co").rstrip("/")
SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
BUCKET = "product-images"

DEFAULT_MANIFEST = "/mnt/c/Users/bpsur/.gemini/antigravity/brain/040e7dc6-88d0-432e-840b-0d5d4c10e0a3/scratch/divine-webp/manifest.json"
MANIFEST_PATH = os.environ.get("DIVINE_MANIFEST", DEFAULT_MANIFEST)

if not SERVICE_KEY:
    print("ERROR: Missing SUPABASE_SERVICE_ROLE_KEY environment variable.", file=sys.stderr)
    sys.exit(1)

if not os.path.isfile(MANIFEST_PATH):
    print(f"ERROR: Manifest not found at {MANIFEST_PATH}", file=sys.stderr)
    sys.exit(1)

HEADERS = {
    "apikey": SERVICE_KEY,
    "Authorization": f"Bearer {SERVICE_KEY}",
}

def upload_file(local_path, storage_path):
    with open(local_path, "rb") as f:
        data = f.read()
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{storage_path}"
    req = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            **HEADERS,
            "Content-Type": "image/webp",
            "x-upsert": "true",
            "Cache-Control": "31536000",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            if resp.status not in (200, 201):
                raise RuntimeError(f"HTTP {resp.status}")
    except urllib.error.HTTPError as e:
        body = e.read().decode("utf-8", "replace")[:240]
        raise RuntimeError(f"Upload failed ({e.code}) for {storage_path}: {body}")

def rest_get(route):
    req = urllib.request.Request(f"{SUPABASE_URL}/rest/v1/{route}", headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))

def delete_storage_paths(paths):
    if not paths:
        return
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}"
    payload = json.dumps({"prefixes": paths}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=payload,
        method="DELETE",
        headers={**HEADERS, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        resp.read()

def main():
    with open(MANIFEST_PATH, "r") as f:
        manifest = json.load(f)

    uploads = manifest["uploads"]
    print(f"Uploading {len(uploads)} WebP files to Supabase Storage bucket '{BUCKET}'...")
    for idx, u in enumerate(uploads, 1):
        upload_file(u["local_file"], u["storage_path"])
        if idx % 10 == 0 or idx == len(uploads):
            print(f"  [{idx}/{len(uploads)}] {u['storage_path']} ({u['bytes']//1024} KB)")

    print("\nAll new Divine Stories WebP images uploaded successfully!")
    print("Next step: Run supabase/sql/rebuild_divine_stories.sql in the Supabase SQL Editor.")
    print("That SQL runs transactionally to:")
    print("  1. Archive (if referenced by orders/history) or delete old ds-001..ds-013 rows.")
    print("  2. Insert 14 brand-new UUID products (ds-001..ds-014) + 28 variations (Std ₹75 / Cust ₹90) + 55 product_images.")
    print("  3. Update site_content ('hero_slide_divine') to the new Supabase Storage WebP covers.")
    print("  4. Print any old unreferenced 'divine-stories/ds-001/*' Storage paths safe to delete.")

    if "--cleanup-old-ds001" in sys.argv:
        print("\nChecking old ds-001 storage objects before deleting...")
        old_paths = [
            "divine-stories/ds-001/my3wqt81-p913ay.webp",
            "divine-stories/ds-001/my3wqt81-p913ay_thumb.webp",
            "divine-stories/ds-001/my2uq30t-r1iwgw.webp",
            "divine-stories/ds-001/my2uq30t-r1iwgw_thumb.webp",
            "divine-stories/ds-001/my2uq16f-ee0wrb.webp",
            "divine-stories/ds-001/my2uq16f-ee0wrb_thumb.webp",
            "divine-stories/ds-001/my2uq7k7-ii6kaa.webp",
            "divine-stories/ds-001/my2uq7k7-ii6kaa_thumb.webp",
        ]
        safe = []
        for p in old_paths:
            refs = rest_get(f"product_images?or=(storage_path.eq.{p},thumbnail_path.eq.{p})&select=id")
            ord_refs = rest_get(f"order_items?selected_image_url=ilike.*{p}*&select=id")
            if not refs and not ord_refs:
                safe.append(p)
            else:
                print(f"  KEEP (still referenced): {p}")
        if safe:
            delete_storage_paths(safe)
            print(f"  DELETED {len(safe)} unreferenced old storage files.")
        else:
            print("  No old files safe to delete.")

if __name__ == "__main__":
    main()
