// GET  /api/admin/email — Brevo SMTP health for Admin -> Email.
// POST /api/admin/email {action:"test", to} — send a branded test email.
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin";
import { writeAudit } from "@/lib/settings";
import { verifyEmailTransport, sendTestEmail } from "@/lib/email";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  const status = await verifyEmailTransport();
  return NextResponse.json({ ...status, meEmail: auth.email || "" });
}

export async function POST(req: Request) {
  const auth = await requireAdmin(req);
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  if (String(body.action || "") !== "test") {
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
