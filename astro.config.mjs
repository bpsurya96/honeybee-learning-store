import { defineConfig } from "astro/config";

// Support both custom domain (root /) and GitHub Pages (/honeybee-learning)
const base = process.env.PUBLIC_BASE_PATH || "/";

export default defineConfig({
  output: "static",
  base,
  build: {
    format: "file",
  },
  vite: {
    plugins: [
      {
        name: "clean-url-dev-middleware",
        configureServer(server) {
          server.middlewares.use((req, res, next) => {
            const rawUrl = req.url || "";
            const [pathname, search] = rawUrl.split("?");
            const qs = search ? "?" + search : "";
            if (pathname === "/reviews") {
              res.writeHead(302, { Location: "/reviews.html" + qs });
              res.end();
              return;
            }
            const adminRoutes = [
              "/admin/crm",
              "/admin/inventory",
              "/admin/media",
              "/admin/content",
              "/admin/orders",
              "/admin/production",
              "/admin/procurement",
              "/admin/marketing",
              "/admin/finance",
              "/admin/analytics",
              "/admin/reviews",
              "/admin/loyalty",
              "/admin/settings",
            ];
            const storefrontCleanRoutes = [
              "/order-confirmation",
              "/cart",
              "/theme-books",
              "/charts",
              "/profile",
              "/about",
              "/divine-stories",
              "/enquiry",
              "/faq",
              "/login",
              "/my-orders",
              "/ocean-kits",
              "/return-gifts",
              "/write-review",
              "/product",
              "/products",
            ];
            if (pathname === "/admin" || pathname === "/admin/") {
              req.url = "/admin/index.html" + qs;
            } else if (storefrontCleanRoutes.includes(pathname.replace(/\/$/, ""))) {
              req.url = pathname.replace(/\/$/, "") + ".html" + qs;
            } else if (adminRoutes.includes(pathname.replace(/\/$/, ""))) {
              req.url = pathname.replace(/\/$/, "") + ".html" + qs;
            } else if (/^\/products\/[^/]+\/?$/.test(pathname)) {
              req.url = pathname.replace(/\/$/, "") + ".html" + qs;
            }
            next();
          });
        },
      },
    ],
  },
});
