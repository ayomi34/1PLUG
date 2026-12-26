// GET  /api/admin/users/[id] — user detail (profile, wallet, auth, recent txs)
// POST /api/admin/users/[id] — actions: {action:"adjust",amount,note}
//                               {action:"ban"} | {action:"unban"}
import { NextResponse } from "next/server";
import { requireAdmin, resolveAdmin } from "@/lib/admin";
import { writeAudit } from "@/lib/settings";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid user id" }, { status: 400 });

  const [profRes, walletRes, kycRes, palmpayRes, txRes, authRes] = await Promise.all([
    admin.from("profiles").select("*").eq("id", id).maybeSingle(),
    admin.from("wallets").select("*").eq("user_id", id).maybeSingle(),
    admin.from("kyc_verifications").select("status,id_type,id_last4,legal_name,created_at").eq("user_id", id).maybeSingle(),
    admin.from("palmpay_virtual_accounts").select("virtual_account_no,virtual_account_name,bank_name,status,created_at").eq("user_id", id).maybeSingle(),
    admin
      .from("wallet_transactions")
      .select("reference,kind,category,amount,status,description,recipient,created_at")
      .eq("user_id", id)
      .order("created_at", { ascending: false })
      .limit(15),
    admin.auth.admin.getUserById(id).catch(() => null),
  ]);

  const authUser: any = authRes && !("error" in authRes && authRes.error) ? (authRes as any).data?.user : null;

  // Referral context: who referred this user (+ their Account ID) and how
  // many users this account has referred.
  let referredBy: any = null;
  let referralCount = 0;
  const referredById = (profRes.data as any)?.referred_by || null;
  if (referredById) {
    const { data: refProf } = await admin
      .from("profiles")
      .select("id,full_name,email,user_code")
      .eq("id", referredById)
      .maybeSingle();
    referredBy = refProf || null;
  }
  const { count: refCount } = await admin
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("referred_by", id);
  referralCount = refCount || 0;

  return NextResponse.json({
    profile: profRes.data || null,
    wallet: walletRes.data || { user_id: id, balance: 0 },
    auth: authUser
      ? {
          email: authUser.email || "",
          createdAt: authUser.created_at || null,
          lastSignInAt: authUser.last_sign_in_at || null,
          bannedUntil: authUser.banned_until || null,
        }
      : null,
    kyc: kycRes.data || null,
    palmpay: palmpayRes.data || null,
    transactions: txRes.data || [],
    referredBy,
    referralCount,
  });
}

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid user id" }, { status: 400 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const action = String(body.action || "");

  if (action === "adjust" && !["super_admin", "admin", "finance"].includes(auth.role)) {
    return NextResponse.json({ error: "Insufficient permissions for wallet adjustments" }, { status: 403 });
  }
  if ((action === "ban" || action === "unban") && !["super_admin", "admin", "support"].includes(auth.role)) {
    return NextResponse.json({ error: "Insufficient permissions for account suspension" }, { status: 403 });
  }

  if (action === "adjust") {
    const amount = r2(Number(body.amount || 0));
    const note = String(body.note || "").slice(0, 140);
    if (!Number.isFinite(amount) || amount === 0)
      return NextResponse.json({ error: "Enter an amount (positive to credit, negative to debit)" }, { status: 400 });
    if (Math.abs(amount) > 1_000_000)
      return NextResponse.json({ error: "Maximum single adjustment is ₦1,000,000" }, { status: 400 });
    // Never adjust your own admin wallet through this path — use a normal
    // funding/purchase flow so the audit trail stays clean.
    if (id === auth.user.id)
      return NextResponse.json({ error: "You can't adjust your own wallet from the admin panel" }, { status: 400 });

    const reference = `ADM-${Date.now()}-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
    const description = `Admin adjustment ${amount > 0 ? "+" : "-"}₦${Math.abs(amount).toLocaleString()}${note ? ` — ${note}` : ""} (by ${auth.user.email})`;
    const { data, error } = await admin.rpc("vtu_admin_adjust_wallet", {
      p_user_id: id,
      p_amount: amount,
      p_reference: reference,
      p_description: description,
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const res: any = data || {};
    if (!res.ok) {
      if (res.error === "insufficient_balance")
        return NextResponse.json({ error: "User balance is too low for that debit" }, { status: 422 });
      return NextResponse.json({ error: res.error || "Adjustment failed" }, { status: 422 });
    }
    await writeAudit(auth.email, auth.role, "wallet.adjust", id, { amount, reference });
    return NextResponse.json({ ok: true, balance: Number(res.balance || 0), reference });
  }

  if (action === "ban" || action === "unban") {
    if (id === auth.user.id)
      return NextResponse.json({ error: "You can't ban your own admin account" }, { status: 400 });
    const { error } = await admin.auth.admin.updateUserById(id, {
      ban_duration: action === "ban" ? "876000h" : "none",
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    await writeAudit(auth.email, auth.role, action === "ban" ? "user.ban" : "user.unban", id, {});
    return NextResponse.json({ ok: true, banned: action === "ban" });
  }

  if (action === "send_recovery" || action === "resend_confirmation") {
    if (!["super_admin", "admin", "support"].includes(auth.role)) {
      return NextResponse.json({ error: "Insufficient permissions for email actions" }, { status: 403 });
    }
    const { data: prof } = await admin.from("profiles").select("email").eq("id", id).maybeSingle();
    let email = String((prof as any)?.email || "");
    if (!email) {
      const { data: u } = await admin.auth.admin.getUserById(id).catch(() => ({ data: null } as any));
      email = String(u?.user?.email || "");
    }
    if (!email) return NextResponse.json({ error: "User has no email address on file" }, { status: 422 });

    const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    const site = (process.env.NEXT_PUBLIC_SITE_URL || "https://1plug.vercel.app").replace(/\/$/, "");
    const isRecovery = action === "send_recovery";
    const res = await fetch(`${supabaseUrl}/auth/v1/${isRecovery ? "recover" : "resend"}`, {
      method: "POST",
      headers: { apikey: anonKey, "Content-Type": "application/json" },
      body: JSON.stringify(isRecovery ? { email, redirect_to: `${site}/reset-password` } : { type: "signup", email }),
    }).catch(() => null);
    if (!res || !res.ok) {
      let msg = "Email send failed";
      if (res) {
        const t = await res.text().catch(() => "");
        if (res.status === 429) msg = "Supabase email rate limit reached — wait a minute and retry";
        else {
          try { msg = JSON.parse(t)?.message || msg; } catch { /* keep default */ }
        }
      }
      return NextResponse.json({ error: msg }, { status: 502 });
    }
    await writeAudit(auth.email, auth.role, isRecovery ? "user.send_recovery_email" : "user.resend_confirmation_email", id, { email });
    return NextResponse.json({ ok: true, email });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  if (!["super_admin", "admin"].includes(auth.role)) {
    return NextResponse.json({ error: "Insufficient permissions to delete users" }, { status: 403 });
  }
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { id } = await ctx.params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
  if (id === auth.user.id) {
    return NextResponse.json({ error: "You can't delete your own admin account" }, { status: 400 });
  }

  const { data: prof } = await admin.from("profiles").select("id,email").eq("id", id).maybeSingle();
  if (!prof) return NextResponse.json({ error: "User not found" }, { status: 404 });
  const targetEmail = String((prof as any).email || "").toLowerCase();

  // Never delete another admin's account from the users page.
  if (targetEmail && (await resolveAdmin(targetEmail))) {
    return NextResponse.json({ error: "Admin accounts can't be deleted from here" }, { status: 400 });
  }

  const [{ count: txCount }, { data: wallet }] = await Promise.all([
    admin.from("wallet_transactions").select("id", { count: "exact", head: true }).eq("user_id", id),
    admin.from("wallets").select("balance").eq("user_id", id).maybeSingle(),
  ]);
  if ((txCount || 0) > 0) {
    return NextResponse.json({ error: "This user has transaction history and can't be deleted" }, { status: 422 });
  }
  const balance = Number((wallet as any)?.balance || 0);
  if (balance !== 0) {
    return NextResponse.json({ error: `Wallet balance is ₦${balance.toLocaleString()} — adjust it to zero first` }, { status: 422 });
  }

  // Detach referrals so deleting this account doesn't affect referred users.
  await admin.from("profiles").update({ referred_by: null }).eq("referred_by", id);
  // Explicit child cleanup (best-effort; auth cascades handle the rest).
  for (const t of ["api_keys", "kyc_verifications", "palmpay_virtual_accounts", "payout_accounts", "transaction_pins", "support_tickets"]) {
    await admin.from(t).delete().eq("user_id", id);
  }
  await admin.from("wallets").delete().eq("user_id", id);
  await admin.from("profiles").delete().eq("id", id);

  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  await writeAudit(auth.email, auth.role, "user.delete", id, { email: targetEmail });
  return NextResponse.json({ ok: true });
}
