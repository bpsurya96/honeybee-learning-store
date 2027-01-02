// ═══════════════════════════════════════════════════════════════════════════
// HoneyBee Learning — Order Notifications Edge Function (Resend + Telegram)
//
// Deploy:
//   supabase functions deploy order-notifications --no-verify-jwt
//
// Required Secrets (supabase secrets set ...):
//   RESEND_API_KEY=...
//   RESEND_FROM_EMAIL="HoneyBee Learning <support@honeybeelearning.co.in>"
//   ADMIN_ORDER_EMAIL="support@honeybeelearning.co.in"
//   TELEGRAM_BOT_TOKEN="123456789:ABCDEF..."
//   TELEGRAM_ORDERS_CHAT_ID="-100..."
//   TELEGRAM_CRM_CHAT_ID="-100..."
//   TELEGRAM_SYSTEM_CHAT_ID="-100..."
//   ADMIN_DASHBOARD_URL="https://honeybeelearning.co.in/admin/orders"
//
// (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically.)
// ═══════════════════════════════════════════════════════════════════════════

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import {
  CORS_HEADERS,
  getCorsHeaders,
  escHtml,
  fmtINR,
  formatActivityEventMessage,
  formatNewOrderMessage,
  formatSystemErrorMessage,
  loadTelegramConfig,
  resolveChannelForEvent,
  sendAndLogTelegram,
} from "../_shared/telegram.ts";

interface OrderRow {
  id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  subtotal_amount?: number | null;
  combo_discount?: number | null;
  coupon_code?: string | null;
  coupon_discount?: number | null;
  manual_discount?: number | null;
  packing_amount?: number | null;
  shipping_amount?: number | null;
  points_redeemed?: number | null;
  points_discount?: number | null;
  payment_method?: string | null;
  order_source?: string | null;
  billing_address?: string | null;
  total_amount: number;
  order_status: string;
  payment_status: string;
  customer_notes: string | null;
  courier_name?: string | null;
  tracking_number?: string | null;
  tracking_url?: string | null;
  bee_points_awarded?: number | null;
  created_at: string;
}

const STATUS_META: Record<string, { label: string; color: string; bg: string; headline: string }> = {
  pending:            { label: "Pending Confirmation", color: "#b45309", bg: "#fef3c7", headline: "Your Order Is Under Review" },
  order_received:     { label: "Order Received",       color: "#b45309", bg: "#fef3c7", headline: "We've Received Your Order! 🐝" },
  confirmed:          { label: "Confirmed",            color: "#15803d", bg: "#dcfce7", headline: "Your Order Is Confirmed! 🎉" },
  payment_confirmed:  { label: "Payment Confirmed",    color: "#15803d", bg: "#dcfce7", headline: "Payment Confirmed! 🎉" },
  processing:         { label: "In Production",        color: "#1d4ed8", bg: "#dbeafe", headline: "We're Crafting Your Books ✨" },
  production_started: { label: "Production Started",   color: "#1d4ed8", bg: "#dbeafe", headline: "We've Started Crafting Your Books ✨" },
  quality_check:      { label: "Quality Check",        color: "#6d28d9", bg: "#ede9fe", headline: "Quality Check in Progress 🔍" },
  packed:             { label: "Packed",               color: "#6d28d9", bg: "#ede9fe", headline: "Your Order Is Packed & Ready 📦" },
  ready:              { label: "Ready / Shipped",      color: "#6d28d9", bg: "#ede9fe", headline: "Your Order Is Ready / On the Way 🚚" },
  shipped:            { label: "Shipped",              color: "#1d4ed8", bg: "#dbeafe", headline: "Your Order Has Been Dispatched! 🚚" },
  delivered:          { label: "Delivered",            color: "#15803d", bg: "#dcfce7", headline: "Your Order Has Been Delivered! 💛" },
  completed:          { label: "Delivered / Completed",color: "#15803d", bg: "#dcfce7", headline: "Your Order Has Been Completed! 💛" },
  cancelled:          { label: "Cancelled",            color: "#b91c1c", bg: "#fee2e2", headline: "Order Cancelled" },
  refunded:           { label: "Refunded",             color: "#b91c1c", bg: "#fee2e2", headline: "Order Refunded" },
};

function buildStatusUpdateEmailHtml(
  order: OrderRow,
  items: OrderItemRow[],
  supportEmail: string,
  supportPhone: string,
  customNote: string
): string {
  const st = STATUS_META[order.order_status] || { label: order.order_status, color: "#4a2511", bg: "#fef3c7", headline: "Order Update" };
  const payLabel = String(order.payment_status || "pending").replace(/^\w/, (c) => c.toUpperCase());
  const hasTracking = Boolean(order.tracking_number || order.tracking_url);
  const ptsAwarded = Math.max(0, Number(order.bee_points_awarded || 0));
  const safeTrackUrl = order.tracking_url && /^https?:\/\//i.test(order.tracking_url) ? order.tracking_url : "";

  const rows = items
    .map(
      (it) => `
      <tr>
        <td style="padding:11px 12px;border-bottom:1px solid #eee4d0;">
          <strong>${escHtml(it.product_name_snapshot)}</strong><br/>
          <span style="color:#666;font-size:12px;">${escHtml(it.product_type === "customized" ? "Customized Edition" : "Standard Edition")}${it.age_band ? ` · Age: ${escHtml(it.age_band)} yrs` : ""}</span>
          ${it.child_name ? `<br/><span style="color:#1f6e43;font-size:12px;"><strong>Personalised for:</strong> ${escHtml(it.child_name)}</span>` : ""}
        </td>
        <td style="padding:11px 12px;border-bottom:1px solid #eee4d0;text-align:center;">${it.quantity}</td>
        <td style="padding:11px 12px;border-bottom:1px solid #eee4d0;text-align:right;font-weight:700;">${fmtINR(it.total_price)}</td>
      </tr>`
    )
    .join("");

  const trackingBlock = hasTracking
    ? `<div style="background:#eff6ff;border:1.5px solid #bfdbfe;border-radius:12px;padding:14px 16px;margin-bottom:16px;">
        <div style="font-size:12px;font-weight:800;text-transform:uppercase;color:#1d4ed8;margin-bottom:4px;">🚚 Shipping &amp; Tracking Details</div>
        ${order.courier_name ? `<div style="font-size:13px;color:#1e3a8a;"><strong>Courier:</strong> ${escHtml(order.courier_name)}</div>` : ""}
        ${order.tracking_number ? `<div style="font-size:13px;color:#1e3a8a;"><strong>Tracking #:</strong> <code style="background:#fff;padding:2px 6px;border-radius:4px;font-weight:700;">${escHtml(order.tracking_number)}</code></div>` : ""}
        ${safeTrackUrl ? `<div style="margin-top:10px;"><a href="${escHtml(safeTrackUrl)}" style="display:inline-block;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:700;font-size:13px;padding:8px 16px;border-radius:8px;">Track Shipment →</a></div>` : ""}
      </div>`
    : "";

  const pointsBlock = ptsAwarded > 0
    ? `<div style="background:linear-gradient(135deg,#fff8d6,#ffefc0);border:1.5px solid #f4a227;border-radius:12px;padding:14px 16px;margin-bottom:16px;">
        <div style="font-size:14px;font-weight:800;color:#4a2511;">🐝 ${ptsAwarded.toLocaleString("en-IN")} Bee Points Added!</div>
        <div style="font-size:12px;color:#78350f;margin-top:2px;">Your loyalty points never expire — redeem them on future personalised books &amp; gifts!</div>
      </div>`
    : "";

  const discountLines = [
    Number(order.coupon_discount || 0) > 0 ? `<div>Coupon (${escHtml(order.coupon_code || "Applied")}): <strong>−${fmtINR(order.coupon_discount)}</strong></div>` : "",
    Number(order.points_discount || 0) > 0 ? `<div>Bee Points Redeemed (${Number(order.points_redeemed || 0)} pts): <strong>−${fmtINR(order.points_discount)}</strong></div>` : "",
  ].filter(Boolean).join("");

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#fffaf0;font-family:Inter,Arial,sans-serif;color:#1f2421;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #f0e4c8;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#3b2511,#5c3814);color:#fff;padding:24px;text-align:center;">
      <div style="font-size:12px;letter-spacing:0.08em;text-transform:uppercase;color:#fde68a;font-weight:700;">HoneyBee Learning · Order Update</div>
      <h1 style="margin:6px 0 4px;font-size:21px;">${escHtml(st.headline)}</h1>
      <div style="font-size:13px;color:#f6e1ad;">Order ${escHtml(order.order_number)}</div>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 14px;font-size:14px;">Hi <strong>${escHtml(order.customer_name)}</strong>,</p>
      <div style="background:#fcfaf5;border:1px solid #e7e1d4;border-radius:12px;padding:14px 16px;margin-bottom:16px;font-size:13px;">
        <div style="margin-bottom:6px;"><strong>Order Status:</strong> <span style="background:${st.bg};color:${st.color};padding:3px 10px;border-radius:99px;font-weight:800;font-size:12px;">${escHtml(st.label)}</span></div>
        <div><strong>Payment Status:</strong> <span style="font-weight:700;">${escHtml(payLabel)}</span></div>
      </div>
      ${customNote ? `<div style="background:#f8f6f0;border-left:4px solid #f4a227;padding:12px 14px;border-radius:8px;font-size:13px;color:#3d2410;margin-bottom:16px;"><strong>Note from our team:</strong><br/>${escHtml(customNote)}</div>` : ""}
      ${trackingBlock}
      ${pointsBlock}
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:12px;">
        <thead>
          <tr style="background:#f3efe6;text-align:left;font-size:11px;text-transform:uppercase;color:#666;">
            <th style="padding:9px 12px;">Item</th>
            <th style="padding:9px 12px;text-align:center;">Qty</th>
            <th style="padding:9px 12px;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
      ${discountLines ? `<div style="text-align:right;font-size:12px;color:#15803d;margin-bottom:6px;">${discountLines}</div>` : ""}
      <div style="text-align:right;font-size:18px;font-weight:800;color:#1f6e43;margin-bottom:18px;">Total: ${fmtINR(order.total_amount)}</div>
      <div style="text-align:center;margin-bottom:18px;">
        <a href="https://honeybeelearning.co.in/my-orders.html" style="display:inline-block;background:#f4a227;color:#2b1806;text-decoration:none;font-weight:800;padding:11px 22px;border-radius:99px;font-size:13px;">View Order in My Orders →</a>
      </div>
      <p style="font-size:12px;color:#666;line-height:1.6;margin:0;border-top:1px solid #eee4d0;padding-top:14px;">
        Questions? Reply to <a href="mailto:${escHtml(supportEmail)}" style="color:#1f6e43;font-weight:600;">${escHtml(supportEmail)}</a> or call <strong>${escHtml(supportPhone)}</strong>.<br/>
        Warmly, <strong>Team HoneyBee Learning</strong> · Medavakkam, Chennai
      </p>
    </div>
  </div>
</body>
</html>`;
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

function renderCustomDetailsHtml(details: Record<string, unknown> | null): string {
  if (!details || typeof details !== "object") return "";
  const entries = Object.entries(details).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== "");
  if (!entries.length) return "";
  return entries
    .map(([k, v]) => `<div><strong>${escHtml(k.replace(/_/g, " "))}:</strong> ${escHtml(v)}</div>`)
    .join("");
}

function buildAdminEmailHtml(order: OrderRow, items: OrderItemRow[], adminUrl: string): string {
  const rows = items
    .map(
      (it) => `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;">
          <strong>${escHtml(it.product_name_snapshot)}</strong><br/>
          <span style="color:#666;font-size:12px;">Type: ${escHtml(it.product_type)} · Age: ${escHtml(it.child_age ? `${it.child_age} yrs` : (it.age_band ? `${it.age_band} yrs` : "—"))}</span>
          ${it.child_name ? `<br/><span style="color:#9a3412;font-size:12px;"><strong>Child Name:</strong> ${escHtml(it.child_name)}</span>` : ""}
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
      <h1 style="margin:4px 0 0;font-size:22px;">🐝 ${escHtml(order.order_number)}</h1>
    </div>
    <div style="padding:24px;">
      <p style="margin:0 0 16px;font-size:14px;color:#444;">A new order has been submitted via the HoneyBee Learning website and is awaiting your review.</p>
      <table style="width:100%;background:#fcfaf5;border:1px solid #e7e1d4;border-radius:10px;padding:12px;margin-bottom:18px;font-size:13px;">
        <tr><td style="padding:4px 8px;color:#666;">Customer</td><td style="padding:4px 8px;font-weight:700;">${escHtml(order.customer_name)}</td></tr>
        <tr><td style="padding:4px 8px;color:#666;">Phone</td><td style="padding:4px 8px;font-weight:700;">${escHtml(order.customer_phone)}</td></tr>
        <tr><td style="padding:4px 8px;color:#666;">Email</td><td style="padding:4px 8px;">${escHtml(order.customer_email)}</td></tr>
        <tr><td style="padding:4px 8px;color:#666;">Status</td><td style="padding:4px 8px;"><span style="background:#fff6e0;color:#b45309;padding:2px 8px;border-radius:99px;font-weight:700;font-size:12px;">Pending</span></td></tr>
        ${order.customer_notes ? `<tr><td style="padding:4px 8px;color:#666;">Notes</td><td style="padding:4px 8px;">${escHtml(order.customer_notes)}</td></tr>` : ""}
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
        <a href="${escHtml(adminUrl)}" style="display:inline-block;background:#f4a227;color:#1f1a10;text-decoration:none;font-weight:700;padding:12px 24px;border-radius:10px;">View Order in Admin Dashboard →</a>
      </div>
    </div>
  </div>
</body>
</html>`;
}

function buildCustomerEmailHtml(
  order: OrderRow,
  items: OrderItemRow[],
  supportEmail: string,
  supportPhone: string,
  accountExists = true
): string {
  const rows = items
    .map(
      (it) => `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;">
          <strong>${escHtml(it.product_name_snapshot)}</strong><br/>
          <span style="color:#666;font-size:12px;">${escHtml(it.product_type === "customized" ? "Customized Edition" : "Standard Edition")}${it.child_age || it.age_band ? ` · Age: ${escHtml(it.child_age ? `${it.child_age} yrs` : `${it.age_band} yrs`)}` : ""}</span>
          ${it.child_name ? `<br/><span style="color:#1f6e43;font-size:12px;"><strong>Personalised for:</strong> ${escHtml(it.child_name)}</span>` : ""}
        </td>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;text-align:center;">${it.quantity}</td>
        <td style="padding:12px;border-bottom:1px solid #eee4d0;text-align:right;font-weight:700;">${fmtINR(it.total_price)}</td>
      </tr>`
    )
    .join("");

  const packAmt = Number(order.packing_amount || 0);
  const shipAmt = Number(order.shipping_amount || 0);
  const discAmt = Number(order.combo_discount || 0) + Number(order.coupon_discount || 0) + Number(order.points_discount || 0) + Number(order.manual_discount || 0);
  const extraRows =
    (packAmt > 0 ? `<tr><td colspan="2" style="padding:8px 12px;border-bottom:1px solid #eee4d0;text-align:right;color:#555;">Packing</td><td style="padding:8px 12px;border-bottom:1px solid #eee4d0;text-align:right;font-weight:700;">${fmtINR(packAmt)}</td></tr>` : "") +
    (shipAmt > 0 ? `<tr><td colspan="2" style="padding:8px 12px;border-bottom:1px solid #eee4d0;text-align:right;color:#555;">Shipping</td><td style="padding:8px 12px;border-bottom:1px solid #eee4d0;text-align:right;font-weight:700;">${fmtINR(shipAmt)}</td></tr>` : "") +
    (discAmt > 0 ? `<tr><td colspan="2" style="padding:8px 12px;border-bottom:1px solid #eee4d0;text-align:right;color:#15803d;">Discount / Savings</td><td style="padding:8px 12px;border-bottom:1px solid #eee4d0;text-align:right;font-weight:700;color:#15803d;">−${fmtINR(discAmt)}</td></tr>` : "");

  const isManual = Boolean(order.order_source && order.order_source !== "website");
  const trackBlock = !accountExists
    ? `<div style="background:#e6f6f4;border:1.5px solid #99d6ce;border-radius:12px;padding:16px 18px;margin:16px 0;text-align:center;">
        <div style="font-size:14px;font-weight:800;color:#0f514b;margin-bottom:6px;">📲 Track Your Order Online Anytime!</div>
        <p style="margin:0 0 12px;font-size:13px;color:#264643;line-height:1.55;">
          Sign in with Google using <strong>${escHtml(order.customer_email)}</strong> to view live production progress, dispatch updates, tracking details, and past orders.
        </p>
        <a href="https://honeybeelearning.co.in/login.html?next=my-orders.html" style="display:inline-block;background:#0f766e;color:#fff;text-decoration:none;font-weight:800;padding:11px 22px;border-radius:99px;font-size:13px;">Sign In with Google to Track Order →</a>
      </div>`
    : `<div style="text-align:center;margin:16px 0;">
        <a href="https://honeybeelearning.co.in/my-orders.html" style="display:inline-block;background:#f4a227;color:#2b1806;text-decoration:none;font-weight:800;padding:11px 22px;border-radius:99px;font-size:13px;">View Order in My Orders →</a>
      </div>`;

  return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:24px;background:#fffaf0;font-family:Inter,Arial,sans-serif;color:#1f2421;">
  <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #f0e4c8;border-radius:16px;overflow:hidden;">
    <div style="background:linear-gradient(135deg,#fff6d6,#fde4a1);padding:26px 24px;text-align:center;">
      <div style="font-size:34px;">🐝</div>
      <h1 style="margin:6px 0 4px;font-size:22px;color:#3d2410;">Thank You for Your Order!</h1>
      <p style="margin:0;font-size:14px;color:#6b4423;">${isManual ? "Your order has been logged with HoneyBee Learning." : "We've received your request and will review &amp; confirm it shortly."}</p>
    </div>
    <div style="padding:24px;">
      <div style="background:#fcfaf5;border:1px solid #e7e1d4;border-radius:10px;padding:14px 16px;margin-bottom:18px;font-size:13px;line-height:1.6;">
        <strong>Order Reference:</strong> ${escHtml(order.order_number)}<br/>
        <strong>Status:</strong> <span style="color:#b45309;font-weight:700;">${escHtml((STATUS_META[order.order_status]?.label) || "Pending Confirmation")}</span><br/>
        <strong>Payment:</strong> ${escHtml(order.payment_status === "paid" ? `Paid${order.payment_method ? ` (${order.payment_method})` : ""}` : "No online payment taken yet — our team will confirm next steps shortly.")}
        ${order.billing_address ? `<br/><strong>Billing / Delivery Address:</strong><br/><span style="white-space:pre-line;color:#444;">${escHtml(order.billing_address)}</span>` : ""}
      </div>
      <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:14px;">
        <thead>
          <tr style="background:#f3efe6;text-align:left;font-size:11px;text-transform:uppercase;color:#666;">
            <th style="padding:10px 12px;">Item</th>
            <th style="padding:10px 12px;text-align:center;">Qty</th>
            <th style="padding:10px 12px;text-align:right;">Amount</th>
          </tr>
        </thead>
        <tbody>${rows}${extraRows}</tbody>
      </table>
      <div style="text-align:right;font-size:18px;font-weight:800;color:#1f6e43;margin-bottom:14px;">Total: ${fmtINR(order.total_amount)}</div>
      ${trackBlock}
      ${order.customer_notes ? `<p style="font-size:13px;color:#555;background:#f8f6f0;padding:10px 12px;border-radius:8px;white-space:pre-line;"><strong>Order notes:</strong> ${escHtml(order.customer_notes)}</p>` : ""}
      <p style="font-size:12px;color:#666;line-height:1.6;margin:18px 0 0;border-top:1px solid #eee4d0;padding-top:14px;">
        Questions? Reply to <a href="mailto:${escHtml(supportEmail)}" style="color:#1f6e43;font-weight:600;">${escHtml(supportEmail)}</a> or call us at <strong>${escHtml(supportPhone)}</strong>.<br/>
        Warmly,<br/><strong>Team HoneyBee Learning</strong> · Medavakkam, Chennai
      </p>
    </div>
  </div>
</body>
</html>`;
}

async function sendResendEmail(params: {
  apiKey: string;
  from: string;
  to: string;
  subject: string;
  html: string;
  replyTo?: string;
}): Promise<{ ok: boolean; id?: string; error?: string }> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 10000);
  let res: Response;
  try {
    res = await fetch("https://api.resend.com/emails", {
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
      signal: ac.signal,
    });
  } catch (err) {
    return { ok: false, error: `Resend request failed: ${err instanceof Error ? err.message : "timeout/network"}` };
  } finally {
    clearTimeout(timer);
  }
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

Deno.serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...cors, "Content-Type": "application/json" },
    });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
    const resendFrom = Deno.env.get("RESEND_FROM_EMAIL") ?? "HoneyBee Learning <support@honeybeelearning.co.in>";
    const adminDashboardBase = Deno.env.get("ADMIN_DASHBOARD_URL") ?? "https://honeybeelearning.co.in/admin/orders";
    const envAdminEmail = Deno.env.get("ADMIN_ORDER_EMAIL") ?? "";

    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const contentType = (req.headers.get("content-type") || "").toLowerCase();
    const safeEqual = (a: string, b: string): boolean => {
      const enc = new TextEncoder();
      const ab = enc.encode(a);
      const bb = enc.encode(b);
      let diff = ab.length ^ bb.length;
      const len = Math.max(ab.length, bb.length);
      for (let i = 0; i < len; i++) {
        diff |= (ab[i] ?? 0) ^ (bb[i] ?? 0);
      }
      return diff === 0;
    };
    const clientIp = (
      req.headers.get("cf-connecting-ip") ||
      (req.headers.get("x-forwarded-for") || "").split(",")[0] ||
      req.headers.get("x-real-ip") ||
      "unknown"
    ).trim().slice(0, 80);

    // ── BUG-049: Guest Child Photo Email Delivery via Resend (replaces formsubmit.co) ──
    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      const action = String(fd.get("action") || "").trim();
      if (action !== "send_order_photos") {
        return new Response(JSON.stringify({ ok: false, error: "Unsupported multipart action" }), {
          status: 400,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      const orderNum = String(fd.get("order_number") || "").trim().slice(0, 40);
      const idemKey = String(fd.get("idempotency_key") || "").trim().slice(0, 120);
      if (!orderNum || idemKey.length < 8) {
        return new Response(JSON.stringify({ ok: false, error: "Unauthorized: valid order_number and idempotency_key required." }), {
          status: 401,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      const { data: rlAllowed, error: rlErr } = await admin.rpc("check_rate_limit", {
        p_bucket: "order_photos_ip",
        p_key: `${clientIp}:${orderNum}`,
        p_max_hits: 5,
        p_window_seconds: 600,
      });
      if (!rlErr && rlAllowed === false) {
        return new Response(JSON.stringify({ ok: false, error: "Too many photo upload attempts. Please wait a few minutes." }), {
          status: 429,
          headers: { ...cors, "Content-Type": "application/json", "Retry-After": "600" },
        });
      }

      const { data: ordRow } = await admin
        .from("orders")
        .select("id, order_number, idempotency_key, customer_name, customer_email, customer_phone, billing_address, total_amount, customer_notes")
        .eq("order_number", orderNum)
        .maybeSingle();
      const storedKey = String(ordRow?.idempotency_key ?? "").trim();
      if (!ordRow || !storedKey || !safeEqual(storedKey, idemKey)) {
        return new Response(JSON.stringify({ ok: false, error: "Order verification failed" }), {
          status: 403,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      if (!resendKey) {
        return new Response(JSON.stringify({ ok: false, error: "RESEND_API_KEY not configured" }), {
          status: 500,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }

      const allowedMime = new Set(["image/jpeg", "image/png", "image/webp"]);
      const attachments: Array<{ filename: string; content: string }> = [];
      let fileCount = 0;
      for (const [, val] of fd.entries()) {
        if (val instanceof File) {
          fileCount += 1;
          if (fileCount > 10) {
            return new Response(JSON.stringify({ ok: false, error: "Maximum 10 photos allowed per request." }), {
              status: 400,
              headers: { ...cors, "Content-Type": "application/json" },
            });
          }
          if (!allowedMime.has(val.type) || val.size <= 0 || val.size > 5 * 1024 * 1024) {
            return new Response(JSON.stringify({ ok: false, error: "Photos must be JPEG, PNG, or WebP and <= 5 MB each." }), {
              status: 400,
              headers: { ...cors, "Content-Type": "application/json" },
            });
          }
          const bytes = new Uint8Array(await val.arrayBuffer());
          let bin = "";
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          const safeName = String(val.name || `photo-${fileCount}.jpg`).replace(/[^a-z0-9._-]/gi, "_").slice(0, 100);
          attachments.push({ filename: safeName, content: btoa(bin) });
        }
      }
      if (!attachments.length) {
        return new Response(JSON.stringify({ ok: false, error: "No valid photo attachments provided." }), {
          status: 400,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }

      let toEmail = envAdminEmail || "support@honeybeelearning.co.in";
      try {
        const { data: cfgRow } = await admin.from("store_settings").select("value_json").eq("key", "notification_config").maybeSingle();
        const cfgEmail = String((cfgRow?.value_json as Record<string, unknown> | null)?.admin_order_email || "").trim();
        if (cfgEmail && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cfgEmail)) toEmail = cfgEmail;
      } catch { /* fallback */ }

      const isRetryPhoto = String(fd.get("is_retry") || "") === "1";
      const html = `
        <div style="font-family:Arial,sans-serif;color:#1f2937;max-width:600px;">
          <h2 style="color:#0f766e;margin:0 0 12px;">${isRetryPhoto ? "Child Photo Retry" : "Child Photo Attachment"} — ${escHtml(ordRow.order_number)}</h2>
          <p style="font-size:14px;margin:0 0 12px;">Attached are <strong>${attachments.length}</strong> customization photo(s) submitted for order <strong>${escHtml(ordRow.order_number)}</strong>.</p>
          <table style="width:100%;border-collapse:collapse;font-size:14px;">
            <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Customer</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(ordRow.customer_name)}</td></tr>
            <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Email</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(ordRow.customer_email)}</td></tr>
            <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Mobile</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(ordRow.customer_phone)}</td></tr>
            ${ordRow.billing_address ? `<tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Address</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${escHtml(ordRow.billing_address)}</td></tr>` : ""}
            <tr><td style="padding:6px 8px;border:1px solid #e5e7eb;font-weight:700;">Order Total</td><td style="padding:6px 8px;border:1px solid #e5e7eb;">${fmtINR(ordRow.total_amount)}</td></tr>
          </table>
        </div>`;

      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 15000);
      let resp: Response;
      try {
        resp = await fetch("https://api.resend.com/emails", {
          method: "POST",
          signal: ac.signal,
          headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: resendFrom,
            to: [toEmail],
            reply_to: ordRow.customer_email || undefined,
            subject: `${isRetryPhoto ? "Child Photo Retry" : "Child Photo(s)"} – ${ordRow.order_number} | HoneyBee Learning`,
            html,
            attachments,
          }),
        });
      } finally {
        clearTimeout(timer);
      }
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => "");
        console.error("Resend order photos failed:", resp.status, errTxt);
        return new Response(JSON.stringify({ ok: false, error: "Photo email delivery failed" }), {
          status: 502,
          headers: { ...cors, "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ ok: true, attachCount: attachments.length }), {
        status: 200,
        headers: { ...cors, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const isRetry = Boolean(body.retry);
    const isStatusUpdate = Boolean(body.send_status_update);
    const requestedTypes: string[] | null = Array.isArray(body.notification_types) ? body.notification_types : null;

    // Admin JWT verification required when triggering retries or customer status update emails.
    // Fresh-order dispatch requires either an internal CRON_SECRET header OR the order's
    // matching idempotency_key (generated exclusively by the checkout client), eliminating
    // unauthenticated order-number enumeration (404 vs 200) and arbitrary dispatch triggers.

    const cronSecretEnv = Deno.env.get("CRON_SECRET") ?? "";
    const cronHeader = req.headers.get("x-cron-secret") ?? "";
    const isInternalCron = Boolean(cronSecretEnv && cronHeader && safeEqual(cronSecretEnv, cronHeader));
    const providedIdemKey = String(body.idempotency_key ?? "").trim();

    let adminEmailCaller = "admin";
    if (isRetry || isStatusUpdate) {
      const authHeader = req.headers.get("Authorization") ?? "";
      const token = authHeader.replace(/^Bearer\s+/i, "");
      const { data: userData, error: userErr } = await admin.auth.getUser(token);
      if (userErr || !userData?.user?.email || !userData.user.email_confirmed_at) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), {
          status: 401,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      adminEmailCaller = userData.user.email.toLowerCase();
      const { data: allowRow } = await admin
        .from("admin_allowlist")
        .select("email, is_active")
        .eq("email", adminEmailCaller)
        .maybeSingle();
      if (!allowRow || allowRow.is_active === false) {
        return new Response(JSON.stringify({ error: "Admin access required" }), {
          status: 403,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    } else if (!isInternalCron && providedIdemKey.length < 8) {
      return new Response(JSON.stringify({ error: "Unauthorized: valid idempotency_key required." }), {
        status: 401,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    let orderQuery = admin.from("orders").select("*");
    if (body.order_id && (isRetry || isStatusUpdate)) {
      orderQuery = orderQuery.eq("id", String(body.order_id));
    } else if (body.order_number) {
      orderQuery = orderQuery.eq("order_number", String(body.order_number));
    } else {
      return new Response(JSON.stringify({ error: "Provide order_number (or order_id with retry/send_status_update)." }), {
        status: 400,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const { data: order, error: ordErr } = await orderQuery.maybeSingle();
    if (!isRetry && !isStatusUpdate && !isInternalCron) {
      const storedKey = String(order?.idempotency_key ?? "").trim();
      if (ordErr || !order || !storedKey || !safeEqual(storedKey, providedIdemKey)) {
        return new Response(JSON.stringify({ error: "Order verification failed" }), {
          status: 403,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
    } else if (ordErr || !order) {
      return new Response(JSON.stringify({ error: "Order not found" }), {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
      });
    }

    const { data: items } = await admin
      .from("order_items")
      .select("*")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true });

    const [{ data: notifSetting }, { data: storeSetting }, tgConfig] = await Promise.all([
      admin.from("store_settings").select("value_json").eq("key", "notification_config").maybeSingle(),
      admin.from("store_settings").select("value_json").eq("key", "store_profile").maybeSingle(),
      loadTelegramConfig(admin),
    ]);

    const adminEmail = envAdminEmail || notifSetting?.value_json?.admin_order_email || "support@honeybeelearning.co.in";
    const emailEnabled = notifSetting?.value_json?.email_enabled !== false;
    const supportEmail = storeSetting?.value_json?.support_email || adminEmail;
    const supportPhone = storeSetting?.value_json?.support_phone || "+91 88836 24873";
    const orderUrl = `${adminDashboardBase.replace(/\/$/, "")}?order=${encodeURIComponent(order.order_number)}`;

    // ─── ADMIN-TRIGGERED CUSTOMER STATUS / TRACKING / BEE POINTS EMAIL ───
    if (isStatusUpdate) {
      if (!emailEnabled) {
        return new Response(JSON.stringify({ ok: false, error: "Email notifications are disabled in settings." }), {
          status: 400,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      if (!resendKey) {
        return new Response(JSON.stringify({ ok: false, error: "RESEND_API_KEY not configured." }), {
          status: 500,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      // QA-Audit V2 BUG-023: Atomic pre-send claim prevents duplicate emails on double-click
      const staleBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
      const { data: existingLog } = await admin
        .from("notification_logs")
        .select("id, attempts, delivery_status, updated_at")
        .eq("order_id", order.id)
        .eq("notification_type", "email_status_update")
        .maybeSingle();

      if (existingLog?.delivery_status === "sending" && existingLog.updated_at && existingLog.updated_at > staleBefore) {
        return new Response(JSON.stringify({ ok: false, error: "Status email is already being sent. Please wait a moment." }), {
          status: 409,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
        });
      }
      const nextAttempts = Number(existingLog?.attempts || 0) + 1;
      await admin.from("notification_logs").upsert(
        {
          order_id: order.id,
          notification_type: "email_status_update",
          recipient: order.customer_email,
          delivery_status: "sending",
          attempts: nextAttempts,
        },
        { onConflict: "order_id,notification_type" }
      );

      const customNote = String(body.custom_note || "").trim().slice(0, 600);
      const stMeta = STATUS_META[order.order_status] || { label: order.order_status, color: "#4a2511", bg: "#fef3c7", headline: "Order Update" };
      const subject = `Order Update: ${stMeta.label} – ${order.order_number} | HoneyBee Learning`;
      const outcome = await sendResendEmail({
        apiKey: resendKey,
        from: resendFrom,
        to: order.customer_email,
        subject,
        html: buildStatusUpdateEmailHtml(order as OrderRow, (items ?? []) as OrderItemRow[], supportEmail, supportPhone, customNote),
        replyTo: supportEmail,
      });

      await admin.from("notification_logs").update({
        delivery_status: outcome.ok ? "sent" : "failed",
        attempts: nextAttempts,
        provider_message_id: outcome.id ?? null,
        error_message: outcome.ok ? null : (outcome.error ?? "Delivery failed"),
        sent_at: outcome.ok ? new Date().toISOString() : null,
      }).eq("order_id", order.id).eq("notification_type", "email_status_update");

      if (outcome.ok) {
        await admin.from("orders").update({ last_customer_email_sent_at: new Date().toISOString() }).eq("id", order.id);
        await admin.from("order_status_history").insert({
          order_id: order.id,
          old_status: order.order_status,
          new_status: order.order_status,
          note: `Status update email sent to ${order.customer_email}` +
            (order.tracking_number ? ` (Tracking: ${order.tracking_number})` : "") +
            (Number(order.bee_points_awarded || 0) > 0 ? ` (+${order.bee_points_awarded} Bee Points)` : ""),
          changed_by: adminEmailCaller,
        });
      }

      return new Response(
        JSON.stringify({ ok: outcome.ok, order_number: order.order_number, recipient: order.customer_email, error: outcome.error }),
        { status: outcome.ok ? 200 : 500, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } }
      );
    }

    const allowedStatuses = isRetry ? ["pending", "failed", "skipped"] : ["pending"];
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
      if (!["email_admin", "email_customer", "email_status_update", "telegram_orders"].includes(log.notification_type)) {
        continue;
      }

      const { data: claimed } = await admin
        .from("notification_logs")
        .update({ delivery_status: "sending", attempts: Number(log.attempts || 0) + 1 })
        .eq("id", log.id)
        .in("delivery_status", allowedStatuses)
        .select("*")
        .maybeSingle();

      if (!claimed) continue;

      let outcome: { ok: boolean; id?: string; status?: string; error?: string } = {
        ok: false,
        error: "Unsupported notification type",
      };

      if (log.notification_type === "email_admin") {
        if (!emailEnabled) {
          outcome = { ok: false, status: "skipped", error: "Email notifications disabled in settings." };
        } else if (!resendKey) {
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
        if (!emailEnabled) {
          outcome = { ok: false, status: "skipped", error: "Email notifications disabled in settings." };
        } else if (!resendKey) {
          outcome = { ok: false, error: "RESEND_API_KEY not configured in Supabase Edge Function secrets." };
        } else {
          let accountExists = true;
          try {
            const { data: existsFlag } = await admin.rpc("auth_user_exists_by_email", { p_email: order.customer_email });
            if (typeof existsFlag === "boolean") accountExists = existsFlag;
          } catch { /* default true so email still sends cleanly */ }
          const subjPrefix = (order.order_source && order.order_source !== "website" && order.payment_status === "paid")
            ? "Order Confirmed"
            : "Order Received";
          outcome = await sendResendEmail({
            apiKey: resendKey,
            from: resendFrom,
            to: order.customer_email,
            subject: `${subjPrefix} – ${order.order_number} | HoneyBee Learning`,
            html: buildCustomerEmailHtml(order as OrderRow, (items ?? []) as OrderItemRow[], supportEmail, supportPhone, accountExists),
            replyTo: supportEmail,
          });
        }
      } else if (log.notification_type === "email_status_update") {
        if (!emailEnabled) {
          outcome = { ok: false, status: "skipped", error: "Email notifications disabled in settings." };
        } else if (!resendKey) {
          outcome = { ok: false, error: "RESEND_API_KEY not configured in Supabase Edge Function secrets." };
        } else {
          const stMeta = STATUS_META[order.order_status] || { label: order.order_status, color: "#4a2511", bg: "#fef3c7", headline: "Order Update" };
          outcome = await sendResendEmail({
            apiKey: resendKey,
            from: resendFrom,
            to: order.customer_email,
            subject: `Order Update: ${stMeta.label} – ${order.order_number} | HoneyBee Learning`,
            html: buildStatusUpdateEmailHtml(order as OrderRow, (items ?? []) as OrderItemRow[], supportEmail, supportPhone, ""),
            replyTo: supportEmail,
          });
          if (outcome.ok) {
            await admin.from("orders").update({ last_customer_email_sent_at: new Date().toISOString() }).eq("id", order.id);
          }
        }
      } else if (log.notification_type === "telegram_orders") {
        // QA-Audit V2 BUG-023: Honor explicit disabled routing instead of forcing ?? "orders"
        const channel = resolveChannelForEvent("order_created", tgConfig);
        if (!channel) {
          outcome = { ok: false, status: "skipped", error: "Telegram order_created routing disabled in settings." };
        } else {
        const isHighValue = tgConfig.highValueThresholdInr > 0 && Number(order.total_amount || 0) >= tgConfig.highValueThresholdInr;
        const msg = formatNewOrderMessage(
          order as OrderRow,
          (items ?? []) as OrderItemRow[],
          orderUrl,
          tgConfig.highValueThresholdInr
        );
        const tgRes = await sendAndLogTelegram({
          admin,
          channel,
          eventType: isHighValue ? "high_value_order" : "order_created",
          text: msg,
          dedupeKey: `order-created:${order.id}`,
          relatedOrderId: order.id,
          metadata: { order_number: order.order_number, total_amount: order.total_amount, is_high_value: isHighValue },
        });
        outcome = {
          ok: tgRes.ok || tgRes.status === "duplicate",
          id: tgRes.messageId,
          status: tgRes.status === "skipped" ? "skipped" : (tgRes.ok || tgRes.status === "duplicate" ? "sent" : "failed"),
          error: tgRes.error,
        };
        }
      }

      const finalStatus = outcome.status || (outcome.ok ? "sent" : "failed");
      await admin
        .from("notification_logs")
        .update({
          delivery_status: finalStatus,
          provider_message_id: outcome.id ?? null,
          error_message: outcome.ok ? null : (outcome.error ?? "Delivery failed"),
          sent_at: outcome.ok ? new Date().toISOString() : null,
        })
        .eq("id", log.id);

      results[log.notification_type] = {
        status: finalStatus,
        ...(outcome.error ? { error: outcome.error } : {}),
      };

      // Alert Telegram System channel on email delivery failure
      if (!outcome.ok && finalStatus === "failed" && log.notification_type.startsWith("email_")) {
        const sysChannel = resolveChannelForEvent("email_failed", tgConfig);
        if (sysChannel) {
          await sendAndLogTelegram({
            admin,
            channel: sysChannel,
            eventType: "email_failed",
            dedupeKey: `email-fail:${order.id}:${log.notification_type}`,
            relatedOrderId: order.id,
            text: formatSystemErrorMessage({
              area: `Email Delivery (${log.notification_type})`,
              summary: `Failed to email order ${order.order_number}`,
              error: outcome.error || "Resend delivery failed",
              context: `Order: ${order.order_number}`,
            }),
          }).catch(() => {});
        }
      }
    }

    // First-time vs Repeat customer CRM milestone (non-retry fresh orders only)
    if (!isRetry) {
      const { count: prevOrderCount } = await admin
        .from("orders")
        .select("id", { count: "exact", head: true })
        .ilike("customer_email", order.customer_email)
        .neq("id", order.id)
        .neq("order_status", "cancelled");

      const totalOrders = Number(prevOrderCount ?? 0) + 1;
      const crmEvent = totalOrders === 1 ? "first_time_customer" : "repeat_customer";
      const crmChannel = resolveChannelForEvent(crmEvent, tgConfig);
      if (crmChannel) {
        const isMilestone = [3, 5, 10, 20].includes(totalOrders);
        await sendAndLogTelegram({
          admin,
          channel: crmChannel,
          eventType: isMilestone ? "customer_milestone" : crmEvent,
          dedupeKey: `crm-order:${order.id}`,
          relatedOrderId: order.id,
          text: formatActivityEventMessage({
            title: isMilestone
              ? `CUSTOMER MILESTONE (${totalOrders} Orders!)`
              : totalOrders === 1
                ? "FIRST-TIME CUSTOMER"
                : "REPEAT CUSTOMER ORDER",
            emoji: isMilestone ? "🏆" : totalOrders === 1 ? "🎉" : "💛",
            customerLabel: order.customer_name,
            activity: totalOrders === 1
              ? `Placed first order (${order.order_number})`
              : `Placed order #${totalOrders} (${order.order_number})`,
            details: `Order value: ${fmtINR(order.total_amount)}`,
          }),
        }).catch(() => {});
      }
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
