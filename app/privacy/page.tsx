import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site";
import { getWebsitePublished } from "@/lib/settings";

export const revalidate = 60;

export const metadata: Metadata = { title: `Privacy Policy — ${SITE_NAME}` };

const SECTIONS: { title: string; body: string }[] = [
  {
    title: "1. Information we collect",
    body: `When you register we collect your name, email address, phone number and the password (stored securely by our auth provider, Supabase). When you use the wallet we record your transactions — amounts, references, recipients (e.g. phone numbers, meter numbers) and their status.`,
  },
  {
    title: "2. How we use it",
    body: "Your information is used to operate your account and wallet, deliver your purchases, prevent fraud, and provide customer support. Your phone number is used for account delivery/recipient purposes as entered during a purchase.",
  },
  {
    title: "3. Sharing",
    body: `We share only what is necessary with the providers that fulfil your orders: VTPass receives the transaction details needed to deliver airtime, data, cable, electricity or an exam PIN, and Paystack processes wallet funding payments. We never sell your personal information.`,
  },
  {
    title: "4. Storage & security",
    body: "Accounts and wallet records are stored on Supabase. Passwords are hashed by the auth provider and API/payment secrets are kept server-side only. Access to wallet functions is protected per-user, so you can only ever see your own balance and history.",
  },
  {
    title: "5. Your rights",
    body: "You may ask us to show, correct or delete your account information by contacting us through the site. Transaction records may be retained where required for accounting and fraud-prevention purposes.",
  },
  {
    title: "6. Changes",
    body: "If this policy changes materially we will update this page and note the new date above. Continued use of the site after an update means you accept the revised policy.",
  },
];

export default async function PrivacyPage() {
  const pub = await getWebsitePublished();
  const custom = (pub.legal?.privacyText || "").trim();
  const ACTIVE = custom
    ? custom.split(/\n{2,}/).filter(Boolean).map((t) => ({ title: "", body: t }))
    : SECTIONS;
  return (
    <main className="wrap" style={{ paddingTop: 44, paddingBottom: 64, maxWidth: 760 }}>
      <h1 style={{ fontSize: "1.7rem", letterSpacing: "-0.02em", marginBottom: 6 }}>Privacy Policy</h1>
      <p className="muted small" style={{ marginBottom: 8 }}>Last updated: December 2026</p>
      {ACTIVE.map((s) => (
        <div key={s.title}>
          {s.title && <h2 style={{ fontSize: "1.05rem", marginTop: 24, marginBottom: 6 }}>{s.title}</h2>}
          <p style={{ color: "#435359", lineHeight: 1.7 }}>{s.body}</p>
        </div>
      ))}
    </main>
  );
}
