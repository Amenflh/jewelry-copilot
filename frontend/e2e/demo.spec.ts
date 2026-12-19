import { expect, test } from "@playwright/test";

// These assertions follow the frozen demo dataset (seed 18122026, as-of 2026-12-18).

test("overview shows demo banner and backend KPIs, with calculation drawer", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Démonstration · données fictives").first()).toBeAttached();
  await expect(page.getByRole("heading", { name: "Vue d'ensemble de la production" })).toBeVisible();
  await page.getByRole("button", { name: /Rendement moyen/ }).first().scrollIntoViewIfNeeded();
  await expect(page.getByText("62", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: /Rendement moyen/ }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Formule")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("language toggle switches the UI to English", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Production overview" })).toBeVisible();
});

test("lot AU24-0318 traceability chain, timeline and gap", async ({ page }) => {
  await page.goto("/traceability?lot=AU24-0318");
  await expect(page.getByRole("heading", { name: "AU24-0318" })).toBeVisible();
  await expect(page.getByText("SUP-007").first()).toBeVisible();
  await expect(page.getByText("PO-2026-0021").first()).toBeVisible();
  await expect(page.getByText("MO-2026-0007").first()).toBeVisible();
  await expect(page.getByText("Éléments manquants dans la chaîne")).toBeVisible();
});

test("unknown lot shows a clear not-found message", async ({ page }) => {
  await page.goto("/traceability?lot=ZZ-0000");
  await expect(page.getByText("Lot introuvable")).toBeVisible();
});

test("reconciliation of MO-2026-0007 shows unexplained discrepancy without fraud wording", async ({ page }) => {
  await page.goto("/reconciliation?order=MO-2026-0007");
  await expect(page.getByRole("heading", { name: "MO-2026-0007" })).toBeVisible();
  await expect(page.getByText("Écart inexpliqué").first()).toBeVisible();
  await expect(page.getByText("4,36 g")).toBeVisible();
  await expect(page.getByText(/pas une preuve de perte ou de fraude/)).toBeVisible();
});

test("anomaly center lists rules, expands details and filters by severity", async ({ page }) => {
  await page.goto("/anomalies");
  await expect(page.getByText("Écart de poids inexpliqué").first()).toBeVisible();
  await page.getByRole("button", { name: /Critique/ }).first().click();
  const rows = page.locator("li.panel");
  await expect(rows).toHaveCount(1);
  await rows.first().getByRole("button").click();
  await expect(page.getByRole("heading", { name: "Pistes d'investigation" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Causes possibles (hypothèses)" })).toBeVisible();
});

test("production order drawer opens from the URL", async ({ page }) => {
  await page.goto("/production?order=MO-2026-0007");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "MO-2026-0007" })).toBeVisible();
  await expect(dialog.getByText("Fonderie")).toBeVisible();
});

test("copilot answers from backend evidence with cited references", async ({ page }) => {
  await page.goto("/copilot");
  await page.getByRole("textbox", { name: "Posez votre question…" }).fill("Pourquoi MO-2026-0007 est-il signalé ?");
  await page.getByRole("button", { name: "Envoyer" }).click();
  await expect(page.getByText("Références citées")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Étapes de l'agent")).toBeVisible();
});

test("data integration: pipeline, full resync with injected faults logs rejections and quality checks", async ({ page }) => {
  await page.goto("/data-sources");
  await expect(page.getByRole("list", { name: "Chaîne de traitement" })).toContainText("PostgreSQL analytical DB");
  await page.getByLabel(/Injecter des enregistrements invalides/).check();
  await page.getByRole("button", { name: "Resynchronisation complète" }).click();
  await expect(page.getByRole("status")).toContainText("partial", { timeout: 30_000 });
  await expect(page.getByText("Contrôles de qualité des données")).toBeVisible();
});

test("sync history lists runs and opens a run detail", async ({ page }) => {
  await page.goto("/sync-history");
  await expect(page.getByRole("heading", { name: "Historique des synchronisations" })).toBeVisible();
  await page.locator("tbody tr").first().click();
  await expect(page.getByText(/Détail de l'exécution #/)).toBeVisible();
});

test("report page assembles backend data and exports anomalies", async ({ page }) => {
  await page.goto("/reports");
  await expect(page.getByRole("heading", { name: "Rapport de direction" })).toBeVisible();
  await expect(page.getByText("Sous-livraison systématique", { exact: true })).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /Exporter les anomalies/ }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^anomalies-2026-12-18\.csv$/);
});

test("overview shows material stock and utilization", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Matières : stock disponible et utilisation")).toBeVisible();
  await expect(page.getByRole("cell", { name: /AU24/ }).first()).toBeVisible();
});

test("settings page loads thresholds", async ({ page }) => {
  await page.goto("/settings");
  await expect(page.getByText("Règles métier et seuils")).toBeVisible();
  await expect(page.getByText("scale tolerance g per weighing")).toBeVisible();
});

test("presentation deck navigates with the keyboard and shows live figures", async ({ page }) => {
  await page.goto("/presentation");
  await expect(page.getByRole("heading", { name: /Chaque gramme/ })).toBeVisible();
  for (let n = 0; n < 9; n++) { await page.keyboard.press("ArrowRight"); await page.waitForTimeout(120); }
  await expect(page.getByText("Des chiffres calculés, pas écrits")).toBeVisible();
  await expect(page.getByText("62", { exact: true }).first()).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await expect(page.getByText("Figures computed, not typed")).toBeVisible();
});

test("sidebar can be closed and reopened; header and footer are branded", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByLabel("SOFABI Jawelry").first()).toBeVisible();
  const aside = page.getByLabel("Sidebar");
  await expect(aside).toHaveClass(/translate-x-0/);
  await page.getByRole("button", { name: "Ouvrir / fermer le menu" }).click();
  await expect(aside).toHaveClass(/-translate-x-full/);
  await page.getByRole("button", { name: "Ouvrir / fermer le menu" }).click();
  await expect(aside).toHaveClass(/translate-x-0/);
  await expect(page.getByRole("contentinfo")).toContainText("Odoo 18");
});

test("overview: ask-bar goes to the copilot, value-chain and Odoo explorer are live", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Posez une question à vos données…").fill("Trace le lot AU24-0318");
  await page.getByRole("button", { name: "Demander" }).click();
  await expect(page).toHaveURL(/\/copilot\?q=/);
  await expect(page.getByText(/AU24-0318/).first()).toBeVisible({ timeout: 15_000 });
  await page.goto("/");
  await page.getByRole("tab", { name: /Purchase/ }).scrollIntoViewIfNeeded();
  await page.getByRole("tab", { name: /Purchase/ }).click();
  await expect(page.getByText("purchase.order").first()).toBeVisible();
});

test("theme toggle switches to light and persists; Ctrl+K palette opens", async ({ page }) => {
  await page.goto("/production");
  await page.getByRole("button", { name: "Thème clair / sombre" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.keyboard.press("Control+k");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.getByLabel("Search", { exact: true }).fill("intelligence");
  await page.getByLabel("Search", { exact: true }).press("Enter");
  await expect(page).toHaveURL(/\/intelligence/);
  await expect(page.getByRole("heading", { name: "Intelligence artificielle" }).first()).toBeVisible();
});

test("vision page inspects a synthetic sample and only proposes a quality check", async ({ page }) => {
  await page.goto("/vision");
  await page.getByRole("button", { name: "Très abîmée" }).click();
  await expect(page.getByText("Rejet proposé")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Non — proposition seulement")).toBeVisible();
});

test("copilot shows the deterministic answer immediately and offers follow-ups", async ({ page }) => {
  await page.goto("/copilot");
  await page.getByRole("button", { name: "Quels ordres sont en retard ?" }).click();
  await expect(page.getByText(/MO-2026-/).first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByRole("button", { name: /situation de production/ }).first()).toBeVisible();
});

test("forecast page shows the chart, stock cover and and the materials to order", async ({ page }) => {
  await page.goto("/forecast");
  await expect(page.getByRole("heading", { name: "Prévisions" }).first()).toBeVisible();
  await expect(page.getByText("Revenu mensuel")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("tab", { name: "Matières et stocks" }).click();
  await expect(page.getByText("Achat conseillé")).toBeVisible();
  await expect(page.getByRole("tab", { name: "Modèle et données" })).toHaveCount(0);
});
