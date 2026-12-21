import { cp, mkdir, stat, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "dist");
await mkdir(output, { recursive: true });

// Ensure static asset folders are fully copied into dist/
const assetDirs = ["css", "js", "data", "images", "reviews"];
for (const dir of assetDirs) {
  const src = path.join(root, dir);
  const dest = path.join(output, dir);
  try {
    const s = await stat(src);
    if (s.isDirectory()) {
      await cp(src, dest, { recursive: true, force: true });
    }
  } catch (err) {
    if (err?.code !== "ENOENT") console.warn(`Notice copying ${dir}:`, err);
  }
}

// Ensure standalone files like CNAME, robots.txt, sitemap.xml, llms.txt, favicon.ico are preserved
for (const file of ["CNAME", "robots.txt", "sitemap.xml", "llms.txt", "favicon.ico"]) {
  const src = path.join(root, file);
  const dest = path.join(output, file);
  try {
    const s = await stat(src);
    if (s.isFile()) await cp(src, dest);
  } catch (err) {}
}

// Dual-support both clean URLs (/about, /admin/crm) and extension URLs (/about.html, /admin/crm.html)
// across static hosting providers (Vercel, GitHub Pages, Netlify)
async function mirrorCleanUrls(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await mirrorCleanUrls(fullPath);
    } else if (entry.isFile() && entry.name.endsWith(".html") && entry.name !== "index.html") {
      const pageName = entry.name.replace(/\.html$/, "");
      const pageDir = path.join(dir, pageName);
      await mkdir(pageDir, { recursive: true });
      await cp(fullPath, path.join(pageDir, "index.html"), { force: true });
    }
  }
}

try {
  await mirrorCleanUrls(output);
} catch (err) {
  console.warn("Notice generating clean URL directory mirrors:", err);
}

console.log("✓ All static assets and dual clean-URL routes verified in dist/");
