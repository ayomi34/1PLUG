// GET  /api/admin/users?q=&status=&wallet=&kyc=&joinedDays=&page=&perPage=
//      — user list with wallet balances, KYC + ban status, summary stats.
// POST {action:"create", email, password, fullName, phone} — create a customer account.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { writeAudit } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const perPageParam = Number(url.searchParams.get("perPage") || 25);
  const perPage = [10, 25, 50, 100].includes(perPageParam) ? perPageParam : 25;

  const [{ data: profs }, { data: wallets }, { data: kycRows }] = await Promise.all([
    admin.from("profiles").select("id,full_name,email,phone,created_at,user_code").order("created_at", { ascending: false }).limit(1000),
    admin.from("wallets").select("user_id,balance"),
    admin.from("kyc_verifications").select("user_id,status,updated_at"),
  ]);
  const balById = new Map((wallets || []).map((w) => [w.user_id, Number(w.balance || 0)]));
  const kycById = new Map<string, { status: string; updatedAt: string | null }>();
  for (const k of kycRows || []) kycById.set(k.user_id, { status: k.status, updatedAt: k.updated_at });

  // Banned accounts live in GoTrue (ban_duration) — build the suspended set.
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
  } catch { /* ban status is best-effort in the list view */ }

  const joinedStart = new Date();
  joinedStart.setHours(0, 0, 0, 0);
  if (joinedDays > 0) joinedStart.setDate(joinedStart.getDate() - (joinedDays - 1));

  const all = (profs || []).filter((p) => {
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
    const ks = kycById.get(p.id)?.status || null;
    if (kycF === "verified" && ks !== "verified") return false;
    if (kycF === "pending" && ks !== "pending") return false;
    if (kycF === "rejected" && ks !== "rejected") return false;
    if (kycF === "none" && ks) return false;
    if (joinedDays > 0 && new Date(p.created_at) < joinedStart) return false;
    return true;
  });

  const slice = all.slice((page - 1) * perPage, page * perPage);

  // Summary stats (platform-wide, ignores list filters) + 7-day trends.
  const totalUsers = (profs || []).length;
  const suspendedUsers = (profs || []).filter((p) => banned.has(p.id)).length;
  const kycVerified = [...kycById.values()].filter((k) => k.status === "verified").length;
  const cutoff7 = new Date(Date.now() - 7 * 86400 * 1000);
  const totalThen = (profs || []).filter((p) => new Date(p.created_at) < cutoff7).length;
  const kycThen = [...kycById.values()].filter((k) => k.status === "verified" && k.updatedAt && new Date(k.updatedAt) < cutoff7).length;
  const pctOf = (cur: number, prev: number) => (prev > 0 ? Math.round(((cur - prev) / prev) * 1000) / 10 : null);

  return NextResponse.json({
    users: slice.map((p) => ({
      id: p.id,
      accountId: p.user_code || "",
      email: p.email || "",
      fullName: p.full_name || "",
      phone: p.phone || "",
      createdAt: p.created_at,
      balance: balById.get(p.id) ?? 0,
      kycStatus: kycById.get(p.id)?.status || null,
      suspended: banned.has(p.id),
    })),
    total: all.length,
    page,
    perPage,
    stats: {
      totalUsers,
      activeUsers: totalUsers - suspendedUsers,
      suspendedUsers,
      kycVerified,
    },
    deltas: {
      totalPct: pctOf(totalUsers, totalThen),
      kycPct: pctOf(kycVerified, kycThen),
    },
  });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  if (!["super_admin", "admin"].includes(auth.role)) {
    return NextResponse.json({ error: "Insufficient permissions to create users" }, { status: 403 });
  }
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (String(body.action || "") !== "create") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const fullName = String(body.fullName || "").trim().slice(0, 120);
  const phone = String(body.phone || "").trim().slice(0, 30);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
  }
  if (password.length < 8) {
    return NextResponse.json({ error: "Password must be at least 8 characters" }, { status: 400 });
  }

  const { data: created, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: fullName ? { full_name: fullName } : undefined,
  });
  if (error || !created?.user) {
    const msg = error?.message || "Could not create user";
    return NextResponse.json({ error: msg }, { status: /already|registered|exists/i.test(msg) ? 409 : 400 });
  }
  const uid = created.user.id;
  // The signup trigger normally creates profile+wallet; upsert the profile
  // details so name/phone are set even if the trigger raced.
  await admin.from("profiles").upsert(
    { id: uid, email, full_name: fullName || undefined, phone: phone || undefined },
    { onConflict: "id" }
  );
  await writeAudit(auth.email, auth.role, "user.create", uid, { email });
  return NextResponse.json({ ok: true, id: uid, email });
}
