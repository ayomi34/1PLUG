// GET /api/admin/ip-whitelist/logs — audited admin-route access attempts
// (allowed + blocked) with status filter, search and pagination.
// (super_admin / admin / support — read-only)
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { normalizeIp } from "@/lib/ip-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireRole(req, ["super_admin", "admin", "support"]);
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined },
      { status: auth.status }
    );
  }
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const url = new URL(req.url);
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25) || 25));
  const status = url.searchParams.get("status") || "";
  const search = (url.searchParams.get("search") || "").trim().slice(0, 100);

  let query = admin
    .from("admin_ip_access_logs")
    .select("id,ip_address,user_id,route,access_status,reason,user_agent,created_at", { count: "exact" })
    .order("created_at", { ascending: false });

  if (status === "allowed" || status === "blocked") query = query.eq("access_status", status);
  if (search) {
    const ip = normalizeIp(search);
    if (ip) {
      query = query.eq("ip_address", ip);
    } else {
      // Sanitise for PostgREST or() grammar: keep it a plain substring match.
      const term = search.replace(/[^a-zA-Z0-9 _.:/-]/g, "");
      if (term) query = query.or(`route.ilike.%${term}%,reason.ilike.%${term}%,user_agent.ilike.%${term}%`);
    }
  }
  const from = (page - 1) * limit;
  const { data, count, error } = await query.range(from, from + limit - 1);
  if (error) return NextResponse.json({ error: `Could not read access logs: ${error.message}` }, { status: 502 });

  // Resolve user ids → emails for display (best-effort).
  const emailById = new Map<string, string>();
  try {
    const { data: users } = await admin.auth.admin.listUsers({ page: 1, perPage: 500 });
    for (const u of users?.users || []) if (u.email) emailById.set(u.id, u.email);
  } catch { /* emails fall back to short ids */ }

  const logs = (data || []).map((r: any) => ({
    id: r.id,
    ipAddress: r.ip_address || null,
    userId: r.user_id || null,
    userEmail: r.user_id ? emailById.get(r.user_id) || null : null,
    route: r.route,
    status: r.access_status,
    reason: r.reason,
    userAgent: r.user_agent || null,
    createdAt: r.created_at,
  }));

  return NextResponse.json({ logs, total: count || 0, page, limit });
}
