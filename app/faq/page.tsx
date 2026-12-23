import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site";
import { getPublishedFaqs } from "@/lib/settings";

export const revalidate = 60;

export const metadata: Metadata = { title: `FAQs — ${SITE_NAME}` };

const FAQS: { q: string; a: string }[] = [
  {
    q: "How do I fund my wallet?",
    a: "Wallet → enter amount (min ₦100) → “Fund with Paystack”. Credited instantly.",
  },
  {
    q: "How do I buy airtime or data?",
    a: "Home → Airtime or Data. Enter the number, choose amount/plan, tap Pay. Paid from your wallet.",
  },
  {
    q: "What if my purchase fails?",
    a: "Failed purchases are refunded automatically. Stuck? Open it in History → “Recheck status”.",
  },
  {
    q: "Where do I see my electricity token or exam PIN?",
    a: "Shown on the receipt after purchase. Reopen anytime from History.",
  },
  {
    q: "I entered the wrong phone number / meter number. What can I do?",
    a: "Check details before paying — delivered purchases can’t be reversed. Contact support fast.",
  },
  {
    q: "My payment was successful but my wallet was not credited. Why?",
    a: "Funding arrives by Paystack confirmation, usually in seconds. Refresh History. Still missing after a few minutes? Contact support with your payment reference.",
  },
  {
    q: "How do I change my password?",
    a: "Profile → Change Password, or “Forgot Password?” on the login page.",
  },
];

export default async function FaqPage() {
  const list = (await getPublishedFaqs()) ?? FAQS;
  return (
    <main className="wrap" style={{ paddingTop: 44, paddingBottom: 64, maxWidth: 760 }}>
      <h1 style={{ fontSize: "1.3rem", letterSpacing: "-0.02em", marginBottom: 6 }}>Frequently Asked Questions</h1>
      {list.map((f, i) => (
        <div key={i}>
          <h2 style={{ fontSize: "1.02rem", marginTop: 24, marginBottom: 6 }}>{f.q}</h2>
          <p style={{ color: "#435359", lineHeight: 1.7 }}>{f.a}</p>
        </div>
      ))}
    </main>
  );
}
