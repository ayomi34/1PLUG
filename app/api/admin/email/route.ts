// GET  /api/admin/email — Brevo SMTP health for Admin -> Email.
// POST /api/admin/email {action:"test", to} — send a branded test email.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { writeAudit } from "@/lib/settings";
import { verifyEmailTransport, sendTestEmail, sendCustomEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  const status = await verifyEmailTransport();
  return NextResponse.json({ ...status, meEmail: auth.email || "" });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error, ip: auth.ip ?? undefined, referenceId: auth.referenceId ?? undefined }, { status: auth.status });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const action = String(body.action || "");
  if (action === "send_custom") {
    if (!["super_admin", "admin", "support"].includes(auth.role)) {
      return NextResponse.json({ error: "Insufficient permissions to send email" }, { status: 403 });
    }
    const to = String(body.to || "").trim();
    const subject = String(body.subject || "").replace(/[\r\n]+/g, " ").trim().slice(0, 150);
    const message = String(body.message || "").trim().slice(0, 5000);
    if (!to.includes("@") || to.length > 200) {
      return NextResponse.json({ error: "Enter a valid recipient email address" }, { status: 400 });
    }
    if (!subject) return NextResponse.json({ error: "Enter a subject" }, { status: 400 });
    if (!message) return NextResponse.json({ error: "Enter your message" }, { status: 400 });
    const sent = await sendCustomEmail({ to, subject, message });
    if (!sent) {
      return NextResponse.json({ error: "Email send failed — check the Brevo SMTP status above" }, { status: 502 });
    }
    await writeAudit(auth.email, auth.role, "email.custom_send", to, { subject });
    return NextResponse.json({ ok: true, to });
  }
  if (action !== "test") {
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  }
  const to = String(body.to || "").trim();
  if (!to.includes("@") || to.length > 200) {
    return NextResponse.json({ error: "Enter a valid recipient email address" }, { status: 400 });
  }
  const sent = await sendTestEmail(to);
  if (!sent) {
    return NextResponse.json({ error: "Test email failed — check Brevo SMTP settings (Admin -> Email shows the connection error)" }, { status: 502 });
  }
  await writeAudit(auth.email, auth.role, "email.test", to, {});
  return NextResponse.json({ ok: true, to });
}
