"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export default function SiteFooter() {
  const pathname = usePathname();
  const [site, setSite] = useState<any>(null);
  useEffect(() => {
    fetch("/api/public/site").then((r) => r.json()).then(setSite).catch(() => {});
  }, []);
  if (pathname?.startsWith("/dashboard") || pathname?.startsWith("/admin") || pathname === "/login" || pathname === "/register" || pathname === "/verify-email" || pathname === "/forgot-password" || pathname === "/reset-password" || pathname === "/") return null;
  return (
    <footer>
      <div className="wrap">
        <div className="cols">
          <div>
            <img src={site?.website?.logoUrl || "/branding/logo-green.png"} alt="1PLUG" style={{ height: 26, width: "auto", display: "block", marginBottom: 10 }} />
            <p>{SITE_TAGLINE}. Vending powered by VTPass, wallet funding by Paystack, accounts &amp; ledger on Supabase.</p>
            {site?.website?.contact?.whatsapp && (
              <p><a href={`https://wa.me/${String(site.website.contact.whatsapp).replace(/\D/g, "")}`} target="_blank" rel="noreferrer">WhatsApp support</a></p>
            )}
            {site?.website?.contact?.email && (
              <p><a href={`mailto:${site.website.contact.email}`}>{site.website.contact.email}</a></p>
            )}
            {site?.website?.contact?.communityUrl && (
              <p><a href={site.website.contact.communityUrl} target="_blank" rel="noreferrer">Community</a></p>
            )}
            {site?.website?.socials && (["twitter", "instagram", "facebook", "telegram", "linkedin"] as const).map((k) =>
              site.website.socials[k] ? (
                <p key={k}><a href={site.website.socials[k]} target="_blank" rel="noreferrer">{k[0].toUpperCase() + k.slice(1)}</a></p>
              ) : null
            )}
          </div>
          <div>
            <h4>Services</h4>
            <a href="/dashboard?service=airtime">Buy airtime</a>
            <a href="/dashboard?service=data">Buy data</a>
            <a href="/dashboard?service=cable">Cable TV</a>
            <a href="/dashboard?service=electricity">Electricity</a>
            <a href="/dashboard?service=exam">Exam PINs</a>
          </div>
          <div>
            <h4>Account</h4>
            <a href="/register">Create account</a>
            <a href="/login">Log in</a>
            <a href="/dashboard">Dashboard &amp; wallet</a>
          </div>
        </div>
        <p className="small">© {new Date().getFullYear()} {SITE_NAME}. Airtime, data, cable TV & electricity — delivered in seconds.</p>
      </div>
    </footer>
  );
}
