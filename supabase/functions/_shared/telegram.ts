// ═══════════════════════════════════════════════════════════════════════════
// HoneyBee Learning — Shared Telegram Notification Service (Edge Functions)
//
// Single Telegram Bot, multiple configurable channels via env secrets:
//   TELEGRAM_BOT_TOKEN
//   TELEGRAM_ORDERS_CHAT_ID
//   TELEGRAM_ACTIVITY_CHAT_ID
//   TELEGRAM_CRM_CHAT_ID
//   TELEGRAM_SYSTEM_CHAT_ID
//   TELEGRAM_DAILY_SUMMARY_CHAT_ID
//
// Optional toggles (default enabled unless "false"):
//   TELEGRAM_NOTIFICATIONS_ENABLED
//   TELEGRAM_ACTIVITY_NOTIFICATIONS_ENABLED
//   TELEGRAM_DAILY_SUMMARY_ENABLED
//   TELEGRAM_DAILY_SUMMARY_TIME  (e.g. "21:00" IST)
//
// Security: Bot token NEVER leaves the backend or appears in API responses.
// ═══════════════════════════════════════════════════════════════════════════

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

export const ALLOWED_CORS_ORIGINS = new Set([
  "https://honeybeelearning.co.in",
  "https://honeybee-learning-store-git-main-bpsurya96.vercel.app",
  "http://localhost:4321",
]);

export function getCorsHeaders(req?: Request): Record<string, string> {
  const origin = req?.headers?.get("origin")?.trim().replace(/\/+$/, "") || "";
  const allowedOrigin = ALLOWED_CORS_ORIGINS.has(origin)
    ? origin
    : "https://honeybeelearning.co.in";
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export const CORS_HEADERS = getCorsHeaders();

export type TelegramChannel = "orders" | "activity" | "crm" | "system" | "daily_summary" | string;

export interface TelegramConfig {
  enabled: boolean;
  activityEnabled: boolean;
  dailySummaryEnabled: boolean;
  dailySummaryTime: string;
  timezone: string;
  highValueThresholdInr: number;
  channels: Record<string, { label: string; enabled: boolean }>;
  eventRouting: Record<string, string>;
  hasBotToken: boolean;
  channelSecretStatus: Record<string, boolean>;
}

const DEFAULT_CHANNEL_ENV_MAP: Record<string, string> = {
  orders: "TELEGRAM_ORDERS_CHAT_ID",
  activity: "TELEGRAM_ACTIVITY_CHAT_ID",
  crm: "TELEGRAM_CRM_CHAT_ID",
  system: "TELEGRAM_SYSTEM_CHAT_ID",
  daily_summary: "TELEGRAM_DAILY_SUMMARY_CHAT_ID",
};

export const DEFAULT_EVENT_ROUTING: Record<string, string> = {
  order_created: "orders",
  order_confirmed: "orders",
  order_status_changed: "orders",
  payment_status_changed: "orders",
  order_cancelled: "orders",
  high_value_order: "orders",
  order_failed: "orders",
  email_failed: "system",
  login: "disabled",
  logout: "disabled",
  checkout_started: "disabled",
  activity_digest: "activity",
  registration: "crm",
  first_time_customer: "crm",
  repeat_customer: "crm",
  profile_updated: "crm",
  customer_milestone: "crm",
  image_upload_failed: "system",
  low_stock_alert: "orders",
  auth_error: "system",
  edge_function_error: "system",
  supabase_error: "system",
  telegram_failed: "system",
  client_error: "system",
  daily_summary: "daily_summary",
};

export function escHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function fmtINR(val: unknown): string {
  const num = Number(val ?? 0);
  return "₹" + (Number.isFinite(num) ? num : 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

export function fmtIST(iso?: string | Date | null): string {
  try {
    const dt = iso ? new Date(iso) : new Date();
    return dt.toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST";
  } catch {
    return new Date().toISOString();
  }
}

export function getISTDateString(offsetDays = 0): string {
  const now = new Date();
  const istMs = now.getTime() + 5.5 * 60 * 60 * 1000 + offsetDays * 86400 * 1000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function sanitizeText(val: unknown, maxLen = 400): string {
  return String(val ?? "")
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/bot\d+:[A-Za-z0-9_-]{20,}/gi, "bot[REDACTED]")
    .replace(/re_[A-Za-z0-9_]{16,}/g, "re_[REDACTED]")
    .replace(/sb_(?:secret|publishable)_[A-Za-z0-9_-]+/g, "sb_[REDACTED]")
    .replace(/[\r\n\t]+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function maskEmail(email: string | null | undefined): string {
  if (!email || !email.includes("@")) return "—";
  const [local, domain] = email.split("@");
  if (local.length <= 2) return `${local[0] || "*"}***@${domain}`;
  return `${local.slice(0, 2)}***@${domain}`;
}

export function maskPhone(phone: string | null | undefined): string {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (digits.length < 4) return "—";
  return `••••••${digits.slice(-4)}`;
}

function envBool(name: string, defaultVal = true): boolean {
  const raw = Deno.env.get(name);
  if (raw === undefined || raw === "") return defaultVal;
  return !["false", "0", "no", "off"].includes(raw.trim().toLowerCase());
}

export function getChatIdForChannel(channel: TelegramChannel): string {
  const envName = DEFAULT_CHANNEL_ENV_MAP[channel] ?? `TELEGRAM_${channel.toUpperCase()}_CHAT_ID`;
  return (Deno.env.get(envName) ?? "").trim();
}

export function getChannelSecretStatus(): Record<string, boolean> {
  const status: Record<string, boolean> = {};
  for (const ch of Object.keys(DEFAULT_CHANNEL_ENV_MAP)) {
    status[ch] = Boolean(getChatIdForChannel(ch));
  }
  return status;
}

export async function loadTelegramConfig(admin: SupabaseClient): Promise<TelegramConfig> {
  const { data } = await admin
    .from("store_settings")
    .select("value_json")
    .eq("key", "notification_config")
    .maybeSingle();

  const db = (data?.value_json ?? {}) as Record<string, unknown>;
  const dbChannels = (db.telegram_channels && typeof db.telegram_channels === "object")
    ? (db.telegram_channels as Record<string, { label: string; enabled: boolean }>)
    : {};
  const dbRouting = (db.telegram_event_routing && typeof db.telegram_event_routing === "object")
    ? (db.telegram_event_routing as Record<string, string>)
    : {};

  const channels: Record<string, { label: string; enabled: boolean }> = {
    orders: { label: "Orders & Sales", enabled: true },
    activity: { label: "Website Activity & Visitors", enabled: true },
    crm: { label: "Customer & CRM Events", enabled: true },
    system: { label: "System Health & Errors", enabled: true },
    daily_summary: { label: "Daily Business Summary", enabled: true },
    ...dbChannels,
  };

  return {
    enabled: envBool("TELEGRAM_NOTIFICATIONS_ENABLED", true) && db.telegram_enabled !== false,
    activityEnabled: envBool("TELEGRAM_ACTIVITY_NOTIFICATIONS_ENABLED", true) && db.telegram_activity_enabled !== false,
    dailySummaryEnabled: envBool("TELEGRAM_DAILY_SUMMARY_ENABLED", true) && db.telegram_daily_summary_enabled !== false,
    dailySummaryTime: String(Deno.env.get("TELEGRAM_DAILY_SUMMARY_TIME") || db.telegram_daily_summary_time || "21:00"),
    timezone: String(db.telegram_timezone || "Asia/Kolkata"),
    highValueThresholdInr: Math.max(0, Number(db.telegram_high_value_threshold_inr ?? 1500)),
    channels,
    eventRouting: { ...DEFAULT_EVENT_ROUTING, ...dbRouting },
    hasBotToken: Boolean((Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "").trim()),
    channelSecretStatus: getChannelSecretStatus(),
  };
}

export function resolveChannelForEvent(eventType: string, config: TelegramConfig): TelegramChannel | null {
  const routed = config.eventRouting[eventType] ?? DEFAULT_EVENT_ROUTING[eventType];
  if (!routed || routed === "disabled") return null;
  if (!config.enabled) return null;
  if (routed === "activity" && !config.activityEnabled) return null;
  if (routed === "daily_summary" && !config.dailySummaryEnabled) return null;
  const chMeta = config.channels[routed];
  if (chMeta && chMeta.enabled === false) return null;
  return routed;
}

function truncateTelegram(text: string): string {
  if (text.length <= 4000) return text;
  return text.slice(0, 3960) + "\n\n<i>…(truncated)</i>";
}

export async function callTelegramApi(params: {
  botToken: string;
  chatId: string;
  text: string;
  disableWebPagePreview?: boolean;
  maxAttempts?: number;
}): Promise<{ ok: boolean; messageId?: string; error?: string; attempts: number; retryable?: boolean }> {
  const maxAttempts = Math.max(1, Math.min(4, params.maxAttempts ?? 3));
  const url = `https://api.telegram.org/bot${params.botToken}/sendMessage`;
  const payload = {
    chat_id: params.chatId,
    text: truncateTelegram(params.text),
    parse_mode: "HTML",
    disable_web_page_preview: params.disableWebPagePreview ?? true,
  };

  let lastErr = "Telegram delivery failed";
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);

      const raw = await res.text();
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = {};
      }

      if (res.ok && parsed.ok === true) {
        const resultObj = parsed.result as Record<string, unknown> | undefined;
        return {
          ok: true,
          messageId: resultObj?.message_id ? String(resultObj.message_id) : undefined,
          attempts: attempt,
        };
      }

      const desc = sanitizeText(parsed.description || raw || `HTTP ${res.status}`, 250);
      lastErr = `Telegram HTTP ${res.status}: ${desc}`;

      // Retry only on 429 (rate limit) or 5xx (temporary server error)
      const isRetryable = res.status === 429 || res.status >= 500;
      if (!isRetryable || attempt === maxAttempts) {
        return { ok: false, error: lastErr, attempts: attempt, retryable: isRetryable };
      }

      const paramsObj = parsed.parameters as Record<string, unknown> | undefined;
      const retryAfterSec = Math.min(5, Math.max(1, Number(paramsObj?.retry_after ?? attempt)));
      await new Promise((r) => setTimeout(r, retryAfterSec * 1000));
    } catch (err) {
      lastErr = sanitizeText(err instanceof Error ? err.message : "Network error", 250);
      if (attempt === maxAttempts) {
        return { ok: false, error: lastErr, attempts: attempt, retryable: true };
      }
      await new Promise((r) => setTimeout(r, attempt * 1000));
    }
  }

  return { ok: false, error: lastErr, attempts: maxAttempts, retryable: true };
}

export interface SendTelegramOpts {
  admin: SupabaseClient;
  channel: TelegramChannel;
  eventType: string;
  text: string;
  dedupeKey?: string;
  relatedOrderId?: string | null;
  relatedUserId?: string | null;
  sessionId?: string | null;
  metadata?: Record<string, unknown>;
  bypassToggle?: boolean;
  allowSystemFallback?: boolean;
  disableWebPagePreview?: boolean;
}

export interface SendTelegramResult {
  ok: boolean;
  status: "sent" | "failed" | "skipped" | "duplicate";
  messageId?: string;
  error?: string;
  logId?: string;
}

export async function sendAndLogTelegram(opts: SendTelegramOpts): Promise<SendTelegramResult> {
  const { admin, channel, eventType } = opts;
  const text = truncateTelegram(opts.text);
  const config = await loadTelegramConfig(admin);

  // Dedupe check — prevents duplicate notifications on concurrent calls / retries
  // Allows reclaiming rows stuck in 'sending' for >5 minutes after a crash.
  let existingRow: { id: string; status: string; attempts?: number | null; telegram_message_id?: string | null; updated_at?: string | null } | null = null;
  if (opts.dedupeKey) {
    const { data: existing } = await admin
      .from("telegram_notifications")
      .select("id, status, attempts, telegram_message_id, updated_at")
      .eq("dedupe_key", opts.dedupeKey)
      .maybeSingle();

    existingRow = existing;

    const isStaleSending = Boolean(
      existing && existing.status === "sending" && existing.updated_at &&
      (Date.now() - new Date(existing.updated_at).getTime()) > 5 * 60 * 1000
    );

    if (existing && (existing.status === "sent" || (existing.status === "sending" && !isStaleSending))) {
      return {
        ok: existing.status === "sent",
        status: "duplicate",
        messageId: existing.telegram_message_id ?? undefined,
        logId: existing.id,
      };
    }
  }

  // Respect toggles unless explicitly bypassed (e.g. admin "Test Connection")
  const channelCfg = config.channels[channel];
  const disabledReason = !opts.bypassToggle
    ? (!config.enabled
      ? "Telegram notifications disabled."
      : (channel === "activity" && !config.activityEnabled)
        ? "Activity notifications disabled."
        : (channel === "daily_summary" && !config.dailySummaryEnabled)
          ? "Daily summary notifications disabled."
          : (channelCfg && channelCfg.enabled === false)
            ? `Channel '${channel}' disabled.`
            : null)
    : null;

  const botToken = (Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "").trim();
  const chatId = getChatIdForChannel(channel);
  const envMissing = !botToken
    ? "TELEGRAM_BOT_TOKEN not configured in Supabase Edge Function secrets."
    : !chatId
      ? `Chat ID secret for channel '${channel}' (${DEFAULT_CHANNEL_ENV_MAP[channel] ?? `TELEGRAM_${channel.toUpperCase()}_CHAT_ID`}) not configured.`
      : null;

  if (disabledReason || envMissing) {
    const finalStatus = disabledReason ? "skipped" : "failed";
    const errMsg = disabledReason || envMissing || "";
    const { data: inserted } = await admin
      .from("telegram_notifications")
      .upsert(
        {
          channel,
          event_type: eventType,
          dedupe_key: opts.dedupeKey ?? null,
          related_order_id: opts.relatedOrderId ?? null,
          related_user_id: opts.relatedUserId ?? null,
          session_id: opts.sessionId ?? null,
          message_text: text,
          metadata: opts.metadata ?? {},
          status: finalStatus,
          attempts: 0,
          error_message: errMsg,
        },
        { onConflict: "dedupe_key", ignoreDuplicates: false }
      )
      .select("id")
      .maybeSingle();

    return { ok: false, status: finalStatus, error: errMsg, logId: inserted?.id };
  }

  // Atomic claim: reclaim failed/stale-sending rows via conditional update, or insert new row with ignoreDuplicates: true
  let logRow: { id: string; attempts: number } | null = null;
  let insErr: unknown = null;
  if (opts.dedupeKey && existingRow) {
    let claimQuery = admin
      .from("telegram_notifications")
      .update({
        channel,
        event_type: eventType,
        related_order_id: opts.relatedOrderId ?? null,
        related_user_id: opts.relatedUserId ?? null,
        session_id: opts.sessionId ?? null,
        message_text: text,
        metadata: opts.metadata ?? {},
        status: "sending",
        attempts: Number(existingRow.attempts || 0) + 1,
        error_message: null,
      })
      .eq("id", existingRow.id)
      .eq("status", existingRow.status);
    if (existingRow.updated_at) {
      claimQuery = claimQuery.eq("updated_at", existingRow.updated_at);
    }
    const reclaimRes = await claimQuery.select("id, attempts").maybeSingle();
    logRow = reclaimRes.data;
    insErr = reclaimRes.error;
    if (!insErr && !logRow) {
      return { ok: false, status: "duplicate" };
    }
  } else if (opts.dedupeKey) {
    const claimRes = await admin
      .from("telegram_notifications")
      .upsert(
        {
          channel,
          event_type: eventType,
          dedupe_key: opts.dedupeKey,
          related_order_id: opts.relatedOrderId ?? null,
          related_user_id: opts.relatedUserId ?? null,
          session_id: opts.sessionId ?? null,
          message_text: text,
          metadata: opts.metadata ?? {},
          status: "sending",
          attempts: 1,
        },
        { onConflict: "dedupe_key", ignoreDuplicates: true }
      )
      .select("id, attempts")
      .maybeSingle();
    logRow = claimRes.data;
    insErr = claimRes.error;
    if (!insErr && !logRow) {
      return { ok: false, status: "duplicate" };
    }
  } else {
    const insRes = await admin
      .from("telegram_notifications")
      .insert({
        channel,
        event_type: eventType,
        dedupe_key: null,
        related_order_id: opts.relatedOrderId ?? null,
        related_user_id: opts.relatedUserId ?? null,
        session_id: opts.sessionId ?? null,
        message_text: text,
        metadata: opts.metadata ?? {},
        status: "sending",
        attempts: 1,
      })
      .select("id, attempts")
      .maybeSingle();
    logRow = insRes.data;
    insErr = insRes.error;
  }

  if (insErr && !logRow) {
    // Fallback direct send without failing hard
    const direct = await callTelegramApi({
      botToken,
      chatId,
      text,
      disableWebPagePreview: opts.disableWebPagePreview,
    });
    return { ok: direct.ok, status: direct.ok ? "sent" : "failed", messageId: direct.messageId, error: direct.error };
  }

  const outcome = await callTelegramApi({
    botToken,
    chatId,
    text,
    disableWebPagePreview: opts.disableWebPagePreview,
  });

  if (logRow?.id) {
    await admin
      .from("telegram_notifications")
      .update({
        status: outcome.ok ? "sent" : "failed",
        attempts: outcome.attempts,
        telegram_message_id: outcome.messageId ?? null,
        error_message: outcome.ok ? null : (outcome.error ?? "Delivery failed"),
        sent_at: outcome.ok ? new Date().toISOString() : null,
        next_retry_at: outcome.ok ? new Date().toISOString() : new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      })
      .eq("id", logRow.id);
  }

  // Single non-recursive alert to System channel when another channel fails permanently
  if (!outcome.ok && opts.allowSystemFallback !== false && channel !== "system") {
    await sendAndLogTelegram({
      admin,
      channel: "system",
      eventType: "telegram_failed",
      dedupeKey: `tg-fail:${channel}:${eventType}:${new Date().toISOString().slice(0, 13)}`,
      allowSystemFallback: false,
      text: formatSystemErrorMessage({
        area: `Telegram Delivery (${channel})`,
        summary: `Failed to deliver '${eventType}' notification`,
        error: outcome.error || "Unknown Telegram API error",
      }),
    }).catch(() => {});
  }

  return {
    ok: outcome.ok,
    status: outcome.ok ? "sent" : "failed",
    messageId: outcome.messageId,
    error: outcome.error,
    logId: logRow?.id,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
// Message Templates (HTML parse mode — strictly escaped)
// ═══════════════════════════════════════════════════════════════════════════

export interface OrderTemplateData {
  order_number: string;
  customer_name: string;
  customer_email?: string;
  customer_phone?: string;
  total_amount: number;
  order_status: string;
  payment_status: string;
  customer_notes?: string | null;
  created_at?: string;
}

export interface OrderItemTemplateData {
  product_name_snapshot: string;
  product_type?: string;
  age_band?: string | null;
  child_age?: number | null;
  child_name?: string | null;
  quantity: number;
  total_price?: number;
}

export function formatNewOrderMessage(
  order: OrderTemplateData,
  items: OrderItemTemplateData[],
  adminUrl: string,
  highValueThreshold: number
): string {
  const isHighValue = highValueThreshold > 0 && Number(order.total_amount || 0) >= highValueThreshold;
  const header = isHighValue ? "💎 <b>HIGH-VALUE ORDER RECEIVED</b>" : "🐝 <b>NEW HONEYBEE ORDER</b>";
  const lines = items.map((it) => {
    const parts = [escHtml(it.product_name_snapshot), `×${it.quantity}`];
    if (it.product_type) parts.push(it.product_type === "customized" ? "Customized" : "Standard");
    if (it.age_band) parts.push(`Age ${escHtml(it.age_band)}`);
    const child = it.child_name ? ` · <i>Child: ${escHtml(it.child_name)}</i>` : "";
    return `• ${parts.join(" · ")}${child}`;
  });

  return [
    header,
    "",
    `<b>Order:</b> <code>${escHtml(order.order_number)}</code>`,
    `<b>Customer:</b> ${escHtml(order.customer_name)}`,
    `<b>Phone:</b> ${escHtml(maskPhone(order.customer_phone || ""))}`,
    `<b>Email:</b> ${escHtml(maskEmail(order.customer_email))}`,
    "",
    `<b>Items (${items.length}):</b>`,
    ...lines,
    "",
    `<b>Amount:</b> ${fmtINR(order.total_amount)}`,
    `<b>Order Status:</b> ${escHtml(order.order_status)}`,
    `<b>Payment:</b> ${escHtml(order.payment_status)}`,
    `<b>Time:</b> ${fmtIST(order.created_at)}`,
    order.customer_notes ? `<b>Notes:</b> ${escHtml(sanitizeText(order.customer_notes, 200))}` : "",
    "",
    `<a href="${escHtml(adminUrl)}">Open Order in Admin →</a>`,
  ].filter(Boolean).join("\n");
}

export function formatOrderStatusMessage(params: {
  orderNumber: string;
  customerName: string;
  oldOrderStatus?: string;
  newOrderStatus: string;
  oldPaymentStatus?: string;
  newPaymentStatus: string;
  totalAmount?: number;
  note?: string;
  adminUrl?: string;
}): string {
  const isCancel = params.newOrderStatus === "cancelled";
  const isConfirmed = params.newOrderStatus === "confirmed" && params.oldOrderStatus !== "confirmed";
  const header = isCancel
    ? "❌ <b>ORDER CANCELLED</b>"
    : isConfirmed
      ? "✅ <b>ORDER CONFIRMED</b>"
      : (params.oldPaymentStatus && params.oldPaymentStatus !== params.newPaymentStatus)
        ? "💳 <b>PAYMENT STATUS UPDATED</b>"
        : "🔄 <b>ORDER STATUS UPDATED</b>";

  const lines = [
    header,
    "",
    `<b>Order:</b> <code>${escHtml(params.orderNumber)}</code>`,
    `<b>Customer:</b> ${escHtml(params.customerName)}`,
  ];
  if (params.totalAmount !== undefined) lines.push(`<b>Amount:</b> ${fmtINR(params.totalAmount)}`);
  if (params.oldOrderStatus && params.oldOrderStatus !== params.newOrderStatus) {
    lines.push(`<b>Order Status:</b> ${escHtml(params.oldOrderStatus)} → <b>${escHtml(params.newOrderStatus)}</b>`);
  } else {
    lines.push(`<b>Order Status:</b> ${escHtml(params.newOrderStatus)}`);
  }
  if (params.oldPaymentStatus && params.oldPaymentStatus !== params.newPaymentStatus) {
    lines.push(`<b>Payment:</b> ${escHtml(params.oldPaymentStatus)} → <b>${escHtml(params.newPaymentStatus)}</b>`);
  } else {
    lines.push(`<b>Payment:</b> ${escHtml(params.newPaymentStatus)}`);
  }
  if (params.note) lines.push(`<b>Note:</b> ${escHtml(sanitizeText(params.note, 200))}`);
  lines.push(`<b>Time:</b> ${fmtIST()}`);
  if (params.adminUrl) lines.push("", `<a href="${escHtml(params.adminUrl)}">View Order in Admin →</a>`);
  return lines.join("\n");
}

export function formatActivityEventMessage(params: {
  title: string;
  emoji: string;
  customerLabel: string;
  activity: string;
  page?: string;
  product?: string;
  sessionId?: string;
  source?: string;
  details?: string;
}): string {
  const lines = [
    `${params.emoji} <b>${escHtml(params.title)}</b>`,
    "",
    `<b>Customer:</b> ${escHtml(params.customerLabel)}`,
    `<b>Activity:</b> ${escHtml(params.activity)}`,
  ];
  if (params.product) lines.push(`<b>Product:</b> ${escHtml(params.product)}`);
  if (params.page) lines.push(`<b>Page:</b> ${escHtml(params.page)}`);
  if (params.source) lines.push(`<b>Source:</b> ${escHtml(params.source)}`);
  if (params.details) lines.push(`<b>Details:</b> ${escHtml(sanitizeText(params.details, 200))}`);
  if (params.sessionId) lines.push(`<b>Session:</b> <code>${escHtml(params.sessionId.slice(0, 8))}</code>`);
  lines.push(`<b>Time:</b> ${fmtIST()}`);
  return lines.join("\n");
}

export function formatActivityDigestMessage(d: Record<string, unknown>): string {
  const topProds = Array.isArray(d.top_products) ? (d.top_products as Array<{ name: string; views: number }>) : [];
  const journeys = Array.isArray(d.active_journeys)
    ? (d.active_journeys as Array<{
      session_short: string;
      is_logged_in: boolean;
      device_type: string;
      traffic_source: string;
      page_count: number;
      landing_page: string;
      exit_page: string;
    }>)
    : [];

  const mins = Number(d.window_minutes || 1440);
  const windowLabel = mins >= 1440
    ? "Last 24 Hours"
    : (mins >= 60 && mins % 60 === 0 ? `Last ${mins / 60} hr` : `Last ${mins} min`);

  const lines = [
    `👀 <b>WEBSITE ACTIVITY DIGEST (${windowLabel})</b>`,
    "",
    `• Unique Visitors: <b>${Number(d.unique_visitors || 0)}</b>`,
    `• Sessions: <b>${Number(d.sessions || 0)}</b>`,
    `• Page Views: <b>${Number(d.page_views || 0)}</b>`,
    `• Product Views: <b>${Number(d.product_views || 0)}</b>`,
    `• Add to Cart: <b>${Number(d.add_to_cart || 0)}</b>`,
    `• Checkouts Started: <b>${Number(d.checkouts_started || 0)}</b>`,
    `• Orders Placed: <b>${Number(d.orders_placed || 0)}</b>`,
    `• Abandoned Carts (30m+ idle): <b>${Number(d.abandoned_carts || 0)}</b>`,
    `• Logins / Sign-ups: ${Number(d.logins || 0)} / ${Number(d.registrations || 0)}`,
  ];

  if (topProds.length) {
    lines.push("", "<b>Top Viewed Products</b>");
    topProds.forEach((p, i) => lines.push(`${i + 1}. ${escHtml(p.name)} — ${p.views} views`));
  }

  if (journeys.length) {
    lines.push("", "<b>Recent Session Journeys</b>");
    journeys.slice(0, 5).forEach((j) => {
      const who = j.is_logged_in ? "Member" : "Visitor";
      lines.push(`• <code>${escHtml(j.session_short)}</code> (${who}, ${escHtml(j.device_type)}, ${escHtml(j.traffic_source)}): ${escHtml(j.landing_page || "/")} → ${escHtml(j.exit_page || "/")} (${j.page_count}p)`);
    });
  }

  lines.push("", `<i>Generated ${fmtIST()}</i>`);
  return lines.join("\n");
}

export function formatSystemErrorMessage(params: {
  area: string;
  summary: string;
  error: string;
  context?: string;
}): string {
  const lines = [
    "🚨 <b>SYSTEM HEALTH ALERT</b>",
    "",
    `<b>Area:</b> ${escHtml(sanitizeText(params.area, 100))}`,
    `<b>Issue:</b> ${escHtml(sanitizeText(params.summary, 200))}`,
    `<b>Details:</b> <code>${escHtml(sanitizeText(params.error, 400))}</code>`,
  ];
  if (params.context) lines.push(`<b>Context:</b> ${escHtml(sanitizeText(params.context, 200))}`);
  lines.push(`<b>Time:</b> ${fmtIST()}`);
  return lines.join("\n");
}

export function formatDailySummaryMessage(m: Record<string, unknown>): string {
  const rawDate = String(m.report_date || getISTDateString());
  let prettyDate = rawDate;
  try {
    prettyDate = new Date(`${rawDate}T00:00:00+05:30`).toLocaleDateString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch { /* fallback rawDate */ }

  const topViewed = Array.isArray(m.most_viewed_products)
    ? (m.most_viewed_products as Array<{ name: string; views: number }>)
    : [];
  const topOrdered = Array.isArray(m.most_ordered_products)
    ? (m.most_ordered_products as Array<{ name: string; units: number; revenue: number }>)
    : [];

  const lines = [
    "📊 <b>HONEYBEE LEARNING – DAILY REPORT</b>",
    `<b>Date:</b> ${escHtml(prettyDate)} (IST)`,
    "",
    "<b>BUSINESS</b>",
    `• Orders: <b>${Number(m.valid_orders || 0)}</b>` + (Number(m.cancelled_orders || 0) > 0 ? ` (${Number(m.cancelled_orders)} cancelled)` : ""),
    `• Revenue: <b>${fmtINR(m.total_revenue)}</b>` + (Number(m.paid_revenue || 0) > 0 ? ` (Paid: ${fmtINR(m.paid_revenue)})` : ""),
    `• New Customers: <b>${Number(m.new_customers || 0)}</b>`,
    `• Returning Customers: <b>${Number(m.returning_customers || 0)}</b>`,
    "",
    "<b>WEBSITE ACTIVITY</b>",
    `• Unique Visitors: <b>${Number(m.unique_visitors || 0)}</b>`,
    `• Sessions: <b>${Number(m.total_sessions || 0)}</b>`,
    `• Logged-in Customers: <b>${Number(m.logged_in_users || 0)}</b> (${Number(m.logins || 0)} logins · ${Number(m.registrations || 0)} sign-ups)`,
    `• Product Views: <b>${Number(m.product_views || 0)}</b>`,
    `• Add to Cart: <b>${Number(m.add_to_cart || 0)}</b>`,
    `• Checkout Initiated: <b>${Number(m.checkout_started || 0)}</b>`,
    `• Abandoned Carts: <b>${Number(m.abandoned_carts || 0)}</b>`,
  ];

  if (topViewed.length) {
    lines.push("", "<b>TOP VIEWED PRODUCTS</b>");
    topViewed.forEach((p, i) => lines.push(`${i + 1}. ${escHtml(p.name)} – ${p.views} views`));
  }

  if (topOrdered.length) {
    lines.push("", "<b>TOP ORDERED PRODUCTS</b>");
    topOrdered.forEach((p, i) => lines.push(`${i + 1}. ${escHtml(p.name)} – ${p.units} units (${fmtINR(p.revenue)})`));
  }

  lines.push(
    "",
    "<b>CONVERSION</b>",
    `• Visitors → Cart: <b>${Number(m.visitor_to_cart_pct || 0)}%</b>`,
    `• Cart → Order: <b>${Number(m.cart_to_order_pct || 0)}%</b>`,
    `• Checkout → Order: <b>${Number(m.checkout_conversion_pct || 0)}%</b>`,
    "",
    `<i>Generated ${fmtIST()}</i>`
  );

  return lines.join("\n");
}
