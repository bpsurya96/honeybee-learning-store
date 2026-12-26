#!/usr/bin/env python3
"""
HoneyBee Learning — Upload Divine Devotional Specials & Murugan Combos WebP Images
to Supabase Storage ('product-images' bucket).

Zero external dependencies (Python stdlib only).
NEVER commit your SUPABASE_SERVICE_ROLE_KEY to Git.

Usage:
  SUPABASE_SERVICE_ROLE_KEY="your-secret-key" python3 scripts/upload-divine-other.py
"""
import json
import os
import sys
import urllib.error
import urllib.request

SUPABASE_URL = os.environ.get("SUPABASE_URL", "https://ahoxenaspjpnddpnctss.supabase.co").rstrip("/")
SERVICE_KEY = os.environ.get("SUPABASE_SERVICE_ROLE_KEY", "").strip()
BUCKET = "product-images"

DEFAULT_MANIFEST = "/mnt/c/Users/bpsur/.gemini/antigravity/brain/040e7dc6-88d0-432e-840b-0d5d4c10e0a3/scratch/divine-other-webp/manifest.json"
MANIFEST_PATH = os.environ.get("DIVINE_OTHER_MANIFEST", DEFAULT_MANIFEST)

if not SERVICE_KEY:
    print("ERROR: Missing SUPABASE_SERVICE_ROLE_KEY environment variable.", file=sys.stderr)
    sys.exit(1)

if not os.path.isfile(MANIFEST_PATH):
    print(f"ERROR: Manifest not found at {MANIFEST_PATH}", file=sys.stderr)
    sys.exit(1)

HEADERS = {"apikey": SERVICE_KEY, "Authorization": f"Bearer {SERVICE_KEY}"}

def upload_file(local_path, storage_path):
    with open(local_path, "rb") as f:
        data = f.read()
    url = f"{SUPABASE_URL}/storage/v1/object/{BUCKET}/{storage_path}"
    req = urllib.request.Request(
        url, data=data, method="POST",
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

def main():
    with open(MANIFEST_PATH, "r") as f:
        manifest = json.load(f)
    uploads = manifest["uploads"]
    print(f"Uploading {len(uploads)} WebP files to '{BUCKET}'...")
    for idx, u in enumerate(uploads, 1):
        upload_file(u["local_file"], u["storage_path"])
        print(f"  [{idx}/{len(uploads)}] {u['storage_path']} ({u['bytes']//1024} KB)")
    print("\nAll 18 Devotional Specials & Murugan Combo WebP files uploaded successfully!")
    print("Next step: Run supabase/sql/add_divine_other_and_combos.sql in the Supabase SQL Editor.")

if __name__ == "__main__":
    main()
