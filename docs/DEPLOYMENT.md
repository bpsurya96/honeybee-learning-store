# HoneyBee Learning Store — Deployment Guide

## 1. Frontend (Vercel)
- Framework preset: `astro` (`vercel.json`)
- Build command: `npm run build`
- Output directory: `dist`
- Clean URLs: `true`
- Do **not** set any `service_role`, Resend, or Telegram secrets in Vercel frontend `PUBLIC_*` variables.

## 2. Database Migrations (Supabase)
Apply pending forward-only migrations only after reviewing and testing:
```bash
supabase db push
```
Or run specific SQL files in **Supabase Dashboard → SQL Editor** in numeric order. Never run destructive resets against production.

## 3. Edge Functions & Secrets
```bash
supabase functions deploy order-notifications --no-verify-jwt
supabase functions deploy telegram-notify --no-verify-jwt
supabase functions deploy daily-summary --no-verify-jwt
```
See [order-system-setup.md](order-system-setup.md) for the complete list of Edge Function secrets and `pg_cron` scheduling.

## 4. Verification After Deploy
1. Verify homepage, catalog, product detail, cart, and order confirmation load cleanly.
2. Verify `/admin` redirects signed-out users to Google OAuth and blocks non-allowlisted emails.
3. Verify guest checkout works and Bee Points redemption prompts for Google sign-in.
4. Test Telegram channel alerts inside `/admin/settings#telegram`.
