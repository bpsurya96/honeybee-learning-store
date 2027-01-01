// ═══════════════════════════════════════════════════════════════════════════
// HoneyBee Learning — Automated Daily Business Summary (Asia/Kolkata)
//
// Deploy:
//   supabase functions deploy daily-summary --no-verify-jwt
//
// Invoke via pg_cron + pg_net (or external scheduler) with header:
//   x-cron-secret: <CRON_SECRET>
// Or manually from Admin Dashboard Settings with an Admin JWT:
//   { "report_date": "2026-12-23", "preview": false, "force": true }
//
// Idempotent: public.daily_summary_runs enforces one automatic send per date.
// ═══════════════════════════════════════════════════════════════════════════

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  getCorsHeaders,
  formatDailySummaryMessage,
  formatSystemErrorMessage,
  getISTDateString,
  loadTelegramConfig,
  resolveChannelForEvent,
  sendAndLogTelegram,
} from "../_shared/telegram.ts";

function json(data: unknown, status = 200, req?: Request) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(req), "Content-Type": "application/json" },
  });
}

async function isAdminRequest(req: Request, admin: ReturnType<typeof createClient>): Promise<boolean> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const anonKey = (Deno.env.get("SUPABASE_ANON_KEY") ?? "").trim();
  if (!token || token === anonKey) return false;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user?.email || !data.user.email_confirmed_at) return false;
  const { data: allowRow } = await admin
    .from("admin_allowlist")
    .select("email, is_active")
    .eq("email", data.user.email.toLowerCase())
    .maybeSingle();
  return Boolean(allowRow && allowRow.is_active !== false);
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

function isCronRequest(req: Request): boolean {
  const secret = (Deno.env.get("CRON_SECRET") ?? "").trim();
  const provided = (req.headers.get("x-cron-secret") ?? "").trim();
  return Boolean(secret && provided && safeEqual(secret, provided));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: getCorsHeaders(req) });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

  try {
    const isCron = isCronRequest(req);
    const isAdmin = isCron ? false : await isAdminRequest(req, admin);
    if (!isCron && !isAdmin) {
      return json({ error: "Unauthorized (Admin JWT or CRON_SECRET required)" }, 403);
    }

    const body = await req.json().catch(() => ({}));
    const preview = Boolean(body.preview);
    const force = Boolean(body.force && isAdmin);
    const rawDate = String(body.report_date || "").trim();
    const reportDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getISTDateString(0);

    const config = await loadTelegramConfig(admin);
    const channel = resolveChannelForEvent("daily_summary", config);

    // Optional time-gate for hourly/15-min cron triggers
    if (isCron && body.check_schedule) {
      const nowIst = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
      const currentHHMM = `${String(nowIst.getUTCHours()).padStart(2, "0")}:${String(nowIst.getUTCMinutes()).padStart(2, "0")}`;
      const [sh = "21", sm = "00"] = String(config.dailySummaryTime || "21:00").trim().split(":");
      const normScheduled = `${sh.padStart(2, "0")}:${sm.padStart(2, "0")}`;
      if (currentHHMM < normScheduled) {
        return json({ ok: true, status: "waiting", current_ist_time: currentHHMM, scheduled_time: normScheduled }, 200, req);
      }
    }

    const { data: metrics, error: mErr } = await admin.rpc("get_daily_business_metrics", { p_date: reportDate });
    if (mErr || !metrics) {
      throw new Error(mErr?.message || "Failed to compute daily business metrics");
    }

    const messageText = formatDailySummaryMessage(metrics as Record<string, unknown>);
    if (preview) {
      return json({ ok: true, preview: true, report_date: reportDate, metrics, message_text: messageText });
    }

    if (!channel && !force) {
      await admin.from("daily_summary_runs").upsert({
        report_date: reportDate,
        status: "skipped",
        metrics_json: metrics,
        error_message: "Daily summary disabled in notification settings.",
        executed_at: new Date().toISOString(),
      });
      return json({ ok: true, status: "skipped", report_date: reportDate, reason: "Daily summary disabled." });
    }

    // Idempotency check (prevents duplicate daily reports on cron retries)
    if (!force) {
      const { data: existingRun } = await admin
        .from("daily_summary_runs")
        .select("status, telegram_message_id")
        .eq("report_date", reportDate)
        .maybeSingle();
      if (existingRun && existingRun.status === "sent") {
        return json({
          ok: true,
          status: "already_sent",
          report_date: reportDate,
          message_id: existingRun.telegram_message_id,
        });
      }
    }

    await admin.from("daily_summary_runs").upsert({
      report_date: reportDate,
      status: "running",
      metrics_json: metrics,
      error_message: null,
      executed_at: new Date().toISOString(),
    });

    const tgRes = await sendAndLogTelegram({
      admin,
      channel: channel || "daily_summary",
      eventType: "daily_summary",
      dedupeKey: force ? `daily-summary:${reportDate}:manual:${Date.now()}` : `daily-summary:${reportDate}`,
      bypassToggle: force,
      text: messageText,
      metadata: { report_date: reportDate, total_orders: metrics.valid_orders, total_revenue: metrics.total_revenue },
    });

    await admin.from("daily_summary_runs").upsert({
      report_date: reportDate,
      status: tgRes.ok || tgRes.status === "duplicate" ? "sent" : "failed",
      metrics_json: metrics,
      telegram_message_id: tgRes.messageId ?? null,
      error_message: tgRes.ok ? null : (tgRes.error ?? "Delivery failed"),
      executed_at: new Date().toISOString(),
    });

    return json({
      ok: tgRes.ok || tgRes.status === "duplicate",
      status: tgRes.status,
      report_date: reportDate,
      message_id: tgRes.messageId,
      error: tgRes.error,
      metrics,
    }, tgRes.ok || tgRes.status === "duplicate" ? 200 : 500);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Internal error";
    await sendAndLogTelegram({
      admin,
      channel: "system",
      eventType: "edge_function_error",
      dedupeKey: `daily-summary-err:${getISTDateString()}:${new Date().toISOString().slice(0, 13)}`,
      allowSystemFallback: false,
      text: formatSystemErrorMessage({
        area: "Edge Function: daily-summary",
        summary: "Automated daily business summary failed",
        error: msg,
      }),
    }).catch(() => {});
    return json({ ok: false, error: msg }, 500);
  }
});
