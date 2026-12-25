# HoneyBee Learning Store — Order Workflow & Production Guide

## 1. Order Status Lifecycle
Orders support the full 7-stage operational workflow (while remaining backward-compatible with legacy statuses):

1. `order_received` (legacy: `pending`) — Submitted by customer via checkout
2. `payment_confirmed` (legacy: `confirmed`) — Payment verified manually by admin
3. `production_started` (legacy: `processing`) — Printing & customization started
4. `quality_check` — Inspection before packing
5. `packed` (legacy: `ready`) — Ready for courier pickup
6. `shipped` — Dispatched with courier & tracking details
7. `delivered` (legacy: `completed`) — Received by customer

Exception states: `cancelled`, `refunded` (both atomically restore variation stock, idempotently refund redeemed Bee Points, and reverse coupon usage counts).

## 2. Production Stage (Strictly Separate from Payment Status)
Managed inside `/admin/production` and audited in `public.production_history`:
- `awaiting` → `in_production` → `quality_check` → `packing` → `completed` (plus `on_hold`).
- Moving production stages never changes `payment_status` or triggers payment alerts.

## 3. Documents & Bulk Actions
- **Printable Invoice** (`🧾 Print Invoice`) and **Packing Slip** (`📦 Packing Slip`) inside `/admin/orders` strictly exclude private `order_expenses` and internal `admin_notes`.
- **Bulk Status Updates:** Select orders via checkboxes and apply a target status transactionally via `admin_bulk_update_order_status`.

## 4. Customer Notifications
Sent via Resend through `supabase/functions/order-notifications`, logged in `notification_logs`, with deduplication (`UNIQUE(order_id, notification_type)`) and retry buttons inside the order drawer.
