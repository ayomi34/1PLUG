// GET  /api/admin/verification — Verification Management stats + customers
//      (?status=&level=&search=&page=&limit=) with live KYC status.
//      (?userId=… returns that customer's verification audit history instead)
// POST /api/admin/verification {userId, action, level?, notes?}
//      actions: approve | reject | suspend | reinstate | set-level | set-notes
//
// Server-authoritative: verification fields live on public.profiles and can
// only be changed here (service role) or via the KYC decision flow — a DB
// trigger reverts any customer-side attempt. Every action is audit-logged.
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { writeAudit } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATUSES = ["unverified", "pending", "verified", "rejected", "suspended"] as const;
const LEVELS = ["none", "standard", "premium", "elite"] as const;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Level = (typeof LEVELS)[number];

function denied(auth: Extract<Awaited<ReturnType<typeof requireRole>>, { ok: false }>) {
  return NextResponse.json(
    { error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined },
    { status: auth.status }
  );
}

export async function GET(req: Request) {
  const auth = await requireRole(req, ["super_admin", "admin", "support"]);
  if (!auth.ok) return denied(auth);
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  const url = new URL(req.url);

  // ---- history mode -------------------------------------------------------
  const historyUserId = url.searchParams.get("userId") || "";
  if (historyUserId) {
    if (!UUID_RE.test(historyUserId)) return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
    const { data: prof } = await admin
      .from("profiles")
      .select("email")
      .eq("id", historyUserId)
      .maybeSingle();
    const targets = [historyUserId, prof?.email || ""].filter(Boolean);
    const { data: rows } = await admin
      .from("admin_audit_logs")
      .select("actor_email,actor_role,action,target,details,created_at")
      .in("target", targets)
      .like("action", "verification.%")
      .order("created_at", { ascending: false })
      .limit(100);
    return NextResponse.json({ history: rows || [] });
  }

  // ---- list mode ----------------------------------------------------------
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 25) || 25));
  const status = url.searchParams.get("status") || "";
  const level = url.searchParams.get("level") || "";
  const search = (url.searchParams.get("search") || "").trim().slice(0, 120);

  let query = admin
    .from("profiles")
    .select(
      "id,full_name,email,phone,created_at,verification_status,verification_level,verified_at,verified_by,verification_notes",
      { count: "exact" }
    )
    .order("created_at", { ascending: false });
  if ((STATUSES as readonly string[]).includes(status)) query = query.eq("verification_status", status);
  if ((LEVELS as readonly string[]).includes(level)) query = query.eq("verification_level", level);
  if (search) {
    const term = search.replace(/[^a-zA-Z0-9 _@.:+-]/g, "");
    if (term) query = query.or(`email.ilike.%${term}%,full_name.ilike.%${term}%`);
  }
  const from = (page - 1) * limit;
  const { data, count, error } = await query.range(from, from + limit - 1);
  if (error) return NextResponse.json({ error: `Could not load customers: ${error.message}` }, { status: 502 });

  const rows = data || [];
  const kycById = new Map<string, string>();
  if (rows.length) {
    const { data: kycs } = await admin
      .from("kyc_verifications")
      .select("user_id,status")
      .in("user_id", rows.map((r: any) => r.id));
    for (const k of kycs || []) kycById.set(k.user_id, k.status);
  }

  // ---- stats (exact counts, independent of filters) -----------------------
  const countWhere = async (build: (q: any) => any) => {
    const { count } = await build(
      admin.from("profiles").select("id", { count: "exact", head: true })
    );
    return count || 0;
  };
  const [totalVerified, pending, premium, elite, rejected] = await Promise.all([
    countWhere((q) => q.eq("verification_status", "verified")),
    countWhere((q) => q.eq("verification_status", "pending")),
    countWhere((q) => q.eq("verification_status", "verified").eq("verification_level", "premium")),
    countWhere((q) => q.eq("verification_status", "verified").eq("verification_level", "elite")),
    countWhere((q) => q.eq("verification_status", "rejected")),
  ]);

  return NextResponse.json({
    me: { email: auth.email, role: auth.role },
    stats: { totalVerified, pending, premium, elite, rejected },
    customers: rows.map((r: any) => ({
      id: r.id,
      fullName: r.full_name || "",
      email: r.email || "",
      phone: r.phone || "",
      createdAt: r.created_at,
      verificationStatus: r.verification_status || "unverified",
      verificationLevel: r.verification_level || "none",
      verifiedAt: r.verified_at || null,
      verifiedBy: r.verified_by || null,
      verificationNotes: r.verification_notes || "",
      kycStatus: kycById.get(r.id) || null,
    })),
    total: count || 0,
    page,
    limit,
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(req, ["super_admin", "admin"]);
  if (!auth.ok) return denied(auth);
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const userId = String(body.userId || "");
  if (!UUID_RE.test(userId)) return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
  const action = String(body.action || "");
  const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 500) : undefined;
  const requestedLevel = String(body.level || "") as Level;

  const { data: prof, error: profErr } = await admin
    .from("profiles")
    .select("id,email,verification_status,verification_level,verified_at,verified_by")
    .eq("id", userId)
    .maybeSingle();
  if (profErr) return NextResponse.json({ error: profErr.message }, { status: 502 });
  if (!prof) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

  const from = { status: prof.verification_status, level: prof.verification_level };
  const patch: Record<string, any> = {};
  let auditAction = "";

  switch (action) {
    case "approve":
    case "reinstate": {
      let level: Level = (LEVELS.includes(prof.verification_level) ? prof.verification_level : "none") as Level;
      if (requestedLevel) {
        if (!LEVELS.includes(requestedLevel) || requestedLevel === "none") {
          return NextResponse.json({ error: "Choose a level to approve at: standard, premium or elite" }, { status: 400 });
        }
        level = requestedLevel;
      } else if (level === "none") {
        level = "standard";
      }
      patch.verification_status = "verified";
      patch.verification_level = level;
      // Keep the original approval date when reinstating an already-verified badge.
      patch.verified_at = prof.verified_at || new Date().toISOString();
      patch.verified_by = prof.verified_by || auth.user.id;
      auditAction = action === "approve" ? "verification.approve" : "verification.reinstate";
      break;
    }
    case "reject":
      patch.verification_status = "rejected";
      auditAction = "verification.reject";
      break;
    case "suspend":
      patch.verification_status = "suspended";
      auditAction = "verification.suspend";
      break;
    case "set-level": {
      if (!LEVELS.includes(requestedLevel)) {
        return NextResponse.json({ error: "Level must be none, standard, premium or elite" }, { status: 400 });
      }
      patch.verification_level = requestedLevel;
      auditAction = "verification.set_level";
      break;
    }
    case "set-notes": {
      if (notes === undefined) return NextResponse.json({ error: "Notes are required" }, { status: 400 });
      patch.verification_notes = notes;
      auditAction = "verification.set_notes";
      break;
    }
    default:
      return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  if (notes !== undefined && action !== "set-notes") patch.verification_notes = notes;

  const { data: updated, error } = await admin
    .from("profiles")
    .update(patch)
    .eq("id", userId)
    .select("id,email,verification_status,verification_level,verified_at,verified_by,verification_notes")
    .single();
  if (error) return NextResponse.json({ error: `Could not save verification: ${error.message}` }, { status: 502 });

  await writeAudit(auth.email, auth.role, auditAction, prof.email || userId, {
    userId,
    from,
    to: { status: updated.verification_status, level: updated.verification_level },
    ...(notes !== undefined ? { notes } : {}),
  });

  return NextResponse.json({
    ok: true,
    customer: {
      id: updated.id,
      email: updated.email || "",
      verificationStatus: updated.verification_status,
      verificationLevel: updated.verification_level,
      verifiedAt: updated.verified_at || null,
      verifiedBy: updated.verified_by || null,
      verificationNotes: updated.verification_notes || "",
    },
  });
}
