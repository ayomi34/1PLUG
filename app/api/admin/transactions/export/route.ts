// GET /api/admin/transactions/export?status=&kind=&category=&q=
// Real CSV export of wallet_transactions matching the list filters (max 5,000).
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { writeAudit } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLUMNS = [
  "reference", "created_at", "user_id", "email", "kind", "category", "amount",
  "status", "description", "recipient", "service_id", "variation_code", "provider_status",
] as const;

const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const url = new URL(req.url);
  const status = url.searchParams.get("status") || "";
  const kind = url.searchParams.get("kind") || "";
  const category = url.searchParams.get("category") || "";
  const q = (url.searchParams.get("q") || "").trim();
  const daysParam = Number(url.searchParams.get("days") || 0);
  const rangeDays = [0, 1, 7, 30].includes(daysParam) ? daysParam : 0;
  const gateway = url.searchParams.get("gateway") || "";
  const startDate = new Date();
  startDate.setHours(0, 0, 0, 0);
  if (rangeDays > 0) startDate.setDate(startDate.getDate() - (rangeDays - 1));

  let query = admin
    .from("wallet_transactions")
    .select("reference,user_id,kind,category,amount,status,description,recipient,service_id,variation_code,provider_status,created_at")
    .order("created_at", { ascending: false })
    .limit(5000);
  if (status) query = query.eq("status", status);
  if (kind) query = query.eq("kind", kind);
  if (category) query = query.eq("category", category);
  if (rangeDays > 0) query = query.gte("created_at", startDate.toISOString());
  if (gateway === "paystack") query = query.eq("kind", "deposit").ilike("description", "%paystack%");
  else if (gateway === "palmpay") query = query.eq("kind", "deposit").ilike("description", "%palmpay%");
  else if (gateway === "smeplug") query = query.eq("kind", "purchase").in("category", ["airtime", "data"]);
  else if (gateway === "mz") query = query.eq("kind", "purchase").in("category", ["cable", "electricity", "exam", "nin-slip"]);
  else if (gateway === "wallet") query = query.in("kind", ["payme_in", "payme_out", "refund"]);
  if (q) {
    const { data: profs } = await admin.from("profiles").select("id").ilike("email", `%${q}%`).limit(50);
    const ids = (profs || []).map((p) => p.id);
    const safe = q.replace(/[%(),]/g, "");
    const parts = [`reference.ilike.%${safe}%`, `description.ilike.%${safe}%`, `recipient.ilike.%${safe}%`];
    if (ids.length) parts.push(`user_id.in.(${ids.join(",")})`);
    query = query.or(parts.join(","));
  }

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = data || [];
  const userIds = [...new Set(rows.map((t) => t.user_id))];
  const emailById = new Map<string, string>();
  if (userIds.length) {
    for (let i = 0; i < userIds.length; i += 200) {
      const { data: profs } = await admin.from("profiles").select("id,email").in("id", userIds.slice(i, i + 200));
      for (const p of profs || []) emailById.set(p.id, p.email || "");
    }
  }

  const lines = [COLUMNS.join(",")];
  for (const t of rows) {
    lines.push(
      COLUMNS.map((c) => esc(c === "email" ? emailById.get(t.user_id) || "" : (t as any)[c])).join(",")
    );
  }
  const csv = lines.join("\r\n");

  await writeAudit(auth.email, auth.role, "tx.export", "", { count: rows.length, status, kind, category, q });

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="1plug-transactions.csv"',
    },
  });
}
