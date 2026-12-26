import type { MetadataRoute } from "next";

// PWA manifest — makes OnePlug installable on Android (install prompt) and
// add-to-home-screen on iOS. Served by Next at /manifest.webmanifest and
// auto-linked in <head>. Theme/splash colours match the brand dark green
// (--green-900 in globals.css).
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OnePlug — Airtime, Data, Cable TV & Electricity",
    short_name: "OnePlug",
    description:
      "Instant Nigerian VTU: airtime top-up, data bundles, DStv/GOtv/Startimes, electricity tokens and exam PINs.",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0a3d2c",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/icon-192.png?v=2", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png?v=2", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
