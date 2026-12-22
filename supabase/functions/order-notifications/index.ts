// ═══════════════════════════════════════════════════════════════════════════
// HoneyBee Learning — Order Notifications Edge Function (Resend + Slack)
//
// Deploy:
//   supabase functions deploy order-notifications --no-verify-jwt
//
// Required Secrets (supabase secrets set ...):
//   RESEND_API_KEY=...
//   RESEND_FROM_EMAIL="HoneyBee Learning <orders@honeybeelearning.co.in>"
//   ADMIN_ORDER_EMAIL="honeybeelearning.co@gmail.com"
//   SLACK_WEBHOOK_URL="https://hooks.slack.com/services/..."
//   ADMIN_DASHBOARD_URL="https://honeybeelearning.co.in/admin/orders"
//
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.)
// ═══════════════════════════════════════════════════════════════════════════

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface OrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  total_amount: number;
  order_status: string;
  payment_status: string;
  customer_notes: string | null;
  created_at: string;
}

interface OrderItemRow {
  product_name_snapshot: string;
  product_type: string;
  age_band: string | null;
  child_age: number | null;
  child_name: string | null;
  quantity: number;
  unit_price: number;
  total_price: number;
  customization_details: Record<string, unknown> | null;
}

function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtINR(val: number): string {
  return "₹" + Number(val || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
}

function renderCustomDetailsHtml(details: Record<string, unknown> | null): string {
  if (!details || typeof details !== "object") return "";
  const entries = Object.entries(details).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "");
  if (!entries.length) return "";
  return entries
    .map(([k, v]) => `<div><strong>${esc(k.replace(/_/g, " "))}:</strong> ${esc(v)}</div>`)
    .join("");
}

function buildAdminEmailHtml(order: OrderRow, items: OrderItemRow[], adminUrl: string): string {
  const rows = items
    .map(
      (it) => `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;">
          <strong>${esc(it.product_name_snapshot)}</strong><br/>
          <span style="color:#666;font-size:12px;">Type: ${esc(it.product_type)} · Age: ${esc(it.child_age ? `${it.child_age} yrs` : (it.age_band ? `${it.age_band} yrs` : "—"))}</span>
          ${it.child_name ? `<br/><span style="color:#9a3412;font-size:12px;"><strong>Child Name:</strong> ${esc(it.child_name)}</span>` : ""}
          ${renderCustomDetailsHtml(it.customization_details)}
        </td>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;text-align:center;">${it.quantity}</td>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;text-align:right;font-weight:700;">${fmtINR(it.total_price)}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#f8f6f0;font-family:Inter,Arial,sans-serif;color:#1f2421;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #e7e1d4;border-radius:16px;overflow:hidden;">
    <div style="background:#1f2421;color:#fff;padding:22px 24px;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#f4a227;font-weight:700;">New Order Alert</div>
      <h1 style="margin:4px 0 0;font-size:22px;">🐝 ${esc(order.order_number)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:14px;color:#444;">A new order has been submitted via the HoneyBee Learning website form and is awaiting your review.</p>
      <table style="width:100%;background:#fcfaf5;border:1px solid #e7e1d4;border-radius:10px;padding:12px;margin-bottom:18px;font-size:13px;">
        <tr><td style="padding:4px 8px;color:#666;">Customer</td><td style="padding:4px 8px;font-weight:700;">${esc(order.customer_name)}</td></tr>
        <tr><td style="padding:4px 8px;color:#666;">Phone</td><td style="padding:4px 8px;font-weight:700;">${esc(order.customer_phone)}</td></tr>
        <tr><td style="padding:4px 8px;color:#666;">Email</td><td style="padding:4px 8px;">${esc(order.customer_email)}</td></tr>
        <tr><td style="padding:4px 8px;color:#666;">Status</td><td style="padding:4px 8px;"><span style="background:#fff6e0;color:#b45309;padding:2px 8px;border-radius:99px;font-weight:700;font-size:12px;">Pending</span></td></tr>
        ${order.customer_notes ? `<tr><td style="padding:4px 8px;color:#666;">Notes</td><td style="padding:4px 8px;">${esc(order.customer_notes)}</td></tr>` : ""}
      </table>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
        <thead>
          <tr style="background:#f3efe6;text-align:left;font-size:11px;text-transform:uppercase;color:#666;">
            <th style="padding:10px 12px;">Product</th>
            <th style="padding:10px 12px;text-align:center;">Qty</th>
            <th style="padding:10px 12px;text-align:right;">Total</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div style="text-align:right;font-size:18px;font-weight:800;margin-bottom:22px;">Total Amount: ${fmtINR(order.total_amount)}</div>
      <div style="text-align:center;">
        <a href="${esc(adminUrl)}" style="display:inline-block;background:#f4a227;color:#1f1a10;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:10px;">View Order in Admin Dashboard →</a>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildCustomerEmailHtml(order: OrderRow, items: OrderItemRow[], supportEmail: string, supportPhone: string): string {
  const rows = items
    .map(
      (it) => `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;">
          <strong>${esc(it.product_name_snapshot)}</strong><br/>
          <span style="color:#666;font-size:12px;">${esc(it.product_type === "customized" ? "Customized Edition" : "Standard Edition")} · Age: ${esc(it.child_age ? `${it.child_age} yrs` : (it.age_band ? `${it.age_band} yrs` : "—"))}</span>
          ${it.child_name ? `<br/><span style="color:#1f6e43;font-size:12px;"><strong>Personalised for:</strong> ${esc(it.child_name)}</span>` : ""}
        </td>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;text-align:center;">${it.quantity}</td>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;text-align:right;font-weight:700;">${fmtINR(it.total_price)}</td>
      </tr>`
    )
    .join("");

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#fffaf0;font-family:Inter,Arial,sans-serif;color:#1f2421;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #f0e4c8;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#fff6d6,#fde4a1);padding:26px 24px;text-align:center;">
      <div style="font-size:34px;">🐝</div>
      <h1 style="margin:6px 0 4px;font-size:22px;color:#3d2410;">Thank You for Your Order!</h1>
      <p style="margin:0;font-size:14px;color:#6b4423;">We've received your request and will review &amp; confirm it shortly.</p>
    </div>
    <div style="padding:24px;">
      <div style="background:#fcfaf5;border:1px solid #e7e1d4;border-radius:10px;padding:14px 16px;margin-bottom:18px;font-size:13px;">
        <strong>Order Reference:</strong> ${esc(order.order_number)}<br/>
        <strong>Status:</strong> <span style="color:#b45309;font-weight:700;">Pending Confirmation</span><br/>
        <strong>Payment:</strong> No online payment taken yet — our team will confirm next steps shortly.
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:16px;">
        <thead>
          <tr style="background:#f3efe6;text-align:left;font-size:11px;text-transform:uppercase;color:#666;">
            <th style="padding:10px 12px;">Item</th>
            <th style="padding:10px 12px;text-align:center;">Qty</th>
            <th style="padding:10px 12px;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      <div style="text-align:right;font-size:18px;font-weight:800;color:#1f6e43;margin-bottom:18px;">Estimated Total: ${fmtINR(order.total_amount)}</div>
      ${order.customer_notes ? `<p style="font-size:13px;color:#555;background:#f8f6f0;padding:10px 12px;border-radius:8px;"><strong>Your notes:</strong> ${esc(order.customer_notes)}</p>` : ""}
      <p style="font-size:13px;color:#666;line-height:1.6;margin:18px 0 0;border-top:1px solid #eee4d0;padding-top:14px;">
        Questions? Reply to <a href="mailto:${esc(supportEmail)}" style="color:#1f6e43;font-weight:600;">${esc(supportEmail)}</a> or call us at <strong>${esc(supportPhone)}</strong>.<br/>
        Warmly,<br/><strong>Team HoneyBee Learning</strong> · Medavakkam, Chennai
      </p>
    </div>
  </div>
</body>
</html>`;
}

function buildSlackPayload(order: OrderRow, items: OrderItemRow[], adminUrl: string) {
  const first = items[0];
  const productLines = items
    .map((it) => {
      const age = it.child_age ? `${it.child_age} years` : (it.age_band ? `${it.age_band} years` : "—");
      const child = it.child_name ? `\nChild Name: ${it.child_name}` : "";
      return `Product: ${it.product_name_snapshot}\nAge: ${age}\nType: ${it.product_type === "customized" ? "Customized" : "Standard"}${child}\nQuantity: ${it.quantity}`;
    })
    .join("\n\n");

  const text = [
    "🐝 NEW HONEYBEE ORDER",
    `Order: ${order.order_number}`,
    `Customer: ${order.customer_name}`,
    `Phone: ${order.customer_phone}`,
    `Email: ${order.customer_email}`,
    productLines,
    `Amount: ${fmtINR(order.total_amount)}`,
    `Status: Pending`,
    `View Order: ${adminUrl}`,
  ].join("\n");

  return {
    text,
    blocks: [
      {
        type: "header",
        text: { type: "plain_text", text: `🐝 NEW HONEYBEE ORDER — ${order.order_number}` },
      },
      {
        type: "section",
        fields: [
          { type: "mrkdwn", text: `*Customer:*\n${order.customer_name}` },
          { type: "mrkdwn", text: `*Phone:*\n${order.customer_phone}` },
          { type: "mrkdwn", text: `*Email:*\n${order.customer_email}` },
          { type: "mrkdwn", text: `*Amount:*\n${fmtINR(order.total_amount)}` },
          { type: "mrkdwn", text: `*Status:*\nPending` },
          { type: "mrkdwn", text: `*Items:*\n${items.length} line item(s) · ${first?.product_type || ""}` },
        ],
      },
      {
        type: "section",
        text: { type: "mrkdwn", text: productLines + (order.customer_notes ? `\n*Notes:* ${order.customer_notes}` : "") },
      },
      {
        type: "actions",
        elements: [
          {
            type: "button",
            text: { type: "plain_text", text: "View Order in Admin" },
            url: adminUrl,
            style: "primary",
          },
        ],
      },
    ],
  };
}

async function sendResendEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: params.from,
      to: [params.to],
      subject: params.subject,
      html: params.html,
      reply_to: params.replyTo,
    }),
  });
  const text = await res.text();
  if (!res.ok) {
    return { ok: false, error: `Resend HTTP ${res.status}: ${text.slice(0, 300)}` };
  }
  try {
    const parsed = JSON.parse(text);
    return { ok: true, id: parsed.id || undefined };
  } catch {
    return { ok: true };
  }
}

async function sendSlackWebhook(webhookUrl: string, payload: unknown): Promise<{ ok: boolean; error?: string }> {
  const res = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  if (!res.ok) {
    return { ok: false, error: `Slack HTTP ${res.status}: ${text.slice(0, 200)}` };
  }
  return { ok: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
    const resendFrom = Deno.env.get("RESEND_FROM_EMAIL") ?? "HoneyBee Learning <orders@honeybeelearning.co.in>";
    const slackWebhook = Deno.env.get("SLACK_WEBHOOK_URL") ?? "";
    const adminDashboardBase = Deno.env.get("ADMIN_DASHBOARD_URL") ?? "https://honeybeelearning.co.in/admin/orders";
    const envAdminEmail = Deno.env.get("ADMIN_ORDER_EMAIL") ?? "";

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const body = await req.json().catch(() => ({}));
    const isRetry = Boolean(body.retry);
    const requestedTypes: string[] | null = Array.isArray(body.notification_types) ? body.notification_types : null;

    // Admin JWT verification required when triggering retries by order_id
    if (isRetry) {
      const authHeader = req.headers.get("Authorization") ?? "";
      const token = authHeader.replace(/^Bearer\s+/i, "");
      const { data: userData, error: userErr } = await admin.auth.getUser(token);
      if (userErr || !userData?.user?.email) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
      }
      const { data: allowRow } = await admin
        .from("admin_allowlist")
        .select("email, is_active")
        .eq("email", userData.user.email.toLowerCase())
        .maybeSingle();
      if (!allowRow || allowRow.is_active === false) {
        return new Response(JSON.stringify({ error: "Admin access required" }), { status: 403, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
      }
    }

    // Lookup order
    let orderQuery = admin.from("orders").select("*");
    if (body.order_id && isRetry) {
      orderQuery = orderQuery.eq("id", String(body.order_id));
    } else if (body.order_number) {
      orderQuery = orderQuery.eq("order_number", String(body.order_number));
    } else {
      return new Response(JSON.stringify({ error: "Provide order_number (or order_id with retry=true)." }), { status: 400, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
    }

    const { data: order, error: ordErr } = await orderQuery.maybeSingle();
    if (ordErr || !order) {
      return new Response(JSON.stringify({ error: "Order not found" }), { status: 404, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
    }

    const { data: items } = await admin
      .from("order_items")
      .select("*")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true });

    const { data: notifSetting } = await admin
      .from("store_settings")
      .select("value_json")
      .eq("key", "notification_config")
      .maybeSingle();
    const { data: storeSetting } = await admin
      .from("store_settings")
      .select("value_json")
      .eq("key", "store_profile")
      .maybeSingle();

    const adminEmail = envAdminEmail || notifSetting?.value_json?.admin_order_email || "honeybeelearning.co@gmail.com";
    const supportEmail = storeSetting?.value_json?.support_email || adminEmail;
    const supportPhone = storeSetting?.value_json?.support_phone || "+91 88836 24873";
    const orderUrl = `${adminDashboardBase.replace(/\/$/, "")}?order=${encodeURIComponent(order.order_number)}`;

    const allowedStatuses = isRetry ? ["pending", "failed"] : ["pending"];
    let logsQuery = admin
      .from("notification_logs")
      .select("*")
      .eq("order_id", order.id)
      .in("delivery_status", allowedStatuses);

    if (requestedTypes && requestedTypes.length) {
      logsQuery = logsQuery.in("notification_type", requestedTypes);
    }

    const { data: logs } = await logsQuery;
    const results: Record<string, { status: string; error?: string }> = {};

    for (const log of logs ?? []) {
      // Optimistic atomic claim — prevents duplicate sends on concurrent retries
      const { data: claimed } = await admin
        .from("notification_logs")
        .update({ delivery_status: "sending", attempts: Number(log.attempts || 0) + 1 })
        .eq("id", log.id)
        .in("delivery_status", allowedStatuses)
        .select("*")
        .maybeSingle();

      if (!claimed) continue;

      let outcome: { ok: boolean; id?: string; error?: string } = { ok: false, error: "Unsupported type" };

      if (log.notification_type === "email_admin") {
        if (!resendKey) {
          outcome = { ok: false, error: "RESEND_API_KEY not configured in Supabase Edge Function secrets." };
        } else {
          outcome = await sendResendEmail({
            apiKey: resendKey,
            from: resendFrom,
            to: adminEmail,
            subject: `New HoneyBee Order – ${order.order_number}`,
            html: buildAdminEmailHtml(order as OrderRow, (items ?? []) as OrderItemRow[], orderUrl),
            replyTo: order.customer_email,
          });
        }
      } else if (log.notification_type === "email_customer") {
        if (!resendKey) {
          outcome = { ok: false, error: "RESEND_API_KEY not configured in Supabase Edge Function secrets." };
        } else {
          outcome = await sendResendEmail({
            apiKey: resendKey,
            from: resendFrom,
            to: order.customer_email,
            subject: `Order Received – ${order.order_number} | HoneyBee Learning`,
            html: buildCustomerEmailHtml(order as OrderRow, (items ?? []) as OrderItemRow[], supportEmail, supportPhone),
            replyTo: supportEmail,
          });
        }
      } else if (log.notification_type === "slack") {
        if (!slackWebhook) {
          outcome = { ok: false, error: "SLACK_WEBHOOK_URL not configured in Supabase Edge Function secrets." };
        } else {
          outcome = await sendSlackWebhook(slackWebhook, buildSlackPayload(order as OrderRow, (items ?? []) as OrderItemRow[], orderUrl));
        }
      }

      await admin
        .from("notification_logs")
        .update({
          delivery_status: outcome.ok ? "sent" : "failed",
          provider_message_id: outcome.id ?? null,
          error_message: outcome.ok ? null : (outcome.error ?? "Delivery failed"),
          sent_at: outcome.ok ? new Date().toISOString() : null,
        })
        .eq("id", log.id);

      results[log.notification_type] = {
        status: outcome.ok ? "sent" : "failed",
        ...(outcome.error ? { error: outcome.error } : {}),
      };
    }

    return new Response(
      JSON.stringify({ ok: true, order_number: order.order_number, results }),
      { status: 200, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: err instanceof Error ? err.message : "Internal error" }),
      { status: 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
    );
  }
});
