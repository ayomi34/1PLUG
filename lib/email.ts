// Server-side transactional email via Brevo SMTP (same sender Supabase uses
// for confirmation/reset mail). Used for wallet-deposit receipts: whenever a
// Paystack or PalmPay deposit credits a wallet, the user gets an email with
// the amount, new balance, source and reference.
//
// Sending is best-effort by design — a mail failure must never fail (or
// delay past provider retry windows) a wallet credit. Callers await this so
// serverless doesn't freeze the function before the send lands, but every
// error is caught, logged and reported as `false`.

import nodemailer, { type Transporter } from "nodemailer";
import { formatNgn, SITE_NAME } from "./site";

export interface DepositEmailParams {
  to: string;
  name?: string;
  amountNaira: number;
  balanceNaira?: number | null;
  reference: string;
  /** Human-readable funding source, e.g. "Paystack wallet funding". */
  source: string;
  date?: Date;
}

function esc(s: string): string {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  const host = process.env.BREVO_SMTP_HOST;
  const user = process.env.BREVO_SMTP_USER;
  const pass = process.env.BREVO_SMTP_PASS;
  if (!host || !user || !pass) {
    console.warn("[email] Brevo SMTP env incomplete (BREVO_SMTP_HOST/USER/PASS) — deposit email skipped");
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host,
      port: Number(process.env.BREVO_SMTP_PORT || 587),
      secure: Number(process.env.BREVO_SMTP_PORT || 587) === 465,
      auth: { user, pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
}

function fromAddress(): string {
  // BREVO_FROM_EMAIL / EMAIL_FROM override when a custom (DKIM-authenticated)
  // domain is connected later. The fallback is the sender currently verified
  // in Brevo and configured in Supabase Auth SMTP.
  const email =
    process.env.BREVO_FROM_EMAIL || process.env.EMAIL_FROM || "akinolaayomide311@gmail.com";
  const name = process.env.BREVO_FROM_NAME || process.env.EMAIL_FROM_NAME || SITE_NAME;
  return `${name} <${email}>`;
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "https://1plug.vercel.app").replace(/\/$/, "");
}

export async function sendDepositEmail(p: DepositEmailParams): Promise<boolean> {
  const to = (p.to || "").trim();
  if (!to || !to.includes("@")) return false;
  const tx = getTransporter();
  if (!tx) return false;

  const when = p.date || new Date();
  const dateStr = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(when);
  const amount = formatNgn(p.amountNaira);
  const balance = p.balanceNaira != null && Number.isFinite(p.balanceNaira) ? formatNgn(p.balanceNaira) : null;
  const firstName = (p.name || "").trim().split(/\s+/)[0];
  const greeting = firstName ? `Hi ${esc(firstName)},` : "Hello,";
  const subject = `${amount} deposit successful — your 1PLUG wallet was credited`;

  const rows: Array<[string, string]> = [
    ["Amount deposited", amount],
    ...(balance ? [["New wallet balance", balance] as [string, string]] : []),
    ["Source", esc(p.source)],
    ["Reference", esc(p.reference)],
    ["Date", esc(dateStr)],
  ];
  const rowsHtml = rows
    .map(
      ([k, v]) =>
        `<tr><td style="padding:10px 16px;color:#5b6b62;font-size:13px;border-bottom:1px solid #eef3f0;">${k}</td><td style="padding:10px 16px;color:#10241a;font-size:14px;font-weight:600;text-align:right;border-bottom:1px solid #eef3f0;">${v}</td></tr>`
    )
    .join("");

  const html = `<!doctype html>
<html><body style="margin:0;padding:0;background:#f4f8f5;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f8f5;padding:24px 12px;">
<tr><td align="center">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #e3efe7;border-top:4px solid #0e9f6e;">
<tr><td align="center" style="padding:30px 24px 4px;">
<img src="https://1plug.vercel.app/branding/logo-green.png" width="158" alt="1PLUG" style="display:block;border:0;">
</td></tr>
<tr><td align="center" style="padding:10px 24px 0;">
<span style="display:inline-block;height:3px;width:44px;background:#0e9f6e;border-radius:99px;font-size:0;line-height:0;">&nbsp;</span>
<div style="color:#0a7a4d;font-size:12px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;margin-top:10px;">Wallet deposit receipt</div>
</td></tr>
<tr><td style="padding:24px;">
<p style="margin:0 0 6px;color:#10241a;font-size:15px;">${greeting}</p>
<p style="margin:0 0 18px;color:#435359;font-size:14px;line-height:1.55;">Your deposit of <b style="color:#10241a;">${amount}</b> has been received and your 1PLUG wallet has been credited successfully.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7fbf8;border:1px solid #e3efe7;border-radius:12px;">${rowsHtml}</table>
<p style="margin:18px 0 20px;color:#5b6b62;font-size:12.5px;line-height:1.55;">You can spend this balance on airtime, data, cable TV, electricity and more. If you did not make this deposit, please contact 1PLUG support right away and quote the reference above.</p>
<a href="${siteUrl()}/dashboard" style="display:block;text-align:center;background:#0e9f6e;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:13px 20px;border-radius:10px;">Open my wallet</a>
</td></tr>
<tr><td style="padding:16px 24px;background:#f7fbf8;border-top:1px solid #eef3f0;color:#7d99a5;font-size:12px;line-height:1.5;">1PLUG · Airtime, Data &amp; Bill Payments<br>This is an automatic receipt for your deposit. Please do not reply to this email.</td></tr>
</table>
</td></tr>
</table>
</body></html>`;

  const text = [
    `${firstName ? `Hi ${firstName}` : "Hello"},`,
    ``,
    `Your deposit of ${amount} has been received and your 1PLUG wallet has been credited successfully.`,
    ``,
    `Amount deposited: ${amount}`,
    ...(balance ? [`New wallet balance: ${balance}`] : []),
    `Source: ${p.source}`,
    `Reference: ${p.reference}`,
    `Date: ${dateStr}`,
    ``,
    `Open your wallet: ${siteUrl()}/dashboard`,
    ``,
    `If you did not make this deposit, please contact 1PLUG support right away and quote the reference above.`,
    ``,
    `— 1PLUG`,
  ].join("\n");

  try {
    const info = await tx.sendMail({ from: fromAddress(), to, subject, text, html });
    console.log(`[email] deposit receipt sent to ${to} (${p.reference}) messageId=${info.messageId}`);
    return true;
  } catch (e: any) {
    console.error(`[email] deposit receipt failed for ${p.reference}:`, e?.message || e);
    return false;
  }
}
