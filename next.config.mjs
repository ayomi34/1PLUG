/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async headers() {
    const security = [
      // Force HTTPS in browsers (Vercel already terminates TLS; this stops
      // any downgrade/proxy listener from serving the app over HTTP).
      { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      // Never let browsers sniff response types (MIME confusion -> XSS).
      { key: "X-Content-Type-Options", value: "nosniff" },
      // Full URLs in Referer leak query params (refs, codes) to third parties.
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // Clickjacking defense (also frame-ancestors 'none' in the CSP below).
      { key: "X-Frame-Options", value: "DENY" },
      // Camera stays available to ourselves (QR scanner); everything else off.
      { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
    ];
    // CSP is production-only: the dev server's HMR/eval breaks under it.
    if (process.env.NODE_ENV === "production") {
      security.push({
        key: "Content-Security-Policy",
        value: [
          "default-src 'self'",
          // Next.js hydration/runtime needs inline scripts; no third-party JS.
          "script-src 'self' 'unsafe-inline'",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' data: https://fonts.gstatic.com",
          "img-src 'self' data: blob:",
          "media-src 'self' blob:",
          "worker-src 'self' blob:",
          // API traffic: own origin + Supabase (REST/Auth/Realtime) only.
          "connect-src 'self' https://*.supabase.co wss://*.supabase.co",
          "frame-ancestors 'none'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join("; "),
      });
    }
    return [{ source: "/:path*", headers: security }];
  },
};

export default nextConfig;
