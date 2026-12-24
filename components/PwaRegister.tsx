"use client";

import { useEffect } from "react";

/** Registers the PWA service worker (production only, same-origin).
 *  The worker itself never caches API/wallet data — see public/sw.js. */
export default function PwaRegister() {
  useEffect(() => {
    if (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      process.env.NODE_ENV === "production"
    ) {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        /* PWA is progressive enhancement — never break the app for it. */
      });
    }
  }, []);
  return null;
}
