import type { Metadata } from "next";
import { FileText } from "lucide-react";
import { SITE_NAME } from "@/lib/site";
import { getWebsitePublished } from "@/lib/settings";
import LegalPage, { type LegalSection } from "@/components/LegalPage";

export const revalidate = 60;

export const metadata: Metadata = { title: `Terms of Service — ${SITE_NAME}` };

const SECTIONS: LegalSection[] = [
  {
    title: "The service",
    body: `${SITE_NAME} is an online platform for purchasing airtime, data bundles, cable television subscriptions, electricity tokens and bills, exam-related products and similar everyday services, and for funding a wallet used to pay for them. Purchases are fulfilled through third-party networks and service partners, so delivery of a particular product depends on the relevant network or partner being available.`,
  },
  {
    title: "Your account",
    body: "To use wallet services you need an account. Please give accurate registration details, keep your login credentials and any transaction PIN secret, and tell us straight away if you suspect unauthorised access. Activity carried out under your account is treated as yours, so please review purchase details carefully before confirming.",
  },
  {
    title: "Wallet and payments",
    body: "Wallet funding is credited only after the corresponding payment has been confirmed by our payment processor, and a credit may be reversed if that payment is later reversed or does not complete. Wallet balances can only be used to pay for services on this platform; they cannot be transferred between users or withdrawn to a bank account. Any funding limits that apply are shown in your account.",
  },
  {
    title: "Accuracy of purchase details",
    body: "You are responsible for entering the correct phone number, meter number, smart-card number and other references for every purchase. Once a network or partner has successfully delivered to the details you supplied, that purchase is complete and cannot be reversed — please double-check the details before you confirm.",
  },
  {
    title: "Pricing",
    body: "Prices can change without notice. The exact amount you will pay — including any service margin that applies — is always shown before you confirm a purchase, and the amount charged to your wallet is the amount displayed at checkout.",
  },
  {
    title: "Failed and pending transactions",
    body: "If a purchase fails after your wallet has been debited, we refund the amount to your wallet automatically. Purchases that remain pending are rechecked by our systems and are either completed or refunded; you can track the outcome in your transaction history. Successfully delivered purchases are not refundable.",
  },
  {
    title: "Acceptable use",
    body: "Do not use the platform for fraud or any unlawful purpose, and do not attempt to exploit pricing, referrals, wallet functions or other users' accounts. We may suspend or close accounts that abuse the service or whose use puts other users or the platform at risk.",
  },
  {
    title: "Availability and third-party services",
    body: "We work to keep the platform available and deliveries prompt, but parts of the service depend on third-party networks and partners outside our control. Occasional delays or interruptions may occur, and no particular level of availability is guaranteed for any individual purchase.",
  },
  {
    title: "Liability",
    body: "To the extent permitted by law, we are not liable for indirect or consequential losses arising from use of the platform. Our total liability for any single transaction is limited to the amount you paid for that transaction.",
  },
  {
    title: "Changes to these terms",
    body: "We may update these terms from time to time. The current version always lives on this page with its update date, and if we make a material change we will draw attention to it in your account. Continuing to use the platform after an update takes effect means you accept the revised terms.",
  },
  {
    title: "Contact us",
    body: "Questions about these terms or your account? Message us through the support channel in your signed-in account and we will help.",
  },
];

export default async function TermsPage() {
  const pub = await getWebsitePublished();
  const custom = (pub.legal?.termsText || "").trim();
  const ACTIVE: LegalSection[] = custom
    ? custom.split(/\n{2,}/).filter(Boolean).map((t) => ({ title: "", body: t }))
    : SECTIONS;

  return (
    <LegalPage
      title="Terms of Service"
      eyebrow="Legal"
      icon={<FileText size={13} aria-hidden />}
      intro={`The agreement between you and ${SITE_NAME} — how the platform and wallet work, what you can expect from us, and what we ask of you in return.`}
      chips={["Applies to all platform services"]}
      sections={ACTIVE}
      otherHref="/privacy"
      otherLabel="Privacy Policy"
    />
  );
}
