// GET /api/admin/blocked-signups — disposable-email signup blocks
// reported by the signup form (Admin -> Security & Admins).
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const since24h = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const [{ data: rows }, { count: total }, { count: last24h }] = await Promise.all([
    admin
      .from("blocked_signup_attempts")
      .select("id,email,domain,source,created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    admin.from("blocked_signup_attempts").select("id", { count: "exact", head: true }),
    admin
      .from("blocked_signup_attempts")
      .select("id", { count: "exact", head: true })
      .gte("created_at", since24h),
  ]);

  // Top blocked domains from the most recent 500 attempts.
  const { data: recent } = await admin
    .from("blocked_signup_attempts")
    .select("domain")
    .order("created_at", { ascending: false })
    .limit(500);
  const counts = new Map<string, number>();
  for (const r of recent || []) {
    const d = String((r as any).domain || "") || "(unknown)";
    counts.set(d, (counts.get(d) || 0) + 1);
  }
  const topDomains = [...counts.entries()]
    .map(([domain, count]) => ({ domain, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);

  return NextResponse.json({ attempts: rows || [], total: total || 0, last24h: last24h || 0, topDomains });
}
