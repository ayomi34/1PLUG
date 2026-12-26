// Server-side transactional email via Brevo SMTP (same sender Supabase uses
// for confirmation/reset mail). Used for wallet-deposit receipts: whenever a
// Paystack or PalmPay deposit credits a wallet, the user gets an email with
// the amount, new balance, source and reference.
//
// Layout mirrors the professional fintech receipt style: light-green header
// band with logo, centered icon + heading, transaction details, a details
// table, and a dark-green branded footer.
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

  const SITE = siteUrl();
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
  const greeting = firstName ? `Hello ${esc(firstName)},` : "Hello,";
  const subject = `${amount} deposit successful — your OnePlug wallet was credited`;

  const detailLine = (label: string, value: string) =>
    `<p style="margin:0;font-size:13.5px;line-height:1.95;color:#10241a;font-weight:600;text-align:left;">${label}: ${value}</p>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#edf2ef;font-family:Arial,Helvetica,sans-serif;-webkit-text-size-adjust:100%;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">Your deposit of ${esc(amount)} was received and your OnePlug wallet has been credited.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#edf2ef;">
<tr><td align="center" style="padding:28px 10px 34px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;">
<tr><td style="background:#d9f0e2;padding:20px 26px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td align="left" valign="middle"><img src="${SITE}/branding/logo-green.png" width="150" alt="OnePlug" style="display:block;border:0;outline:none;"></td>
<td align="right" valign="middle"><a href="${SITE}/dashboard" style="display:inline-block;background:#0e9f6e;color:#ffffff;text-decoration:none;font-size:13px;font-weight:700;padding:10px 20px;border-radius:6px;">Open wallet</a></td>
</tr></table>
</td></tr>
<tr><td align="center" style="padding:38px 42px 6px;">
<img src="${SITE}/email/icon-naira.png" width="72" height="72" alt="" style="display:block;border:0;outline:none;">
<h1 style="margin:20px 0 12px;font-size:25px;line-height:1.3;font-weight:600;color:#10241a;">Thank You for Your Deposit!</h1>
<p style="margin:0;font-size:14.5px;line-height:1.65;color:#435359;">${greeting} Your deposit has been received and your <b>OnePlug</b> wallet credited successfully.</p>
</td></tr>
<tr><td align="left" style="padding:24px 42px 0;">
<p style="margin:0 0 8px;font-size:16.5px;font-weight:600;color:#10241a;text-align:left;">Transaction Details</p>
${detailLine("Transaction Amount", esc(amount))}
${detailLine("Transaction Date", esc(dateStr))}
${detailLine("Transaction ID", "#" + esc(p.reference))}
${balance ? detailLine("New Wallet Balance", esc(balance)) : ""}
</td></tr>
<tr><td style="padding:26px 42px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="background:#d9f0e2;border-radius:8px;padding:13px 18px;font-size:16px;font-weight:700;color:#0a3524;">Deposit Details</td></tr></table>
</td></tr>
<tr><td style="padding:14px 42px 0;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
<tr><td style="padding:8px 6px;font-size:12.5px;font-weight:700;color:#10241a;">Item Description</td>
<td align="center" style="padding:8px 6px;font-size:12.5px;font-weight:700;color:#10241a;">Quantity</td>
<td align="right" style="padding:8px 6px;font-size:12.5px;font-weight:700;color:#10241a;">Price</td>
<td align="right" style="padding:8px 6px;font-size:12.5px;font-weight:700;color:#10241a;">Total Price</td></tr>
<tr><td style="padding:8px 6px;font-size:13px;color:#435359;">${esc(p.source)}</td>
<td align="center" style="padding:8px 6px;font-size:13px;color:#435359;">1</td>
<td align="right" style="padding:8px 6px;font-size:13px;color:#435359;">${esc(amount)}</td>
<td align="right" style="padding:8px 6px;font-size:13px;color:#435359;">${esc(amount)}</td></tr>
<tr><td style="padding:10px 6px 2px;font-size:13.5px;font-weight:700;color:#10241a;">Total Credited</td>
<td></td><td></td>
<td align="right" style="padding:10px 6px 2px;font-size:13.5px;font-weight:700;color:#10241a;">${esc(amount)}</td></tr>
</table>
</td></tr>
<tr><td align="center" style="padding:24px 46px 0;">
<p style="margin:0;font-size:12.5px;line-height:1.65;color:#7d99a5;">Please save this email for your records. If you didn&rsquo;t make this deposit, contact support immediately.</p>
</td></tr>
<tr><td align="center" style="padding:22px 42px 36px;">
<a href="${SITE}/dashboard" style="display:inline-block;background:#0e9f6e;color:#ffffff;text-decoration:none;font-size:15px;font-weight:700;padding:13px 34px;border-radius:8px;">View My Wallet</a>
</td></tr>
<tr><td align="center" style="background:#0a3524;padding:30px 24px 28px;">
<img src="${SITE}/branding/logo-email-white-v2.png" width="142" alt="OnePlug" style="display:block;border:0;outline:none;margin:0 auto;">
<p style="margin:18px 0 0;font-size:12.5px;line-height:1.6;">
<a href="${SITE}/privacy" style="color:#bfe3cf;text-decoration:none;">Privacy Policy</a>
<span style="color:#5f8571;">&nbsp;&middot;&nbsp;</span>
<a href="${SITE}/terms" style="color:#bfe3cf;text-decoration:none;">Terms &amp; Conditions</a>
<span style="color:#5f8571;">&nbsp;&middot;&nbsp;</span>
<a href="${SITE}/faq" style="color:#bfe3cf;text-decoration:none;">Contact Us</a>
</p>
<p style="margin:14px 0 0;font-size:11.5px;line-height:1.6;color:#7fa08d;">Airtime, Data &amp; Bill Payments &mdash; delivered in seconds.<br>&copy; 2026 OnePlug. All rights reserved.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;

  const text = [
    `Thank You for Your Deposit!`,
    ``,
    `${firstName ? `Hello ${firstName}` : "Hello"},`,
    `Your deposit has been received and your OnePlug wallet credited successfully.`,
    ``,
    `Transaction Details`,
    `Transaction Amount: ${amount}`,
    `Transaction Date: ${dateStr}`,
    `Transaction ID: #${p.reference}`,
    ...(balance ? [`New Wallet Balance: ${balance}`] : []),
    ``,
    `Deposit Details`,
    `${p.source} x1 — ${amount}`,
    `Total Credited: ${amount}`,
    ``,
    `Please save this email for your records. If you didn't make this deposit, contact support immediately.`,
    ``,
    `View your wallet: ${SITE}/dashboard`,
    ``,
    `— OnePlug`,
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

export interface EmailTransportStatus {
  configured: boolean;
  ok: boolean;
  error?: string;
  from: string;
  host: string;
}

/** Brevo SMTP health check for Admin -> Email (never throws). */
export async function verifyEmailTransport(): Promise<EmailTransportStatus> {
  const base: EmailTransportStatus = {
    configured: !!(process.env.BREVO_SMTP_HOST && process.env.BREVO_SMTP_USER && process.env.BREVO_SMTP_PASS),
    ok: false,
    from: fromAddress(),
    host: process.env.BREVO_SMTP_HOST || "",
  };
  const tx = getTransporter();
  if (!tx) return { ...base, error: "Brevo SMTP env vars are not configured (BREVO_SMTP_HOST/USER/PASS)." };
  try {
    await tx.verify();
    return { ...base, ok: true };
  } catch (e: any) {
    return { ...base, error: String(e?.message || e).slice(0, 300) };
  }
}

/** Branded test email for Admin -> Email ("Send test email"). */
export async function sendTestEmail(to: string): Promise<boolean> {
  const addr = (to || "").trim();
  if (!addr.includes("@")) return false;
  const tx = getTransporter();
  if (!tx) return false;
  const SITE = siteUrl();
  const when = new Intl.DateTimeFormat("en-NG", {
    timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric",
    hour: "numeric", minute: "2-digit",
  }).format(new Date());
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#edf2ef;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#edf2ef;">
<tr><td align="center" style="padding:28px 10px 34px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;">
<tr><td style="background:#d9f0e2;padding:20px 26px;">
<img src="${SITE}/branding/logo-green.png" width="150" alt="OnePlug" style="display:block;border:0;outline:none;">
</td></tr>
<tr><td align="center" style="padding:38px 42px 36px;">
<img src="${SITE}/email/icon-check.png" width="72" height="72" alt="" style="display:block;border:0;outline:none;">
<h1 style="margin:20px 0 12px;font-size:25px;font-weight:600;color:#10241a;">Email test successful</h1>
<p style="margin:0;font-size:14.5px;line-height:1.65;color:#435359;">Your OnePlug email settings are working.<br>Sent ${when} (Africa/Lagos).</p>
</td></tr>
<tr><td align="center" style="background:#0a3524;padding:30px 24px 28px;">
<img src="${SITE}/branding/logo-email-white-v2.png" width="142" alt="OnePlug" style="display:block;border:0;outline:none;margin:0 auto;">
<p style="margin:14px 0 0;font-size:11.5px;line-height:1.6;color:#7fa08d;">Airtime, Data &amp; Bill Payments &mdash; delivered in seconds.<br>&copy; 2026 OnePlug. All rights reserved.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  try {
    const info = await tx.sendMail({
      from: fromAddress(), to: addr,
      subject: "OnePlug email test — your settings are working",
      text: `Email test successful. Your OnePlug email settings are working. Sent ${when} (Africa/Lagos).`,
      html,
    });
    console.log(`[email] test email sent to ${addr} messageId=${info.messageId}`);
    return true;
  } catch (e: any) {
    console.error(`[email] test email failed for ${addr}:`, e?.message || e);
    return false;
  }
}

export interface CustomEmailParams {
  to: string;
  subject: string;
  /** Plain-text message body (paragraphs separated by blank lines). */
  message: string;
}

/** Admin-composed email (Admin -> Email -> Send email), branded OnePlug style. */
export async function sendCustomEmail(p: CustomEmailParams): Promise<boolean> {
  const to = (p.to || "").trim();
  if (!to.includes("@")) return false;
  const tx = getTransporter();
  if (!tx) return false;
  const SITE = siteUrl();
  const subject = (p.subject || "").replace(/[\r\n]+/g, " ").trim().slice(0, 150) || "A message from OnePlug";
  const paras = (p.message || "").split(/\n{2,}/).map((x) => x.trim()).filter(Boolean);
  const bodyHtml = paras
    .map((para) => `<p style="margin:0 0 14px;font-size:14.5px;line-height:1.65;color:#435359;">${esc(para).replaceAll("\n", "<br>")}</p>`)
    .join("");
  const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"></head>
<body style="margin:0;padding:0;background:#edf2ef;font-family:Arial,Helvetica,sans-serif;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#edf2ef;">
<tr><td align="center" style="padding:28px 10px 34px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;">
<tr><td style="background:#d9f0e2;padding:20px 26px;">
<img src="${SITE}/branding/logo-green.png" width="150" alt="OnePlug" style="display:block;border:0;outline:none;">
</td></tr>
<tr><td style="padding:38px 42px 30px;">
<img src="${SITE}/email/icon-mail.png" width="72" height="72" alt="" style="display:block;border:0;outline:none;margin:0 auto;">
<h1 style="margin:20px 0 18px;font-size:24px;line-height:1.3;font-weight:600;color:#10241a;text-align:center;">${esc(subject)}</h1>
<div>${bodyHtml}</div>
</td></tr>
<tr><td align="center" style="background:#0a3524;padding:30px 24px 28px;">
<img src="${SITE}/branding/logo-email-white-v2.png" width="142" alt="OnePlug" style="display:block;border:0;outline:none;margin:0 auto;">
<p style="margin:14px 0 0;font-size:11.5px;line-height:1.6;color:#7fa08d;">Airtime, Data &amp; Bill Payments &mdash; delivered in seconds.<br>&copy; 2026 OnePlug. All rights reserved.</p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  try {
    const info = await tx.sendMail({
      from: fromAddress(), to, subject,
      text: `${(p.message || "").trim()}\n\n— OnePlug`,
      html,
    });
    console.log(`[email] custom admin email sent to ${to} (${subject}) messageId=${info.messageId}`);
    return true;
  } catch (e: any) {
    console.error(`[email] custom admin email failed for ${to}:`, e?.message || e);
    return false;
  }
}
