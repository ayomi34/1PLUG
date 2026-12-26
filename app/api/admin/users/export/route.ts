// GET /api/admin/users/export?q=&status=&wallet=&kyc=&joinedDays=
// Real CSV export of user accounts matching the list filters (max 5,000).
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { writeAudit } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const COLUMNS = [
  "account_id", "full_name", "email", "phone", "balance",
  "kyc_status", "status", "joined",
] as const;

const esc = (v: any) => `"${String(v ?? "").replace(/"/g, '""')}"`;

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const statusF = url.searchParams.get("status") || "";
  const walletF = url.searchParams.get("wallet") || "";
  const kycF = url.searchParams.get("kyc") || "";
  const joinedParam = Number(url.searchParams.get("joinedDays") || 0);
  const joinedDays = [0, 1, 7, 30].includes(joinedParam) ? joinedParam : 0;

  const [{ data: profs }, { data: wallets }, { data: kycRows }] = await Promise.all([
    admin.from("profiles").select("id,full_name,email,phone,created_at,user_code").order("created_at", { ascending: false }).limit(5000),
    admin.from("wallets").select("user_id,balance"),
    admin.from("kyc_verifications").select("user_id,status"),
  ]);
  const balById = new Map((wallets || []).map((w) => [w.user_id, Number(w.balance || 0)]));
  const kycById = new Map<string, string>();
  for (const k of kycRows || []) kycById.set(k.user_id, k.status);

  const banned = new Set<string>();
  try {
    let p = 1;
    while (p <= 10) {
      const { data } = await admin.auth.admin.listUsers({ page: p, perPage: 1000 });
      const list = data?.users || [];
      for (const u of list) {
        const bu = (u as any).banned_until as string | undefined;
        if (bu && new Date(bu).getTime() > Date.now()) banned.add(u.id);
      }
      if (list.length < 1000) break;
      p++;
    }
  } catch { /* best-effort */ }

  const joinedStart = new Date();
  joinedStart.setHours(0, 0, 0, 0);
  if (joinedDays > 0) joinedStart.setDate(joinedStart.getDate() - (joinedDays - 1));

  const rows = (profs || []).filter((p) => {
    if (q && !(
      (p.email || "").toLowerCase().includes(q) ||
      (p.full_name || "").toLowerCase().includes(q) ||
      (p.phone || "").includes(q) ||
      (p.user_code || "").includes(q) ||
      p.id === q
    )) return false;
    if (statusF === "suspended" && !banned.has(p.id)) return false;
    if (statusF === "active" && banned.has(p.id)) return false;
    if (walletF === "funded" && !((balById.get(p.id) ?? 0) > 0)) return false;
    if (walletF === "zero" && (balById.get(p.id) ?? 0) > 0) return false;
    const ks = kycById.get(p.id) || null;
    if (kycF === "verified" && ks !== "verified") return false;
    if (kycF === "pending" && ks !== "pending") return false;
    if (kycF === "rejected" && ks !== "rejected") return false;
    if (kycF === "none" && ks) return false;
    if (joinedDays > 0 && new Date(p.created_at) < joinedStart) return false;
    return true;
  });

  const lines = [COLUMNS.join(",")];
  for (const p of rows) {
    lines.push([
      p.user_code || "",
      p.full_name || "",
      p.email || "",
      p.phone || "",
      balById.get(p.id) ?? 0,
      kycById.get(p.id) || "",
      banned.has(p.id) ? "suspended" : "active",
      p.created_at || "",
    ].map(esc).join(","));
  }

  await writeAudit(auth.email, auth.role, "users.export", "", { count: rows.length, q, statusF, walletF, kycF, joinedDays });

  return new NextResponse(lines.join("\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="1plug-users.csv"`,
    },
  });
}
