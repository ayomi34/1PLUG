// GET /api/admin/resellers — developer/API resellers: users who created API
// keys (Profile → Developer keys), with wallet balance and last-30-days
// transaction activity. These are the accounts currently able to buy through
// the API; plain wallet users don't appear here.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const r2 = (n: number) => Math.round(n * 100) / 100;

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const { data: keys, error } = await admin
    .from("api_keys")
    .select("user_id,name,prefix,scopes,last_used_at,created_at,revoked_at")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const byUser = new Map<string, any>();
  for (const k of keys || []) {
    const row = byUser.get(k.user_id) || {
      userId: k.user_id,
      activeKeys: 0,
      totalKeys: 0,
      scopes: new Set<string>(),
      lastUsedAt: null as string | null,
      firstKeyAt: k.created_at as string | null,
    };
    row.totalKeys++;
    if (!k.revoked_at) row.activeKeys++;
    for (const s of k.scopes || []) row.scopes.add(s);
    if (k.last_used_at && (!row.lastUsedAt || k.last_used_at > row.lastUsedAt)) row.lastUsedAt = k.last_used_at;
    byUser.set(k.user_id, row);
  }
  const userIds = [...byUser.keys()];

  const since = new Date(Date.now() - 30 * 24 * 3600 * 1000).toISOString();
  const [profRes, walletRes, txRes] = await Promise.all([
    userIds.length
      ? admin.from("profiles").select("id,email,full_name,phone,created_at").in("id", userIds)
      : Promise.resolve({ data: [] as any[] }),
    userIds.length
      ? admin.from("wallets").select("user_id,balance").in("user_id", userIds)
      : Promise.resolve({ data: [] as any[] }),
    userIds.length
      ? admin.from("wallet_transactions").select("user_id,kind,amount,status").in("user_id", userIds).gte("created_at", since).limit(10000)
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const profById = new Map((profRes.data || []).map((p: any) => [p.id, p]));
  const balById = new Map((walletRes.data || []).map((w: any) => [w.user_id, Number(w.balance || 0)]));
  const activity = new Map<string, { txCount30d: number; volume30dNgn: number; purchaseVolume30dNgn: number }>();
  for (const t of txRes.data || []) {
    const a = activity.get(t.user_id) || { txCount30d: 0, volume30dNgn: 0, purchaseVolume30dNgn: 0 };
    a.txCount30d++;
    a.volume30dNgn += Number(t.amount || 0);
    if (t.kind === "purchase" && t.status === "completed") a.purchaseVolume30dNgn += Number(t.amount || 0);
    activity.set(t.user_id, a);
  }

  const resellers = userIds
    .map((id) => {
      const row = byUser.get(id);
      const prof = profById.get(id) || {};
      const act = activity.get(id) || { txCount30d: 0, volume30dNgn: 0, purchaseVolume30dNgn: 0 };
      return {
        userId: id,
        email: prof.email || "",
        fullName: prof.full_name || "",
        phone: prof.phone || "",
        joinedAt: prof.created_at || null,
        activeKeys: row.activeKeys,
        totalKeys: row.totalKeys,
        scopes: [...row.scopes],
        lastUsedAt: row.lastUsedAt,
        firstKeyAt: row.firstKeyAt,
        balanceNgn: balById.get(id) ?? 0,
        txCount30d: act.txCount30d,
        volume30dNgn: r2(act.volume30dNgn),
        purchaseVolume30dNgn: r2(act.purchaseVolume30dNgn),
      };
    })
    .sort((a, b) => b.purchaseVolume30dNgn - a.purchaseVolume30dNgn);

  return NextResponse.json({
    resellers,
    totals: {
      apiUsers: resellers.length,
      activeKeys: resellers.reduce((s, r) => s + r.activeKeys, 0),
      totalKeys: resellers.reduce((s, r) => s + r.totalKeys, 0),
      purchaseVolume30dNgn: r2(resellers.reduce((s, r) => s + r.purchaseVolume30dNgn, 0)),
    },
  });
}
