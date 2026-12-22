"use client";
import { usePathname } from "next/navigation";
import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export default function SiteFooter() {
  const pathname = usePathname();
  if (pathname?.startsWith("/dashboard") || pathname === "/login" || pathname === "/register" || pathname === "/") return null;
  return (
    <footer>
      <div className="wrap">
        <div className="cols">
          <div>
            <img src="/branding/logo-green.png" alt="1PLUG" style={{ height: 26, width: "auto", display: "block", marginBottom: 10 }} />
            <p>{SITE_TAGLINE}. Vending powered by VTPass, wallet funding by Paystack, accounts &amp; ledger on Supabase.</p>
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
            <a href="/admin/login">Admin Login</a>
          </div>
        </div>
        <p className="small">© {new Date().getFullYear()} {SITE_NAME}. Airtime, data, cable TV & electricity — delivered in seconds.</p>
      </div>
    </footer>
  );
}
