import type { Metadata } from "next";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = { title: `FAQs — ${SITE_NAME}` };

const FAQS: { q: string; a: string }[] = [
  {
    q: "How do I fund my wallet?",
    a: "Go to the Wallet tab, enter an amount (minimum ₦100) and tap “Fund with Paystack”. After payment your balance is credited instantly — you can also check History to confirm the funding entry.",
  },
  {
    q: "How do I buy airtime or data?",
    a: "From the Home tab, tap Airtime or Data under Quick Actions. Enter the phone number (the network is detected automatically), choose an amount or data plan, and tap Pay/Buy Data. The amount is taken from your wallet balance.",
  },
  {
    q: "What if my purchase fails?",
    a: "If a purchase cannot be delivered, your wallet is refunded automatically and you will see the failed transaction (with the refund) in History. If a purchase stays “pending”, open it in History and tap “Recheck status” to confirm delivery.",
  },
  {
    q: "Where do I see my electricity token or exam PIN?",
    a: "Immediately after a successful purchase the receipt shows your prepaid token (electricity) or PIN and serial number (exam). You can also reopen the transaction anytime from History → tap the transaction → copy the token/PIN.",
  },
  {
    q: "I entered the wrong phone number / meter number. What can I do?",
    a: "Please double-check details before paying — deliveries go to the number or meter you entered. If the provider already delivered, the purchase cannot be reversed. Contact support quickly and we will check what can be done.",
  },
  {
    q: "My payment was successful but my wallet was not credited. Why?",
    a: "Wallet funding is credited by Paystack confirmation, usually within seconds. If the page closes mid-payment, the credit still arrives via the Paystack webhook — refresh History in a moment. If it is still missing after a few minutes, contact support with your payment reference.",
  },
  {
    q: "How do I change my password?",
    a: "Go to Profile → Change Password, or use “Forgot Password?” on the login page to receive a reset email.",
  },
];

export default function FaqPage() {
  return (
    <main className="wrap" style={{ paddingTop: 44, paddingBottom: 64, maxWidth: 760 }}>
      <h1 style={{ fontSize: "1.7rem", letterSpacing: "-0.02em", marginBottom: 6 }}>Frequently Asked Questions</h1>
      <p className="muted small" style={{ marginBottom: 8 }}>Answers to the questions users ask most.</p>
      {FAQS.map((f) => (
        <div key={f.q}>
          <h2 style={{ fontSize: "1.02rem", marginTop: 24, marginBottom: 6 }}>{f.q}</h2>
          <p style={{ color: "#435359", lineHeight: 1.7 }}>{f.a}</p>
        </div>
      ))}
    </main>
  );
}
