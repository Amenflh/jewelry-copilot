import { defineConfig } from "@playwright/test";

// Local: uses installed Edge. CI: set PW_CHANNEL=chromium after `npx playwright install chromium`.
const channel = process.env.PW_CHANNEL ?? "msedge";
const py = process.platform === "win32" ? ".venv\\Scripts\\python" : ".venv/bin/python";

export default defineConfig({
  testDir: "./e2e",
  timeout: 30_000,
  retries: 0,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3100", channel: channel === "chromium" ? undefined : channel, viewport: { width: 1440, height: 900 } },
  webServer: [
    { command: `${py} -m uvicorn app.main:app --port 8100`, cwd: "../backend", url: "http://127.0.0.1:8100/api/v1/health", reuseExistingServer: true, timeout: 90_000 },
    { command: "npm run build && npm run start -- -p 3100", env: { NEXT_DIST_DIR: ".next-e2e", BACKEND_URL: "http://127.0.0.1:8100" }, url: "http://localhost:3100", reuseExistingServer: true, timeout: 240_000 },
  ],
});
