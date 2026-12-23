"use client";
import { usePathname } from "next/navigation";
import { SITE_NAME } from "@/lib/site";

export default function SiteHeader() {
  const pathname = usePathname();
  // Inside the app (dashboard) the MZ-style app shell has its own bar —
  // hide the marketing header there so it feels like a native app.
  if (pathname?.startsWith("/dashboard") || pathname?.startsWith("/admin") || pathname === "/login" || pathname === "/register" || pathname === "/") return null;
  return (
    <header className="topnav">
      <div className="wrap topnav-inner">
        <a className="logo" href="/">
          <img src="/branding/logo-green.png" alt="1PLUG" style={{ height: 30, width: "auto", display: "block" }} />
        </a>
        <nav className="navlinks">
          <a href="/#services">Services</a>
          <a href="/#rates">Data rates</a>
          <a href="/#how">How it works</a>
          <a href="/dashboard">Dashboard</a>
        </nav>
        <div style={{ display: "flex", gap: 10 }}>
          <a className="btn ghost sm hide-xs" href="/login">Log in</a>
          <a className="btn lime sm" href="/register">Get started</a>
        </div>
      </div>
    </header>
  );
}
