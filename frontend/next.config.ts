import type { NextConfig } from "next";
// NEXT_DIST_DIR lets E2E tests build into a separate folder without clobbering a running `next dev`.
// Browser calls go to the same origin (/api/v1/...) and Next forwards them to the backend, so the dashboard works
// from localhost, the "Network" address or any other host that can reach this Next server (no CORS, no host guessing).
const backend = (process.env.BACKEND_URL || "http://127.0.0.1:8000").replace(/\/$/, "");
const config: NextConfig = {
  reactStrictMode: true, experimental: { proxyTimeout: 120_000 }, // the optional LLM commentary can take a while on CPU
   poweredByHeader: false, distDir: process.env.NEXT_DIST_DIR || ".next",
  allowedDevOrigins: ["172.*.*.*", "192.168.*.*", "10.*.*.*", "*.local"],
  async rewrites() { return [{ source: "/api/v1/:path*", destination: `${backend}/api/v1/:path*` }]; },
};
export default config;
