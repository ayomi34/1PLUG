"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "@/lib/site";

export default function SiteHeader() {
  const pathname = usePathname();
  const [site, setSite] = useState<any>(null);
  useEffect(() => {
    fetch("/api/public/site").then((r) => r.json()).then(setSite).catch(() => {});
  }, []);
  // Inside the app (dashboard) the MZ-style app shell has its own bar —
  // hide the marketing header there so it feels like a native app.
  if (pathname?.startsWith("/dashboard") || pathname?.startsWith("/admin") || pathname === "/login" || pathname === "/register" || pathname === "/verify-email" || pathname === "/forgot-password" || pathname === "/reset-password" || pathname === "/") return null;
  return (
    <header className="topnav">
      <div className="wrap topnav-inner">
        <a className="logo" href="/">
          <img src={site?.website?.logoUrl || "/branding/logo-green.png"} alt="OnePlug" style={{ height: 24, width: "auto", display: "block" }} />
        </a>
        <nav className="navlinks">
          {(site?.website?.navLinks || []).filter((l: any) => l.visible).length ? (
            (site.website.navLinks as any[]).filter((l) => l.visible).map((l) => (
              <a key={l.label + l.href} href={l.href}>{l.label}</a>
            ))
          ) : (
            <>
              <a href="/#services">Services</a>
              <a href="/#rates">Data rates</a>
              <a href="/#how">How it works</a>
              <a href="/dashboard">Dashboard</a>
            </>
          )}
        </nav>
        <div style={{ display: "flex", gap: 10 }}>
          <a className="btn ghost sm hide-xs" href="/login">Log in</a>
          <a className="btn lime sm" href="/register">Get started</a>
        </div>
      </div>
    </header>
  );
}
