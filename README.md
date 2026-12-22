# 1PLUG — Nigerian VTU website (Next.js + Supabase + VTPass + Paystack)

A complete, working Virtual Top-Up (VTU) platform: **airtime, data, cable TV,
electricity tokens/bills and exam PINs**, funded from a customer wallet topped
up via **Paystack**, vended instantly through **VTPass**, with accounts and the
wallet ledger on **Supabase**. Deploys to **Vercel** in minutes.

This is a rebuild of the public GitHub project
[`dreww01/VTU`](https://github.com/dreww01/VTU) ("Nova VTU", Django) for the
Next.js/Supabase/Vercel stack. The original code was studied for its working
integration logic (VTPass service IDs, `/pay` + `/merchant-verify` + `/requery`
flows, wallet debit → vend → complete/refund, Paystack funding), and this
codebase is a fresh TypeScript implementation of that same public API
contract. Note: the source repo ships no `LICENSE` file — if you want to reuse
any of *their* code or assets commercially, get the author's permission first.

## How the pieces map

| Source project (Django) | This rebuild |
|---|---|
| Django auth + `accounts` | Supabase Auth (`lib/supabase.ts`) |
| `wallet.Wallet` + transactions | Supabase Postgres: `wallets` + `wallet_transactions` ledger, atomic RPCs |
| `transactions/services/airtime.py`, `data.py`, `electricity.py` | `app/api/vtpass/pay/route.ts` + `lib/vtpass.ts` |
| `transactions/providers/vtpass.py` (`api-key`/`secret-key` headers) | `lib/vtpass.ts` (same headers/endpoints, server-only) |
| `recheck_pending_vtu` management command | `app/api/cron/recheck/route.ts` + Vercel Cron (`vercel.json`) |
| Paystack in `wallet/views.py` (init/verify/webhook) | `app/api/paystack/*` |
| Fraud/limit checks | Server-side min/max per transaction (`MAX_TX_AMOUNT_NGN`) + server-resolved plan pricing |

**Live-only:** there is no simulated mode anywhere. Accounts and the wallet
ledger live on Supabase, vending goes to the real VTPass API, and funding
goes through real Paystack checkout. Until the live keys below are set,
funding and purchases fail with a clear "not configured" error (and no
money ever moves) — `/api/health` shows exactly which services are
configured.

## Run it locally

```bash
cd nova-vtu
cp .env.example .env.local   # fill in your Supabase + VTPass + Paystack keys
npm install
npm run dev                  # http://localhost:3000
```

Open the site → **Get started** → create an account → fund your wallet with
Paystack → buy airtime/data/cable/electricity/exam PIN → see the receipt.

## Go live — the 4 accounts you need

### 1. Supabase (create a NEW dedicated project for VTU)

> **Already done in this workspace:** a dedicated project **`nova-vtu`**
> (ref `yfuvblijcrdvboyzlguy`, eu-central-1) was provisioned via the
> Supabase connector, `supabase/schema.sql` was applied, email auto-confirm
> is ON for testing, and the keys are saved in `nova-vtu/.env.local`.
> Verified end-to-end: signup → wallet created → purchase
> debit/complete → balance & ledger correct. If you start fresh elsewhere,
> follow the steps below.

1. [supabase.com](https://supabase.com) → New project (region `eu-central-1`
   is closest/fastest for Nigeria). **Don't reuse another app's project.**
2. SQL Editor → paste all of [`supabase/schema.sql`](./supabase/schema.sql) → Run.
   (Creates `profiles`, `wallets`, `wallet_transactions`, RLS, the new-user
   trigger, and the `vtu_credit_wallet` / `vtu_debit_wallet` /
   `vtu_complete_transaction` / `vtu_fail_and_refund` RPCs.)
3. Authentication → Providers → Email: enable Email. For testing you may turn
   **Confirm email OFF** (Authentication → Sign In/Up); keep it ON in production.
4. Authentication → URL Configuration: add your site URL + `/dashboard` to
   Site URL / Redirect URLs.
5. Settings → API: copy Project URL, `anon` key and `service_role` key into
   `.env.local` / Vercel env (see table below).

### 2. VTPass (the vending provider)

1. Register at [vtpass.com](https://vtpass.com), complete verification, and
   **fund your VTPass wallet** (sandbox first — vending deducts from it).
2. Dashboard → API credentials: copy **API Key** and **Secret Key**.
3. Start in sandbox: `VTPASS_BASE_URL=https://sandbox.vtpass.com/api`.
   Test airtime/data/cable/electricity end-to-end.
4. Going live: switch `VTPASS_BASE_URL=https://vtpass.com/api` and use live keys.
5. Confirm the IBEDC serviceID (`ibadan-electric`) and your cable/exam
   variation codes under VTPass → Services; the app fetches live variations
   from `GET /service-variations` automatically, so plan/price changes on
   their side flow through (your `PRICE_MARKUP_PERCENT` is added on top).

### 3. Paystack (wallet funding)

1. [dashboard.paystack.com](https://dashboard.paystack.com) → Settings →
   Developers/API Keys: copy test keys (`pk_test_…` / `sk_test_…`).
2. Settings → Webhooks: add `https://YOUR-DOMAIN/api/paystack/webhook`
   (credits wallets even if the customer closes the tab mid-payment).
3. Test with Paystack's test card `4084 0840 8408 4081`, any future date/CVV.

### 4. Deploy on Vercel

1. Push this folder to a new GitHub repo (e.g. `nova-vtu`).
2. [vercel.com](https://vercel.com) → Add New Project → import the repo
   (framework auto-detects **Next.js**).
3. Add every env var from the table below (Production + Preview), then Deploy.
4. Point Paystack webhook + Supabase redirect URLs at the production domain.

## Environment variables

| Variable | Required for | Notes |
|---|---|---|
| `NEXT_PUBLIC_SITE_NAME` | Branding (optional) | Defaults to `1PLUG` — change this one line to rebrand |
| `NEXT_PUBLIC_SITE_URL` | Paystack callback | Your production URL, no trailing slash |
| `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Real accounts | From your new Supabase project |
| `SUPABASE_SERVICE_ROLE_KEY` | Wallet RPCs | **Server-only secret** — never expose client-side |
| `VTPASS_BASE_URL`, `VTPASS_API_KEY`, `VTPASS_SECRET_KEY` | Live vending | Sandbox first, then live |
| `PAYSTACK_SECRET_KEY`, `NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY` | Real funding | Test keys until launch |
| `PRICE_MARKUP_PERCENT` | Your margin | e.g. `3` = cost + 3% on data/cable/exam plans |
| `MAX_TX_AMOUNT_NGN` | Fraud cap | Per-purchase maximum (default ₦500,000) |
| `CRON_SECRET` | Recheck job | Random string; Vercel Cron sends it as Bearer |

## API routes

| Route | Purpose |
|---|---|
| `POST /api/vtpass/pay` | Unified purchase (all 5 categories); server-priced, debit → vend → complete/refund |
| `GET /api/vtpass/variations?serviceID=…` | Live plan list from VTPass (catalogue fallback only if the live lookup fails) |
| `POST /api/vtpass/verify` | Cable IUC + electricity meter verification (`/merchant-verify`) |
| `POST /api/vtpass/requery` | Recheck one pending purchase; syncs ledger/refund |
| `POST /api/paystack/initialize` · `/verify` · `/webhook` | Wallet funding lifecycle (webhook signature-checked) |
| `GET /api/cron/recheck` | Every 10 min: complete/refund stuck pending purchases |
| `GET /api/health` | Which live services are configured (no secrets) |

## Go-live checklist

- [ ] New Supabase project + `schema.sql` run + redirect URLs added
- [ ] VTPass sandbox tested for all 5 categories (esp. IBEDC token + DStv IUC verify)
- [ ] VTPass wallet funded; live keys in Vercel env
- [ ] Paystack live keys + webhook URL set; ₦100 test funding credited once (verify + webhook both fire — idempotent)
- [ ] `PRICE_MARKUP_PERCENT` set to your margin; spot-check plan prices
- [ ] `CRON_SECRET` set; `CRON_SECRET` matches Vercel env so the recheck cron authenticates
- [ ] Brand name set (`NEXT_PUBLIC_SITE_NAME`), favicon/logo swapped
- [ ] Small real-money test purchase on every category before announcing

## Design

The user experience follows a clean VTU app pattern: white background,
normal page margins (1120px container, 24px padding), normal border
radii (10–16px), Lucide icons throughout (no emojis), “Hello, {name}”
greeting, a gradient wallet card with show/hide balance, colour-coded
Quick Actions tiles, media-list recent transactions, purchase forms on
light cards, Paystack funding as selectable method rows, transaction
receipts as bottom sheets, a top navigation bar on desktop and a
bottom tab bar on mobile only (Home · Buy · Wallet · More).

## Project structure

```
app/                  Next.js pages + API routes
  page.tsx            Landing (services, rates, how-it-works)
  login/ register/    Auth (Supabase)
  dashboard/          Wallet console: buy ×5, fund, history, receipts
  api/vtpass/         pay · variations · verify · requery
  api/paystack/       initialize · verify · webhook
  api/cron/recheck/   Pending-transaction rechecker (Vercel Cron)
lib/
  catalog.ts          Networks, plans, cable, DISCOs, exams (+ VTPass codes)
  vtpass.ts           VTPass client (server-only, live-only)
  paystack.ts         Paystack client + webhook HMAC (server-only)
  supabase.ts         Browser/admin clients (Supabase required)
  wallet-server.ts    Ledger RPC calls (credit/debit/complete/refund)
supabase/schema.sql   Full database schema + functions — run once in SQL Editor
```

## Money-safety notes

- Plan prices for data/cable/exam are **resolved server-side** from VTPass
  variations (or the fallback catalogue) — the browser's amount is never trusted.
- Purchases debit first, then vend; any provider failure or exception triggers
  an automatic, idempotent refund (`vtu_fail_and_refund`).
- Paystack crediting is idempotent by reference: verify-then-webhook double
  notification credits exactly once.
- All provider/payment secrets stay server-side; API routes are the only
  place keys are read.
