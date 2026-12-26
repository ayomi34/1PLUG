// GET  /api/admin/email-templates — live Supabase Auth email templates
//      (super_admin only; requires SUPABASE_MANAGEMENT_TOKEN server env).
// POST /api/admin/email-templates {key, subject, content} — apply one
//      template via the Supabase Management API (audited).
// The token never leaves the server; the panel only sees template data.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { writeAudit } from "@/lib/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TEMPLATES: Record<string, { name: string; contentField: string; subjectField: string }> = {
  "confirmation": { name: "Confirmation", contentField: "mailer_templates_confirmation_content", subjectField: "mailer_subjects_confirmation" },
  "recovery": { name: "Password reset", contentField: "mailer_templates_recovery_content", subjectField: "mailer_subjects_recovery" },
  "magic-link": { name: "Sign-in code", contentField: "mailer_templates_magic_link_content", subjectField: "mailer_subjects_magic_link" },
  "invite": { name: "Invitation", contentField: "mailer_templates_invite_content", subjectField: "mailer_subjects_invite" },
  "email-change": { name: "Email change", contentField: "mailer_templates_email_change_content", subjectField: "mailer_subjects_email_change" },
  "reauthentication": { name: "Verification", contentField: "mailer_templates_reauthentication_content", subjectField: "mailer_subjects_reauthentication" },
  "password-changed": { name: "Password changed notice", contentField: "mailer_templates_password_changed_notification_content", subjectField: "mailer_subjects_password_changed_notification" },
  "email-changed": { name: "Email changed notice", contentField: "mailer_templates_email_changed_notification_content", subjectField: "mailer_subjects_email_changed_notification" },
};

function mgmtToken(): string {
  return (process.env.SUPABASE_MANAGEMENT_TOKEN || "").trim();
}

function projectRef(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "").hostname.split(".")[0] || "";
  } catch {
    return "";
  }
}

async function mgmtFetch(path: string, init?: RequestInit) {
  return fetch(`https://api.supabase.com/v1/projects/${projectRef()}/config/auth${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${mgmtToken()}`, "Content-Type": "application/json", ...(init?.headers || {}) },
  });
}

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  if (auth.role !== "super_admin") {
    return NextResponse.json({ enabled: false, superAdminOnly: true });
  }
  if (!mgmtToken() || !projectRef()) {
    return NextResponse.json({ enabled: false });
  }
  const res = await mgmtFetch("").catch(() => null);
  if (!res || !res.ok) {
    return NextResponse.json({
      enabled: true,
      error: `Supabase rejected the management token (HTTP ${res?.status ?? "network error"}). Check SUPABASE_MANAGEMENT_TOKEN.`,
    });
  }
  const cfg: any = await res.json().catch(() => ({}));
  const templates = Object.entries(TEMPLATES).map(([key, t]) => ({
    key,
    name: t.name,
    subject: String(cfg[t.subjectField] || ""),
    content: String(cfg[t.contentField] || ""),
  }));
  return NextResponse.json({ enabled: true, templates });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  if (auth.role !== "super_admin") {
    return NextResponse.json({ error: "Only a Super Admin can edit email templates" }, { status: 403 });
  }
  if (!mgmtToken() || !projectRef()) {
    return NextResponse.json({ error: "SUPABASE_MANAGEMENT_TOKEN is not configured on the server" }, { status: 400 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const key = String(body.key || "");
  const tpl = TEMPLATES[key];
  if (!tpl) return NextResponse.json({ error: "Unknown template" }, { status: 400 });
  const subject = String(body.subject || "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  const content = String(body.content || "");
  if (!subject) return NextResponse.json({ error: "Subject is required" }, { status: 400 });
  if (content.length < 100 || content.length > 60000) {
    return NextResponse.json({ error: "Template HTML must be between 100 and 60,000 characters" }, { status: 400 });
  }
  const res = await mgmtFetch("", {
    method: "PATCH",
    body: JSON.stringify({ [tpl.contentField]: content, [tpl.subjectField]: subject }),
  }).catch(() => null);
  if (!res || !res.ok) {
    let msg = `Supabase rejected the update (HTTP ${res?.status ?? "network error"})`;
    if (res) {
      const t = await res.text().catch(() => "");
      try { msg = JSON.parse(t)?.message || msg; } catch { /* keep default */ }
    }
    return NextResponse.json({ error: msg }, { status: 502 });
  }
  await writeAudit(auth.email, auth.role, "email.template_update", key, { subject });
  return NextResponse.json({ ok: true, key });
}
