import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site";
import { getWebsitePublished } from "@/lib/settings";

export const revalidate = 60;

export const metadata: Metadata = { title: `Terms & Conditions — ${SITE_NAME}` };

const SECTIONS: { title: string; body: string }[] = [
  {
    title: "1. The service",
    body: `${SITE_NAME} lets you buy airtime, data bundles, cable TV subscriptions, electricity tokens/bills and exam PINs, and fund a wallet through Paystack. Vending is fulfilled through our provider (VTPass). By creating an account or making a purchase you agree to these terms.`,
  },
  {
    title: "2. Your account",
    body: "You must provide accurate information when registering, keep your login details secret, and notify us immediately of unauthorised use. You are responsible for all activity carried out under your account.",
  },
  {
    title: "3. Wallet & payments",
    body: "Wallet funding is credited only after payment is confirmed by Paystack. Wallet balances exist solely to pay for services on this site and cannot be transferred to other users or withdrawn to a bank account. If a purchase fails after your wallet has been debited, the amount is refunded to your wallet automatically.",
  },
  {
    title: "4. Accuracy of details",
    body: "You are responsible for entering correct phone numbers, meter numbers, smart-card (IUC) numbers and references. Where a provider successfully delivers to the details you supplied, the purchase is considered completed and cannot be reversed.",
  },
  {
    title: "5. Pricing",
    body: "Plan prices are taken from our provider and may include a service margin. The exact amount is always shown before you confirm a purchase, and the amount charged is the amount displayed at checkout.",
  },
  {
    title: "6. Acceptable use",
    body: "You must not use this service for fraud, unlawful activity, or attempts to abuse pricing, referrals or wallet systems. Accounts found to be abusing the platform may be suspended.",
  },
  {
    title: "7. Availability & liability",
    body: "Provider downtime may occasionally delay delivery; pending purchases are rechecked and either completed or refunded. Our liability for any transaction is limited to the amount paid for that transaction.",
  },
];

export default async function TermsPage() {
  const pub = await getWebsitePublished();
  const custom = (pub.legal?.termsText || "").trim();
  const ACTIVE = custom
    ? custom.split(/\n{2,}/).filter(Boolean).map((t) => ({ title: "", body: t }))
    : SECTIONS;
  return (
    <main className="wrap" style={{ paddingTop: 44, paddingBottom: 64, maxWidth: 760 }}>
      <h1 style={{ fontSize: "1.7rem", letterSpacing: "-0.02em", marginBottom: 6 }}>Terms &amp; Conditions</h1>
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
