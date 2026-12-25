import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { SITE_NAME } from "@/lib/site";
import { getWebsitePublished } from "@/lib/settings";
import LegalPage, { type LegalSection } from "@/components/LegalPage";

export const revalidate = 60;

export const metadata: Metadata = { title: `Privacy Policy — ${SITE_NAME}` };

const SECTIONS: LegalSection[] = [
  {
    title: "Information we collect",
    body: `Account information — your name, email address and phone number, plus your login credentials. Passwords are never stored in plain text; they are securely hashed by our authentication service provider.\n\nWallet and transaction records — funding and purchase amounts, transaction references and status, and the recipient details you enter for a purchase, such as phone numbers, meter numbers or smart-card numbers.\n\nVerification and support — any identity details or documents you submit for account verification, and the messages you send us through support.\n\nTechnical information — basic device, browser and connection details needed to run the service and keep accounts secure.`,
  },
  {
    title: "How we use your information",
    body: "We use your information to operate your account and wallet, process payments and purchases, and deliver services to the recipients you specify. We also use it to verify identity where required, prevent fraud and unauthorised access, provide customer support, send service notices about your account, and meet our legal and accounting obligations.",
  },
  {
    title: "Sharing your information",
    body: "We share only what is necessary, and only with parties who help us run the platform: the networks and partners that fulfil a purchase receive the transaction details needed to deliver it; payment processors handle wallet funding; and technology providers host the platform, keep it secure, authenticate sign-ins and send service emails. We may also disclose information where the law requires it. We never sell your personal information.",
  },
  {
    title: "Cookies and local storage",
    body: "We use essential cookies and similar local storage to keep you signed in, remember your session securely and make the platform work properly. These are necessary for the service, so disabling them may sign you out or limit parts of your account.",
  },
  {
    title: "Security and retention",
    body: "Connections to the platform are encrypted, passwords are hashed, sensitive credentials are kept on our servers only, and access to account data is restricted so each user can only ever see their own information. We keep your account information while your account is active. Transaction records are retained for as long as needed for accounting, fraud prevention and legal obligations, and are then deleted or anonymised.",
  },
  {
    title: "Your rights",
    body: "You may ask us to show you the personal information we hold about you, correct it, or delete your account information — including under the Nigeria Data Protection Act. Some transaction records may need to be kept where the law or fraud-prevention requires it. To make any of these requests, message us through the support channel in your signed-in account.",
  },
  {
    title: "Changes to this policy",
    body: "If this policy changes materially, we will update this page with the new date and draw attention to the change in your account. Continued use of the platform after an update takes effect means you accept the revised policy.",
  },
];

export default async function PrivacyPage() {
  const pub = await getWebsitePublished();
  const custom = (pub.legal?.privacyText || "").trim();
  const ACTIVE: LegalSection[] = custom
    ? custom.split(/\n{2,}/).filter(Boolean).map((t) => ({ title: "", body: t }))
    : SECTIONS;

  return (
    <LegalPage
      title="Privacy Policy"
      eyebrow="Legal"
      icon={<ShieldCheck size={13} aria-hidden />}
      intro={`How ${SITE_NAME} collects, uses and protects your personal information — and the choices and rights you have. We never sell your personal information.`}
      chips={["No sale of personal data", "Your rights explained"]}
      sections={ACTIVE}
      otherHref="/terms"
      otherLabel="Terms of Service"
    />
  );
}
