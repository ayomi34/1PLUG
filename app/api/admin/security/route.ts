// GET /api/admin/security — who's an admin, which server secrets are set
// (booleans only, never values), and live security-relevant counts.
import { NextResponse } from "next/server";
import { requireAdmin, adminEmails } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const has = (name: string) => !!String(process.env[name] || "").trim();

const countWhere = async (admin: any, table: string, column: string, value: string) => {
  const { count } = await admin.from(table).select("*", { count: "exact", head: true }).eq(column, value);
  return count || 0;
};

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const [kycPending, ticketsOpen, { count: activeKeys }, { count: palmpayAccounts }] = await Promise.all([
    countWhere(admin, "kyc_verifications", "status", "pending"),
    countWhere(admin, "support_tickets", "status", "open"),
    admin.from("api_keys").select("*", { count: "exact", head: true }).is("revoked_at", null),
    admin.from("palmpay_virtual_accounts").select("*", { count: "exact", head: true }),
  ]);

  return NextResponse.json({
    currentAdmin: auth.user.email || null,
    admins: adminEmails(),
    env: {
      ADMIN_EMAILS: has("ADMIN_EMAILS"),
      SUPABASE_SERVICE_ROLE_KEY: has("SUPABASE_SERVICE_ROLE_KEY"),
      PAYSTACK_SECRET_KEY: has("PAYSTACK_SECRET_KEY"),
      PALMPAY_APP_ID: has("PALMPAY_APP_ID"),
      PALMPAY_PRIVATE_KEY: has("PALMPAY_PRIVATE_KEY"),
      PALMPAY_PUBLIC_KEY: has("PALMPAY_PUBLIC_KEY"),
      MZ_API_KEY: has("MZ_API_KEY"),
      VTPASS_API_KEY: has("VTPASS_API_KEY") || has("VTPASS_USERNAME"),
      CRON_SECRET: has("CRON_SECRET"),
    },
    counts: {
      kycPending,
      ticketsOpen,
      activeApiKeys: activeKeys || 0,
      palmpayAccounts: palmpayAccounts || 0,
    },
  });
}
