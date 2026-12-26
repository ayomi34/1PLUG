// GET    /api/admin/ip-whitelist — approved IPs (DB + legacy), protection
//        state, current detected IP, blocked-24h count. (super_admin/admin/support)
// POST   /api/admin/ip-whitelist {action:"add", ipAddress, label}
//        {action:"add-current", label}
//        {action:"emergency-add-current", label, reason} — audited break-glass
//        recovery: only reachable by a super_admin via break-glass (or when
//        already whitelisted); requires a reason, always audit-logged.
//        {action:"set-protection", enabled, reason} — enable needs the
//        caller's own IP approved; disable is super-admin only. (super_admin)
// PATCH  /api/admin/ip-whitelist {id, label?, isActive?} (super_admin)
// DELETE /api/admin/ip-whitelist {id} or ?id= (super_admin)
//
// Every mutation is audit-logged and guarded against self-lockout: while
// protection is ON, no change may leave the caller without an active
// approved entry matching their current IP.
import { NextResponse } from "next/server";
import { requireRole, type AdminCheck } from "@/lib/admin";
import { supabaseAdmin } from "@/lib/supabase";
import { getSecuritySettings, setRawSetting, writeAudit } from "@/lib/settings";
import {
  getIpWhitelist,
  findMatchingEntry,
  invalidateIpWhitelistCache,
  isProtectionEnabled,
  type IpWhitelistEntry,
} from "@/lib/admin-ip";
import { parseAllowEntry, normalizeIp } from "@/lib/ip-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type OkAuth = Extract<AdminCheck, { ok: true }>;

function err(auth: Extract<AdminCheck, { ok: false }>) {
  return NextResponse.json(
    { error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined },
    { status: auth.status }
  );
}

const cleanLabel = (v: any) => (typeof v === "string" ? v.trim().slice(0, 80) : "");

/** True when disabling/removing `removeId` would lock the caller out. */
function locksOutCaller(entries: IpWhitelistEntry[], removeId: string | null, enabled: boolean, myIp: string | null) {
  if (!enabled || !myIp) return false;
  const remaining = removeId ? entries.filter((e) => e.id !== removeId) : entries;
  return !findMatchingEntry(remaining, myIp);
}

async function insertEntry(
  auth: OkAuth,
  canonical: string,
  label: string,
  auditAction: string,
  auditDetails: Record<string, any> = {}
) {
  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const { data, error } = await admin
    .from("admin_ip_whitelist")
    .insert({ ip_address: canonical, label, is_active: true, created_by: auth.user.id })
    .select("id,ip_address,label,is_active,created_by,created_at,updated_at")
    .single();
  if (error) {
    if (/duplicate|unique/i.test(error.message)) {
      const existing = (await getIpWhitelist()).find((e) => e.ipAddress === canonical);
      return NextResponse.json(
        { ok: true, alreadyExists: true, entry: existing || null, message: "This IP is already approved" },
        { status: 200 }
      );
    }
    return NextResponse.json({ error: `Could not add IP: ${error.message}` }, { status: 502 });
  }
  invalidateIpWhitelistCache();
  await writeAudit(auth.email, auth.role, auditAction, canonical, { label, ...auditDetails });
  return NextResponse.json({
    ok: true,
    entry: {
      id: data.id,
      ipAddress: canonical,
      label: data.label || "",
      isActive: data.is_active !== false,
      createdBy: data.created_by || null,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      source: "db",
    },
  });
}

export async function GET(req: Request) {
  const auth = await requireRole(req, ["super_admin", "admin", "support"]);
  if (!auth.ok) return err(auth);
  const admin = supabaseAdmin();

  const url = new URL(req.url);
  const search = (url.searchParams.get("search") || "").trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get("page") || 1) || 1);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50) || 50));

  const all = await getIpWhitelist();
  const filtered = search
    ? all.filter((e) => e.ipAddress.toLowerCase().includes(search) || e.label.toLowerCase().includes(search))
    : all;
  const total = filtered.length;
  const entries = filtered.slice((page - 1) * limit, page * limit);

  let blocked24h = 0;
  if (admin) {
    try {
      const { count } = await admin
        .from("admin_ip_access_logs")
        .select("id", { count: "exact", head: true })
        .eq("access_status", "blocked")
        .gte("created_at", new Date(Date.now() - 24 * 3600_000).toISOString());
      blocked24h = count || 0;
    } catch { /* count is informational */ }
  }

  return NextResponse.json({
    me: { email: auth.email, role: auth.role },
    viaBreakGlass: !!auth.ipViaBreakGlass,
    myIp: auth.clientIp,
    protectionEnabled: await isProtectionEnabled(),
    entries,
    total,
    page,
    limit,
    counts: {
      active: all.filter((e) => e.isActive).length,
      disabled: all.filter((e) => !e.isActive).length,
      total: all.length,
    },
    blocked24h,
  });
}

export async function POST(req: Request) {
  const auth = await requireRole(req, ["super_admin"]);
  if (!auth.ok) return err(auth);
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const action = String(body.action || "add");
  const label = cleanLabel(body.label);

  if (action === "set-protection") {
    const enabled = body.enabled === true;
    const reason = cleanLabel(body.reason) || (enabled ? "Enabled from Security settings" : "Disabled from Security settings");
    if (enabled) {
      const entries = await getIpWhitelist();
      if (!findMatchingEntry(entries, auth.clientIp)) {
        return NextResponse.json(
          { error: "Your current IP is not approved yet — approve it first, then enable protection." },
          { status: 400 }
        );
      }
    }
    const current = await getSecuritySettings();
    const ok = await setRawSetting("security", { ipAllowlist: current.ipAllowlist, ipProtectionEnabled: enabled });
    if (!ok) return NextResponse.json({ error: "Could not save protection setting" }, { status: 502 });
    invalidateIpWhitelistCache();
    await writeAudit(auth.email, auth.role, enabled ? "ip_protection.enable" : "ip_protection.disable", "security", { reason, viaBreakGlass: !!auth.ipViaBreakGlass });
    return NextResponse.json({ ok: true, protectionEnabled: enabled });
  }

  if (action === "add-current" || action === "emergency-add-current") {
    const myIp = normalizeIp(auth.clientIp);
    if (!myIp) return NextResponse.json({ error: "Could not detect your current IP" }, { status: 400 });
    const emergency = action === "emergency-add-current";
    const reason = cleanLabel(body.reason);
    if (emergency) {
      if (reason.length < 8) {
        return NextResponse.json({ error: "Emergency recovery requires a reason (at least 8 characters) for the audit log" }, { status: 400 });
      }
      const entries = await getIpWhitelist();
      const already = findMatchingEntry(entries, myIp);
      if (!already && !auth.ipViaBreakGlass) {
        return NextResponse.json({ error: "Emergency recovery is only available to break-glass super admins" }, { status: 403 });
      }
    }
    const parsed = parseAllowEntry(myIp);
    if (!parsed) return NextResponse.json({ error: "Your current IP could not be validated" }, { status: 400 });
    return insertEntry(
      auth,
      parsed.canonical,
      label || (emergency ? "Emergency recovery" : "Current device"),
      emergency ? "ip_whitelist.emergency_recovery" : "ip_whitelist.add_current",
      { reason: reason || undefined }
    );
  }

  if (action === "add") {
    const parsed = parseAllowEntry(body.ipAddress);
    if (!parsed) {
      return NextResponse.json(
        { error: "Enter a valid IPv4/IPv6 address or CIDR range (e.g. 203.0.113.10, 2001:db8::1, 203.0.113.0/24)" },
        { status: 400 }
      );
    }
    if (parsed.prefix === 0) return NextResponse.json({ error: "Refusing an allow-everyone entry" }, { status: 400 });
    return insertEntry(auth, parsed.canonical, label, "ip_whitelist.add");
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}

export async function PATCH(req: Request) {
  const auth = await requireRole(req, ["super_admin"]);
  if (!auth.ok) return err(auth);
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const id = String(body.id || "");
  if (!id) return NextResponse.json({ error: "Entry id is required" }, { status: 400 });
  const entries = await getIpWhitelist();
  const entry = entries.find((e) => e.id === id);
  if (!entry) return NextResponse.json({ error: "Approved IP not found" }, { status: 404 });
  const enabled = await isProtectionEnabled();

  if (entry.source === "legacy") {
    if (body.label !== undefined && cleanLabel(body.label) !== entry.label) {
      return NextResponse.json({ error: "Legacy entries have no label — remove and re-add to set one" }, { status: 400 });
    }
    if (body.isActive === false) {
      if (locksOutCaller(entries, id, enabled, auth.clientIp)) {
        return NextResponse.json({ error: "That would lock you out — your current IP is only approved by this entry" }, { status: 400 });
      }
      const sec = await getSecuritySettings();
      await setRawSetting("security", {
        ipAllowlist: sec.ipAllowlist.filter((x) => parseAllowEntry(x)?.canonical !== entry.ipAddress),
        ipProtectionEnabled: sec.ipProtectionEnabled,
      });
      invalidateIpWhitelistCache();
      await writeAudit(auth.email, auth.role, "ip_whitelist.remove", entry.ipAddress, { legacy: true });
      return NextResponse.json({ ok: true, removed: true });
    }
    return NextResponse.json({ ok: true, entry });
  }

  const admin = supabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
  const patch: Record<string, any> = { updated_at: new Date().toISOString() };
  if (body.label !== undefined) patch.label = cleanLabel(body.label);
  if (typeof body.isActive === "boolean") patch.is_active = body.isActive;

  if (body.isActive === false && locksOutCaller(entries, id, enabled, auth.clientIp)) {
    return NextResponse.json({ error: "That would lock you out — your current IP is only approved by this entry" }, { status: 400 });
  }

  const { data, error } = await admin
    .from("admin_ip_whitelist")
    .update(patch)
    .eq("id", id)
    .select("id,ip_address,label,is_active,created_by,created_at,updated_at")
    .single();
  if (error) return NextResponse.json({ error: `Could not update entry: ${error.message}` }, { status: 502 });
  invalidateIpWhitelistCache();
  await writeAudit(auth.email, auth.role, "ip_whitelist.update", entry.ipAddress, {
    label: patch.label,
    isActive: patch.is_active,
  });
  return NextResponse.json({
    ok: true,
    entry: {
      id: data.id,
      ipAddress: entry.ipAddress,
      label: data.label || "",
      isActive: data.is_active !== false,
      createdBy: data.created_by || null,
      createdAt: data.created_at,
      updatedAt: data.updated_at,
      source: "db",
    },
  });
}

export async function DELETE(req: Request) {
  const auth = await requireRole(req, ["super_admin"]);
  if (!auth.ok) return err(auth);
  let id = new URL(req.url).searchParams.get("id") || "";
  if (!id) {
    try {
      const body = await req.json();
      id = String(body.id || "");
    } catch { /* query param only */ }
  }
  if (!id) return NextResponse.json({ error: "Entry id is required" }, { status: 400 });
  const entries = await getIpWhitelist();
  const entry = entries.find((e) => e.id === id);
  if (!entry) return NextResponse.json({ error: "Approved IP not found" }, { status: 404 });
  const enabled = await isProtectionEnabled();
  if (locksOutCaller(entries, id, enabled, auth.clientIp)) {
    return NextResponse.json({ error: "That would lock you out — your current IP is only approved by this entry" }, { status: 400 });
  }

  if (entry.source === "legacy") {
    const sec = await getSecuritySettings();
    await setRawSetting("security", {
      ipAllowlist: sec.ipAllowlist.filter((x) => parseAllowEntry(x)?.canonical !== entry.ipAddress),
      ipProtectionEnabled: sec.ipProtectionEnabled,
    });
  } else {
    const admin = supabaseAdmin();
    if (!admin) return NextResponse.json({ error: "Supabase not configured" }, { status: 503 });
    const { error } = await admin.from("admin_ip_whitelist").delete().eq("id", id);
    if (error) return NextResponse.json({ error: `Could not remove entry: ${error.message}` }, { status: 502 });
  }
  invalidateIpWhitelistCache();
  await writeAudit(auth.email, auth.role, "ip_whitelist.remove", entry.ipAddress, { legacy: entry.source === "legacy" });
  return NextResponse.json({ ok: true });
}
