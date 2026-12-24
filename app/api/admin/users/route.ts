// GET /api/admin/users?q=&page= — user list with wallet balances.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PER_PAGE = 25;

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);

  const [{ data: profs }, { data: wallets }] = await Promise.all([
    admin.from("profiles").select("id,full_name,email,phone,created_at,user_code").order("created_at", { ascending: false }).limit(1000),
    admin.from("wallets").select("user_id,balance"),
  ]);
  const balById = new Map((wallets || []).map((w) => [w.user_id, Number(w.balance || 0)]));

  const all = (profs || []).filter(
    (p) =>
      !q ||
      (p.email || "").toLowerCase().includes(q) ||
      (p.full_name || "").toLowerCase().includes(q) ||
      (p.phone || "").includes(q) ||
      (p.user_code || "").includes(q) ||
      p.id === q
  );
  const slice = all.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  const kycById = new Map<string, string>();
  if (slice.length) {
    const { data: kycRows } = await admin
      .from("kyc_verifications")
      .select("user_id,status,id_type")
      .in("user_id", slice.map((p) => p.id));
    for (const k of kycRows || []) kycById.set(k.user_id, k.status);
  }

  return NextResponse.json({
    users: slice.map((p) => ({
      id: p.id,
      accountId: p.user_code || "",
      email: p.email || "",
      fullName: p.full_name || "",
      phone: p.phone || "",
      createdAt: p.created_at,
      balance: balById.get(p.id) ?? 0,
      kycStatus: kycById.get(p.id) || null,
    })),
    total: all.length,
    page,
    perPage: PER_PAGE,
  });
}
