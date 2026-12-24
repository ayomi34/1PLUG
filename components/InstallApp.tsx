"use client";

import { useEffect, useState } from "react";

/* PWA install prompt card for the customer dashboard home view.
 * - Android/Chrome: uses the real beforeinstallprompt flow.
 * - iOS Safari: shows the Share → Add to Home Screen hint (no prompt API).
 * - Hidden when already installed (standalone), after dismissal for
 *   30 days, and on browsers that can't install. */

const DISMISS_KEY = "1plug-install-dismissed-at";
const DISMISS_MS = 30 * 24 * 60 * 60 * 1000;

// Capture the install event at module load — it can fire before React mounts.
let deferredPrompt: any = null;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e: any) => {
    e.preventDefault();
    deferredPrompt = e;
    window.dispatchEvent(new Event("pwa-install-available"));
  });
}

function detect(): { standalone: boolean; ios: boolean } {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as any).standalone === true;
  const ua = navigator.userAgent || "";
  const ios =
    /iphone|ipad|ipod/i.test(ua) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  return { standalone, ios };
}

export default function InstallApp() {
  const [canInstall, setCanInstall] = useState(false);
  const [ios, setIos] = useState(false);
  const [gone, setGone] = useState(true); // hidden until we know better

  useEffect(() => {
    const { standalone, ios: isIos } = detect();
    setIos(isIos);
    let dismissed = false;
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
      dismissed = !!at && Date.now() - at < DISMISS_MS;
    } catch { /* private mode — ignore */ }
    if (standalone || dismissed) { setGone(true); return; }

    const refresh = () => { setCanInstall(!!deferredPrompt); setGone(false); };
    refresh();
    if (isIos) setGone(false); // iOS hint shows even without a prompt event

    const onAvailable = () => refresh();
    const onInstalled = () => setGone(true);
    window.addEventListener("pwa-install-available", onAvailable);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("pwa-install-available", onAvailable);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (gone || (!canInstall && !ios)) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* ignore */ }
    setGone(true);
  };

  const install = async () => {
    if (!deferredPrompt) return;
    try { deferredPrompt.prompt(); } catch { return; }
    const choice = await deferredPrompt.userChoice.catch(() => null);
    deferredPrompt = null;
    setCanInstall(false);
    if (choice?.outcome === "accepted") setGone(true);
    else dismiss();
  };

  return (
    <div
      style={{
        display: "flex", alignItems: "center", gap: 12, position: "relative",
        marginTop: 16, padding: "14px 16px", borderRadius: 16,
        background: "var(--panel)", border: "1px solid var(--line)",
      }}
    >
      <img
        src="/icons/icon-192.png" alt="1PLUG app icon" width={44} height={44}
        style={{ borderRadius: 12, flexShrink: 0 }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: ".95rem", color: "var(--ink)" }}>
          Get the 1PLUG app
        </div>
        <div style={{ fontSize: ".82rem", color: "var(--muted)", lineHeight: 1.45 }}>
          {ios && !canInstall
            ? "Tap the Share button, then “Add to Home Screen” to install 1PLUG."
            : "Add 1PLUG to your home screen for faster airtime, data & bill payments."}
        </div>
      </div>
      {canInstall && (
        <button type="button" className="btn lime" onClick={install} style={{ flexShrink: 0 }}>
          Install
        </button>
      )}
      <button
        type="button" onClick={dismiss} aria-label="Dismiss"
        style={{
          position: "absolute", top: 6, right: 8, border: 0, background: "transparent",
          color: "var(--muted)", fontSize: 16, lineHeight: 1, cursor: "pointer", padding: 4,
        }}
      >
        ×
      </button>
    </div>
  );
}
