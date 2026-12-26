// GET  /api/admin/email-log — recent deposit receipt sends (sent/failed).
// POST /api/admin/email-log {action:"resend", reference} — re-send a
// deposit receipt email for an existing wallet transaction.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { writeAudit } from "@/lib/settings";
import { supabaseAdmin } from "@/lib/supabase";
import { sendDepositEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const { data: logs } = await admin
    .from("deposit_email_log")
    .select("id,user_id,email,reference,amount,source,status,error,created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  const rows = logs || [];
  const userIds = [...new Set(rows.map((r: any) => r.user_id))];
  const byId = new Map<string, any>();
  if (userIds.length) {
    const { data: profs } = await admin
      .from("profiles")
      .select("id,full_name,email,user_code")
      .in("id", userIds);
    for (const p of profs || []) byId.set(p.id, p);
  }
  const failedCount = rows.filter((r: any) => r.status === "failed").length;
  return NextResponse.json({
    logs: rows.map((r: any) => ({
      ...r,
      userName: byId.get(r.user_id)?.full_name || "",
      userEmail: byId.get(r.user_id)?.email || r.email || "",
      accountId: byId.get(r.user_id)?.user_code || "",
    })),
    failedCount,
  });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  if (!["super_admin", "admin", "support"].includes(auth.role)) {
    return NextResponse.json({ error: "Insufficient permissions to resend receipts" }, { status: 403 });
  }
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (String(body.action || "") !== "resend") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  const reference = String(body.reference || "").trim();
  if (!reference) return NextResponse.json({ error: "reference is required" }, { status: 400 });

  const { data: tx } = await admin
    .from("wallet_transactions")
    .select("user_id,amount,description,reference")
    .eq("reference", reference)
    .maybeSingle();
  if (!tx) return NextResponse.json({ error: "Transaction not found for that reference" }, { status: 404 });

  const { data: userData } = await admin.auth.admin.getUserById(tx.user_id);
  const authUser = userData?.user;
  const email = authUser?.email || "";
  if (!email) return NextResponse.json({ error: "User has no email address on file" }, { status: 422 });

  const { data: wallet } = await admin
    .from("wallets")
    .select("balance")
    .eq("user_id", tx.user_id)
    .maybeSingle();

  const meta = authUser?.user_metadata || {};
  const source = String(tx.description || "Wallet funding");
  const sent = await sendDepositEmail({
    to: email,
    name: String(meta.full_name || meta.name || ""),
    amountNaira: Number(tx.amount || 0),
    balanceNaira: wallet ? Number(wallet.balance) : null,
    reference: tx.reference,
    source,
  });
  try {
    await admin.from("deposit_email_log").insert({
      user_id: tx.user_id,
      email,
      reference: tx.reference,
      amount: Number(tx.amount || 0),
      source,
      status: sent ? "sent" : "failed",
      error: sent ? null : "Resend failed — see server logs",
    });
  } catch {
    /* log is best-effort */
  }
  if (!sent) return NextResponse.json({ error: "Resend failed — check Brevo SMTP in Admin -> Email" }, { status: 502 });
  await writeAudit(auth.email, auth.role, "email.receipt_resend", tx.reference, { userId: tx.user_id, email });
  return NextResponse.json({ ok: true, to: email });
}
