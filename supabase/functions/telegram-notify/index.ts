// ═══════════════════════════════════════════════════════════════════════════
// HoneyBee Learning — Unified Telegram Monitoring Edge Function
//
// Deploy:
//   supabase functions deploy telegram-notify --no-verify-jwt
//
// Supported actions:
//   • status           (Admin JWT)  — Non-secret config & secret presence check
//   • test             (Admin JWT)  — Send test message to a channel
//   • retry            (Admin JWT)  — Retry failed/pending telegram_notifications
//   • cleanup          (Admin JWT)  — Run cleanup_old_analytics(days)
//   • activity_digest  (Admin/Cron) — Send summarized website activity digest
//   • event            (Public/Auth)— Strictly allowlisted real-time event hook
//
// Security: NEVER exposes TELEGRAM_BOT_TOKEN or chat IDs in any response.
// ═══════════════════════════════════════════════════════════════════════════

import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  getCorsHeaders,
  callTelegramApi,
  escHtml,
  fmtINR,
  formatActivityDigestMessage,
  formatActivityEventMessage,
  formatOrderStatusMessage,
  formatSystemErrorMessage,
  getChatIdForChannel,
  getISTDateString,
  loadTelegramConfig,
  resolveChannelForEvent,
  sanitizeText,
  sendAndLogTelegram,
} from "../_shared/telegram.ts";

const ALLOWED_CLIENT_EVENTS = new Set([
  "login",
  "logout",
  "registration",
  "checkout_started",
  "order_failed",
  "image_upload_failed",
  "low_stock_alert",
  "profile_updated",
  "auth_error",
  "client_error",
  "order_status_changed",
  "payment_status_changed",
  "order_cancelled",
]);

const ADMIN_ONLY_EVENTS = new Set([
  "order_status_changed",
  "payment_status_changed",
  "order_cancelled",
  "image_upload_failed",
  "low_stock_alert",
]);

// QA-Audit V2 BUG-006: Account-lifecycle events require an authenticated user JWT
const AUTH_REQUIRED_EVENTS = new Set([
  "login",
  "logout",
  "registration",
  "profile_updated",
]);

function json(data: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

async function getAuthContext(req: Request, admin: SupabaseClient) {
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  const anonKey = (Deno.env.get("SUPABASE_ANON_KEY") ?? "").trim();

  if (!token || token === anonKey) {
    return { user: null, isAdmin: false };
  }
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) {
    return { user: null, isAdmin: false };
  }
  let isAdmin = false;
  if (data.user.email && data.user.email_confirmed_at) {
    const { data: allowRow } = await admin
      .from("admin_allowlist")
      .select("email, is_active")
      .eq("email", data.user.email.toLowerCase())
      .maybeSingle();
    isAdmin = Boolean(allowRow && allowRow.is_active !== false);
  }
  return { user: data.user, isAdmin };
}

function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  let diff = ab.length ^ bb.length;
  const len = Math.max(ab.length, bb.length);
  for (let i = 0; i < len; i++) {
    diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
  }
  return diff === 0;
}

function isCronAuthorized(req: Request): boolean {
  const cronSecret = (Deno.env.get("CRON_SECRET") ?? "").trim();
  if (!cronSecret) return false;
  const header = (req.headers.get("x-cron-secret") ?? "").trim();
  return Boolean(header && safeEqual(header, cronSecret));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(req) });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const adminDashboardBase = Deno.env.get("ADMIN_DASHBOARD_URL") ?? "https://honeybeelearning.co.in/admin/orders";
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "event").trim();

    // ─── 1. STATUS (Admin only — never exposes secret values) ─────────────
    if (action === "status") {
      const auth = await getAuthContext(req, admin);
      if (!auth.isAdmin) return json({ error: "Admin access required" }, 403);
      const config = await loadTelegramConfig(admin);
      return json({
        ok: true,
        has_bot_token: config.hasBotToken,
        channel_secrets: config.channelSecretStatus,
        enabled: config.enabled,
        activity_enabled: config.activityEnabled,
        daily_summary_enabled: config.dailySummaryEnabled,
        daily_summary_time: config.dailySummaryTime,
        timezone: config.timezone,
        cron_secret_configured: Boolean((Deno.env.get("CRON_SECRET") ?? "").trim()),
      });
    }

    // ─── 2. TEST CONNECTIVITY (Admin only) ───────────────────────────────
    if (action === "test") {
      const auth = await getAuthContext(req, admin);
      if (!auth.isAdmin) return json({ error: "Admin access required" }, 403);
      const channel = String(body.channel || "orders").toLowerCase().replace(/[^a-z0-9_]/g, "");
      const res = await sendAndLogTelegram({
        admin,
        channel,
        eventType: "test_connectivity",
        bypassToggle: true,
        allowSystemFallback: false,
        text: formatActivityEventMessage({
          title: "TELEGRAM CONNECTION TEST",
          emoji: "✅",
          customerLabel: auth.user?.email || "Admin",
          activity: `Test message sent to '${channel}' channel from Admin Dashboard`,
          details: "HoneyBee Learning monitoring bot is connected and healthy.",
        }),
      });
      return json({ ok: res.ok, status: res.status, message_id: res.messageId, error: res.error }, res.ok ? 200 : 400);
    }

    // ─── 3. RETRY FAILED/PENDING TELEGRAM NOTIFICATIONS (Admin only) ─────
    if (action === "retry") {
      const auth = await getAuthContext(req, admin);
      if (!auth.isAdmin) return json({ error: "Admin access required" }, 403);

      const botToken = (Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "").trim();
      if (!botToken) return json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not configured." }, 400);

      const staleBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      let query = admin
        .from("telegram_notifications")
        .select("*")
        .or(`status.in.(pending,failed),and(status.eq.sending,updated_at.lt.${staleBefore})`)
        .order("created_at", { ascending: false })
        .limit(15);

      if (body.id) {
        query = query.eq("id", String(body.id));
      }

      const { data: rows } = await query;
      const results: Array<{ id: string; status: string; error?: string }> = [];

      for (const row of rows ?? []) {
        const maxAtt = Number(row.max_attempts || 5);
        if (!body.id && Number(row.attempts || 0) >= maxAtt) {
          results.push({ id: row.id, status: "skipped", error: `Reached max_attempts (${maxAtt}).` });
          continue;
        }
        const chatId = getChatIdForChannel(row.channel);
        if (!chatId) {
          results.push({ id: row.id, status: "failed", error: `Chat ID not configured for '${row.channel}'.` });
          continue;
        }
        const { data: claimed } = await admin
          .from("telegram_notifications")
          .update({ status: "sending", attempts: Number(row.attempts || 0) + 1 })
          .eq("id", row.id)
          .or(`status.in.(pending,failed),and(status.eq.sending,updated_at.lt.${staleBefore})`)
          .select("id")
          .maybeSingle();
        if (!claimed) continue;

        const out = await callTelegramApi({ botToken, chatId, text: row.message_text });
        await admin
          .from("telegram_notifications")
          .update({
            status: out.ok ? "sent" : "failed",
            attempts: Number(row.attempts || 0) + Math.max(1, out.attempts),
            telegram_message_id: out.messageId ?? null,
            error_message: out.ok ? null : (out.error ?? "Retry failed"),
            sent_at: out.ok ? new Date().toISOString() : null,
          })
          .eq("id", row.id);
        results.push({ id: row.id, status: out.ok ? "sent" : "failed", ...(out.error ? { error: out.error } : {}) });
      }

      return json({ ok: true, retried: results.length, results });
    }

    // ─── 4. ANALYTICS RETENTION CLEANUP (Admin or Cron) ──────────────────
    if (action === "cleanup") {
      const auth = await getAuthContext(req, admin);
      if (!auth.isAdmin && !isCronAuthorized(req)) return json({ error: "Unauthorized" }, 403);
      const retentionDays = Math.max(30, Math.min(730, Number(body.retention_days || 90)));
      const { data, error } = await admin.rpc("cleanup_old_analytics", { p_retention_days: retentionDays });
      if (error) return json({ ok: false, error: error.message }, 500);
      return json(data);
    }

    // ─── 5. PERIODIC ACTIVITY DIGEST (Admin or Cron — non-spammy!) ───────
    if (action === "activity_digest") {
      const auth = await getAuthContext(req, admin);
      if (!auth.isAdmin && !isCronAuthorized(req)) return json({ error: "Unauthorized" }, 403);
      const config = await loadTelegramConfig(admin);
      const channel = resolveChannelForEvent("activity_digest", config);
      if (!channel && !body.force) return json({ ok: true, status: "skipped", reason: "Activity digest disabled." });

      const windowMinutes = Math.max(5, Math.min(1440, Number(body.window_minutes || 1440)));
      const { data: digest, error } = await admin.rpc("get_activity_digest_window", { p_minutes: windowMinutes });
      if (error || !digest) return json({ ok: false, error: error?.message || "Digest query failed" }, 500);

      // Skip empty windows unless forced by admin
      const hasActivity = Number(digest.sessions || 0) > 0 || Number(digest.abandoned_carts || 0) > 0;
      if (!hasActivity && !body.force) {
        return json({ ok: true, status: "skipped", reason: "No activity in window." });
      }

      const dedupeKey = body.force
        ? undefined
        : (windowMinutes >= 1440
          ? `digest:daily:${getISTDateString()}`
          : `digest:${windowMinutes}:${new Date().toISOString().slice(0, 15)}`);
      const res = await sendAndLogTelegram({
        admin,
        channel: channel || "activity",
        eventType: "activity_digest",
        dedupeKey,
        bypassToggle: Boolean(body.force),
        text: formatActivityDigestMessage(digest as Record<string, unknown>),
        metadata: { window_minutes: windowMinutes, sessions: digest.sessions, abandoned_carts: digest.abandoned_carts },
      });
      return json({ ok: res.ok, status: res.status, error: res.error, digest });
    }

    // ─── 6. ALLOWLISTED EVENT HOOK (Non-blocking real-time alerts) ───────
    const eventType = String(body.event_type || "").trim();
    if (!ALLOWED_CLIENT_EVENTS.has(eventType)) {
      return json({ ok: false, error: `Unsupported event type: ${eventType}` }, 400);
    }

    const auth = await getAuthContext(req, admin);
    if (ADMIN_ONLY_EVENTS.has(eventType) && !auth.isAdmin) {
      return json({ error: "Admin access required for this event." }, 403);
    }
    if (AUTH_REQUIRED_EVENTS.has(eventType) && (!auth.user || !auth.user.email_confirmed_at)) {
      return json({ error: "Verified sign-in required for this event." }, 401);
    }

    // BUG-022: Server-side rate limit for public (non-admin) event hook calls (10 / 5 min per IP)
    if (!auth.isAdmin) {
      const clientIp = (
        req.headers.get("cf-connecting-ip") ||
        (req.headers.get("x-forwarded-for") || "").split(",")[0] ||
        req.headers.get("x-real-ip") ||
        "unknown"
      ).trim().slice(0, 80);
      const { data: rlAllowed, error: rlErr } = await admin.rpc("check_rate_limit", {
        p_bucket: "telegram_event_ip",
        p_key: `${clientIp}:${auth.user?.id || "anon"}`,
        p_max_hits: 10,
        p_window_seconds: 300,
      });
      if (!rlErr && rlAllowed === false) {
        return new Response(JSON.stringify({ ok: false, error: "Too many events. Please slow down." }), {
          status: 429,
          headers: { ...getCorsHeaders(req), "Content-Type": "application/json", "Retry-After": "300" },
        });
      }
    }

    const config = await loadTelegramConfig(admin);
    const channel = resolveChannelForEvent(eventType, config);
    if (!channel) {
      return json({ ok: true, status: "skipped", reason: "Event disabled by notification settings." });
    }

    const meta = (body.metadata && typeof body.metadata === "object") ? (body.metadata as Record<string, unknown>) : {};
    const sessionId = sanitizeText(body.session_id || "", 64) || null;
    const page = sanitizeText(body.page || "", 160) || undefined;
    const userMeta = (auth.user?.user_metadata ?? {}) as Record<string, unknown>;
    const customerLabel = auth.user
      ? sanitizeText(userMeta.full_name || userMeta.name || auth.user.email?.split("@")[0] || "Signed-in Customer", 80)
      : `Anonymous Visitor${sessionId ? ` (${sessionId.slice(0, 6)})` : ""}`;

    let text = "";
    let dedupeKey: string | undefined;
    let relatedOrderId: string | null = null;

    if (eventType === "login" || eventType === "logout" || eventType === "registration" || eventType === "profile_updated") {
      if (eventType === "login" || eventType === "registration" || eventType === "profile_updated") {
        // Dedupe per user per 5-minute window to avoid duplicate reload alerts
        const bucket = Math.floor(Date.now() / (5 * 60 * 1000));
        dedupeKey = `${eventType}:${auth.user?.id || sessionId || "anon"}:${bucket}`;
      } else if (eventType === "logout") {
        const bucket = Math.floor(Date.now() / (60 * 1000));
        dedupeKey = `logout:${auth.user?.id || sessionId || "anon"}:${bucket}`;
      }
      const map: Record<string, { title: string; emoji: string; activity: string }> = {
        login: { title: "CUSTOMER LOGIN", emoji: "🔑", activity: "Signed in with Google" },
        logout: { title: "CUSTOMER LOGOUT", emoji: "👋", activity: "Signed out" },
        registration: { title: "NEW CUSTOMER REGISTERED", emoji: "🌟", activity: "Created a new HoneyBee account" },
        profile_updated: { title: "CUSTOMER PROFILE UPDATED", emoji: "👤", activity: "Updated profile details" },
      };
      const info = map[eventType];
      text = formatActivityEventMessage({
        title: info.title,
        emoji: info.emoji,
        customerLabel,
        activity: info.activity,
        page,
        sessionId: sessionId || undefined,
        source: sanitizeText(meta.traffic_source || "", 60) || undefined,
      });
    } else if (eventType === "checkout_started") {
      const bucket = Math.floor(Date.now() / (15 * 60 * 1000));
      dedupeKey = `checkout:${sessionId || auth.user?.id || "anon"}:${bucket}`;
      text = formatActivityEventMessage({
        title: "CHECKOUT INITIATED",
        emoji: "🛒",
        customerLabel,
        activity: "Opened cart & began checkout",
        page: page || "/cart",
        sessionId: sessionId || undefined,
        details: meta.item_count ? `${Number(meta.item_count)} item(s) · ${fmtINR(meta.subtotal)}` : undefined,
      });
    } else if (eventType === "order_status_changed" || eventType === "payment_status_changed" || eventType === "order_cancelled") {
      const orderNumber = sanitizeText(meta.order_number || "", 40);
      if (!orderNumber) return json({ ok: false, error: "order_number required" }, 400);
      const { data: order } = await admin.from("orders").select("*").eq("order_number", orderNumber).maybeSingle();
      if (!order) return json({ ok: false, error: "Order not found" }, 404);
      relatedOrderId = order.id;
      text = formatOrderStatusMessage({
        orderNumber: order.order_number,
        customerName: order.customer_name,
        oldOrderStatus: sanitizeText(meta.old_order_status || "", 30) || undefined,
        newOrderStatus: order.order_status,
        oldPaymentStatus: sanitizeText(meta.old_payment_status || "", 30) || undefined,
        newPaymentStatus: order.payment_status,
        totalAmount: Number(order.total_amount || 0),
        note: sanitizeText(meta.note || "", 180) || undefined,
        adminUrl: `${adminDashboardBase.replace(/\/$/, "")}?order=${encodeURIComponent(order.order_number)}`,
      });
    } else if (eventType === "order_failed") {
      const errBucket = Math.floor(Date.now() / (2 * 60 * 1000));
      dedupeKey = `order-fail:${sessionId || "anon"}:${errBucket}`;
      text = formatSystemErrorMessage({
        area: "Order Creation",
        summary: "Customer checkout failed to create an order",
        error: sanitizeText(meta.error || "Unknown error", 300),
        context: `Session: ${sessionId ? sessionId.slice(0, 8) : "—"} · Items: ${Number(meta.item_count || 0)}`,
      });
    } else if (eventType === "low_stock_alert") {
      const items = Array.isArray(meta.items) ? meta.items.slice(0, 15) : [];
      if (!items.length) return json({ ok: false, error: "No low-stock items supplied" }, 400);
      const dayBucket = getISTDateString();
      dedupeKey = `low-stock:${dayBucket}:${items.length}`;
      const lines = items.map((it: unknown) => {
        const row = (it && typeof it === "object") ? (it as Record<string, unknown>) : {};
        return `• ${escHtml(sanitizeText(row.label || "Item", 80))} — <b>${Number(row.stock_qty ?? 0)} left</b> (min ${Number(row.threshold ?? 5)})`;
      });
      text = `<b>⚠️ LOW STOCK ALERT</b>\n\n${lines.join("\n")}\n\nManage: ${adminDashboardBase.replace(/\/orders\/?$/, "/inventory#stock")}`;
    } else if (eventType === "image_upload_failed" || eventType === "auth_error" || eventType === "client_error") {
      const errText = sanitizeText(meta.error || "Unexpected error", 300);
      const hourBucket = new Date().toISOString().slice(0, 13);
      dedupeKey = `${eventType}:${errText.slice(0, 60)}:${hourBucket}`;
      text = formatSystemErrorMessage({
        area: eventType === "image_upload_failed" ? "Image Upload" : eventType === "auth_error" ? "Authentication" : "Frontend JavaScript",
        summary: eventType === "image_upload_failed"
          ? "Product image upload failed in Admin"
          : eventType === "auth_error"
            ? "Authentication error detected"
            : "Unhandled JavaScript error on storefront",
        error: errText,
        context: [page ? `Page: ${page}` : "", sessionId ? `Session: ${sessionId.slice(0, 8)}` : ""].filter(Boolean).join(" · "),
      });
    }

    const res = await sendAndLogTelegram({
      admin,
      channel,
      eventType,
      text,
      dedupeKey,
      relatedOrderId,
      relatedUserId: auth.user?.id ?? null,
      sessionId,
      metadata: { page: page || null },
    });

    return json({ ok: res.ok, status: res.status, message_id: res.messageId, error: res.error });
  } catch (err) {
    return json({ ok: false, error: err instanceof Error ? err.message : "Internal error" }, 500);
  }
});
