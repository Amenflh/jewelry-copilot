import { expect, test, type Page } from "@playwright/test";

// Crawl every page in both languages, both themes, desktop and phone: no console error, no failed request,
// no NaN/undefined in the text, no horizontal overflow, no reveal stuck invisible, no error box.
const ROUTES = ["/", "/production", "/traceability?lot=AU24-0318", "/reconciliation", "/anomalies", "/copilot", "/intelligence", "/vision", "/forecast", "/reports", "/data-sources", "/sync-history", "/settings", "/presentation"];
const BAD_TEXT = /\b(NaN|undefined|Infinity)\b|\[object Object\]|API injoignable|API unreachable/;
const VIEWS = [{ name: "desktop", width: 1440, height: 900 }, { name: "phone", width: 390, height: 844 }];

async function sweep(page: Page, label: string) {
  const problems: string[] = [];
  const errors: string[] = [];
  const onConsole = (m: { type: () => string; text: () => string }) => { if (m.type() === "error") errors.push(m.text()); };
  page.on("console", onConsole);
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400 && !r.url().includes("/_next/image")) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  return {
    async run(path: string) {
      await page.goto(path, { waitUntil: "load" });
      await page.waitForTimeout(1200);
      const h = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < h; y += 500) { await page.evaluate((v) => window.scrollTo(0, v), y); await page.waitForTimeout(90); }
      await page.waitForTimeout(900);
      const r = await page.evaluate(() => ({
        text: document.body.innerText,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        stuck: document.querySelectorAll(".rv:not(.in)").length,
        errorBox: [...document.querySelectorAll('[role="alert"]')].map((e) => (e as HTMLElement).innerText).filter(Boolean),
        skeleton: document.querySelectorAll(".skeleton, [aria-busy='true']").length,
        len: document.body.innerText.length,
      }));
      const bad = r.text.match(BAD_TEXT);
      if (bad) problems.push(`${label} ${path}: text contains "${bad[0]}"`);
      if (r.overflow > 2) problems.push(`${label} ${path}: horizontal overflow ${r.overflow}px`);
      if (r.stuck > 0) problems.push(`${label} ${path}: ${r.stuck} reveal(s) stuck invisible`);
      if (r.errorBox.length) problems.push(`${label} ${path}: alert "${r.errorBox[0].slice(0, 80)}"`);
      if (r.len < 200 && path !== "/presentation") problems.push(`${label} ${path}: nearly empty page (${r.len} chars)`);
      if (errors.length) { problems.push(`${label} ${path}: ${[...new Set(errors)].slice(0, 4).join(" | ")}`); errors.length = 0; }
    },
    problems,
  };
}

for (const v of VIEWS) for (const lang of ["fr", "en"]) for (const theme of ["dark", "light"]) {
  test(`crawl ${v.name} ${lang} ${theme}`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: v.width, height: v.height });
    await page.addInitScript(([l, t]) => { localStorage.setItem("jic_lang", l); localStorage.setItem("jic_theme", t); }, [lang, theme]);
    const s = await sweep(page, `${v.name}/${lang}/${theme}`);
    for (const r of ROUTES) await s.run(r);
    expect(s.problems, s.problems.join("\n")).toEqual([]);
  });
}

test("every nav link works client-side without an error", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`); });
  await page.goto("/");
  const hrefs = await page.locator("aside nav a").evaluateAll((as) => as.map((a) => (a as HTMLAnchorElement).getAttribute("href")!));
  expect(hrefs.length).toBeGreaterThanOrEqual(12);
  for (const h of hrefs) {
    if (h === "/presentation") continue;
    await page.locator(`aside nav a[href="${h}"]`).click();
    await page.waitForURL((u) => u.pathname === h);
    await page.waitForTimeout(500);
    await expect(page.locator("main").first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("copilot answers the interview-style questions without inventing figures", async ({ page }) => {
  await page.goto("/copilot");
  const box = page.locator("main form input").first();
  for (const q of ["Combien de bagues en or 18 carats en stock à la boutique de Tunis ?", "Quelles matières sont en rupture ?", "Trace le lot AU24-0318"]) {
    await box.fill(q);
    await box.press("Enter");
    await page.waitForTimeout(1500);
  }
  await expect(page.getByText(/modules Ventes et Stock d'Odoo/)).toBeVisible();
  await expect(page.getByText(/Lingots Levant/).first()).toBeVisible();
});
