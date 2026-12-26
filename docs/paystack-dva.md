# Paystack Dedicated Virtual Accounts (DVA)

Wallet funding by bank transfer: each customer gets one persistent Paystack
dedicated virtual bank account. Transfers into it are confirmed by signed
Paystack webhooks and credited to the customer's OnePlug wallet.

## How it works

1. Customer opens Wallet → **Bank Transfer – Dedicated Account** → *Generate
   Account* (only shown when no active account exists).
2. Server creates/reuses a Paystack customer (name, email, phone from the
   OnePlug profile), then allocates ONE dedicated account
   (`POST /dedicated_account`). The result is stored in `virtual_accounts`
   (one active row per customer per provider).
3. Customer transfers money to that account from any bank app.
4. Paystack sends `charge.success` with `channel = "dedicated_nuban"` to
   `/api/paystack/webhook`. The webhook verifies the HMAC signature on the
   raw body, resolves the wallet from `data.customer.customer_code`, records
   the deposit in `payment_transactions` (unique external reference), and
   credits the wallet via the existing `vtu_credit_wallet` RPC — the same
   ledger used by card funding. Duplicate deliveries are no-ops.
5. If a webhook never arrives, the customer can tap *Check for pending
   transfers* (`PATCH /api/paystack/virtual-account`), which calls
   Paystack's requery endpoint; Paystack then re-sends the charge webhook.

Money can only move server-side. The browser can never credit a wallet, and
the Paystack secret key never leaves the server.

## Environment variables (server-only)

| Variable | Purpose |
|---|---|
| `PAYSTACK_SECRET_KEY` | API secret (`sk_test_…` sandbox / `sk_live_…` live). Used for checkout, DVA allocation, and webhook signing by default. |
| `PAYSTACK_PUBLIC_KEY` | Public key — status shown in Admin → Payment Gateways. |
| `PAYSTACK_WEBHOOK_SECRET` | Optional separate webhook signing secret. When set, webhook signatures are verified against it instead of the secret key. |
| `PAYSTACK_ENVIRONMENT` | `test` or `live`. Must match the key prefix; allocation is refused on mismatch so a test key can never create live accounts. |

## Going live — Paystack prerequisites

Dedicated Virtual Accounts are **not** available on a fresh Paystack
account. Before customers can generate bank accounts you must:

1. **Complete Paystack business verification (go-live)** for the business
   that owns the keys: RC number / registered business details, directors'
   identification (BVN/NIN as requested), bank account details, and any
   category-specific documents Paystack asks for. Betting, Financial
   Services and General Services categories must also validate customer
   identity (BVN) before generating DVAs.
2. **Get DVA approval/activation** on the account (Settings → Payments /
   Dedicated Virtual Accounts in the Paystack dashboard). Confirm at
   least one bank appears under *Admin → Payment Gateways → Paystack →
   Supported banks* — that list comes live from
   `GET /dedicated_account/available_providers`.
3. **Point the webhook at production**: Paystack dashboard → Settings →
   Webhooks → `https://1plug.vercel.app/api/paystack/webhook`, and make
   sure both `charge.success` and `charge.failed` are enabled.
4. **Test first with `sk_test_…`**: create a customer, generate an account,
   simulate a transfer in the Paystack test dashboard, and confirm the
   wallet credits exactly once (re-send the webhook to confirm duplicate
   protection). Only then swap in the live key and set
   `PAYSTACK_ENVIRONMENT=live`.
5. **Check the DVA limit**: allocation is capped (default 1,000 accounts
   per business, reviewable by Paystack support) — request a higher limit
   before you expect to exceed it.

Until DVA is approved on the Paystack account, *Generate Account* will fail
with Paystack's rejection message and card funding keeps working unchanged.

## Data model

- `virtual_accounts` — one row per customer per provider: Paystack customer
  code, provider account id, account number/name, bank name/id/slug,
  status (`creating`/`active`/`failed`/`inactive`), allocation error.
- `payment_transactions` — one row per Paystack payment (unique
  `provider + external_reference`): user, amount, currency, channel,
  status, webhook event id, paid-at. Wallet balances themselves still move
  only through `wallet_transactions` + the `vtu_credit_wallet` RPC.

Both tables have RLS enabled; customers can read only their own rows, and
all writes happen server-side with the service key.
