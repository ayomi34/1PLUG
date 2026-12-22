import type { Metadata } from "next";
import Landing from "@/components/Landing";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: `${SITE_NAME} — Recharge made easy for everyone`,
  description:
    "Instant Nigerian VTU: airtime top-up, cheap data bundles (including SME), DStv/GOtv/Startimes subscription, prepaid electricity tokens and exam PINs — all from one wallet, delivered in seconds.",
};

export default function Home() {
  return <Landing />;
}
