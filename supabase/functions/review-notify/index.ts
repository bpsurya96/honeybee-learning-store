// ═══════════════════════════════════════════════════════════════════════════
// HoneyBee Learning — Customer Review Notification Edge Function (Resend)
// Replaces third-party formsubmit.co PII transmission (QA-Audit V2 BUG-049).
//
// Deploy:
//   supabase functions deploy review-notify --no-verify-jwt
// ═══════════════════════════════════════════════════════════════════════════

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { escHtml, getCorsHeaders } from "../_shared/telegram.ts";

function json(data: unknown, status: number, req: Request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: getCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405, req);
  }

  try {
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return json({ error: "Invalid request body" }, 400, req);
    }

    // BUG-V3-006: Honeypot trap (bots filling hidden "website" field get silent OK)
    if (String(body.website || body._hp || "").trim() !== "") {
      return json({ ok: true, skipped: true }, 200, req);
    }

    const clientIp = (
      req.headers.get("cf-connecting-ip") ||
      (req.headers.get("x-forwarded-for") || "").split(",")[0] ||
      req.headers.get("x-real-ip") ||
      "unknown"
    ).trim().slice(0, 80);

    const name = String(body.name || "").trim().slice(0, 120);
    const location = String(body.location || "").trim().slice(0, 120);
    const contact = String(body.contact || "").trim().slice(0, 120);
    const childInfo = String(body.child_info || "").trim().slice(0, 120);
    const category = String(body.category || "").trim().slice(0, 80);
    const product = String(body.product || "").trim().slice(0, 160);
    const rating = Math.max(1, Math.min(5, parseInt(String(body.overall_rating || "0"), 10) || 0));
    const review = String(body.review || "").trim().slice(0, 2500);
    const suggestions = String(body.suggestions || "").trim().slice(0, 1500);
    const highlights = String(body.highlights || "").trim().slice(0, 400);
    const aspectRatings = String(body.aspect_ratings || "").trim().slice(0, 600);
    const mediaLink = String(body.media_link || "").trim().slice(0, 300);

    if (!name || !category || !rating || !review) {
      return json({ error: "Missing required review fields" }, 400, req);
    }

    const resendKey = (Deno.env.get("RESEND_API_KEY") ?? "").trim();
    const fromEmail = (Deno.env.get("RESEND_FROM_EMAIL") ?? "HoneyBee Learning <support@honeybeelearning.co.in>").trim();
    const defaultAdminEmail = (Deno.env.get("ADMIN_ORDER_EMAIL") ?? "support@honeybeelearning.co.in").trim();

    if (!resendKey) {
      return json({ ok: false, skipped: true, reason: "RESEND_API_KEY not configured" }, 200, req);
    }

    // Read admin email override, enforce rate limit (3 / 10 min per IP), and verify a matching
    // pending review was genuinely inserted within the last 10 minutes (blocks arbitrary email relay).
    let toEmail = defaultAdminEmail;
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (supabaseUrl && serviceKey) {
      const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
      const { data: rlAllowed, error: rlErr } = await admin.rpc("check_rate_limit", {
        p_bucket: "review_notify_ip",
        p_key: clientIp,
        p_max_hits: 3,
        p_window_seconds: 600,
      });
      if (!rlErr && rlAllowed === false) {
        return new Response(JSON.stringify({ error: "Too many review notifications. Please wait a few minutes." }), {
          status: 429,
          headers: { ...getCorsHeaders(req), "Content-Type": "application/json", "Retry-After": "600" },
        });
      }

      const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
      const { data: recentMatch } = await admin
        .from("customer_reviews")
        .select("id")
        .eq("status", "pending")
        .eq("parent_name", name)
        .eq("overall_rating", rating)
        .eq("parent_quote", review)
        .gte("created_at", tenMinAgo)
        .limit(1)
        .maybeSingle();
      if (!recentMatch) {
        return json({ error: "Matching pending review not found." }, 403, req);
      }

      try {
        const { data } = await admin.from("store_settings").select("value_json").eq("key", "notification_config").maybeSingle();
        const cfgEmail = String((data?.value_json as Record<string, unknown> | null)?.admin_order_email || "").trim();
        if (cfgEmail && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cfgEmail)) toEmail = cfgEmail;
      } catch (_) {
        // Non-fatal fallback to env default
      }
    }

    const safeMediaHref = /^https?:\/\//i.test(mediaLink) ? mediaLink : "";
    const subject = `⭐ New HoneyBee Review (${rating}/5) from ${name} — ${category}`;
    const html = `
      <div style="font-family:Arial,sans-serif;color:#1f2937;max-width:600px;">
        <h2 style="color:#0f766e;margin:0 0 12px;">New Customer Review Submitted</h2>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Parent Name</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(name)}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Location</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(location || "Not provided")}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Contact</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(contact || "Not provided")}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Child Info</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(childInfo || "Not provided")}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Category</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(category)}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Product</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(product || "Not specified")}</td></tr>
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Rating</td><td style="padding:6px 8px;border:1px solid #e5e7eb;"><strong>${rating} / 5</strong></td></tr>
          ${aspectRatings ? `<tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Aspect Ratings</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(aspectRatings)}</td></tr>` : ""}
          ${highlights ? `<tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Highlights</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(highlights)}</td></tr>` : ""}
          <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Review</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(review)}</td></tr>
          ${suggestions ? `<tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Suggestions</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(suggestions)}</td></tr>` : ""}
          ${safeMediaHref ? `<tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Media Link</td><td style="padding:6px 8px;border:1px solid #e5e7eb;"><a href="${escHtml(safeMediaHref)}">${escHtml(safeMediaHref)}</a></td></tr>` : ""}
        </table>
        <p style="font-size:12px;color:#6b7280;margin-top:12px;">Review is saved as <strong>pending</strong> in Admin → Reviews for moderation.</p>
      </div>
    `;

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 10000);
    let resp: Response;
    try {
      resp = await fetch("https://api.resend.com/emails", {
        method: "POST",
        signal: ac.signal,
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [toEmail],
          subject,
          html,
        }),
      });
    } finally {
      clearTimeout(timer);
    }

    if (!resp.ok) {
      const errText = await resp.text().catch(() => "");
      console.error("Resend review-notify failed:", resp.status, errText);
      return json({ ok: false, error: "Email delivery failed" }, 502, req);
    }

    return json({ ok: true }, 200, req);
  } catch (err) {
    console.error("review-notify error:", err);
    return json({ ok: false, error: "Internal notification error" }, 500, req);
  }
});
