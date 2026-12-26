import type { Metadata, Viewport } from "next";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import PwaRegister from "@/components/PwaRegister";
import SiteFooter from "@/components/SiteFooter";
import { SITE_NAME } from "@/lib/site";

export const metadata: Metadata = {
  title: `${SITE_NAME} — Buy Airtime, Data, Cable TV & Electricity`,
  description:
    "Instant Nigerian VTU: airtime top-up, cheap data bundles, DStv/GOtv/Startimes subscription, prepaid electricity tokens and exam PINs. Fund your wallet securely and get delivered in seconds.",
  appleWebApp: { capable: true, title: "OnePlug", statusBarStyle: "default" },
};

// PWA: browser chrome/splash colour matches the brand dark green.
export const viewport: Viewport = { themeColor: "#0a3d2c" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <SiteHeader />
        {children}
        <SiteFooter />
        <PwaRegister />
      </body>
    </html>
  );
}
