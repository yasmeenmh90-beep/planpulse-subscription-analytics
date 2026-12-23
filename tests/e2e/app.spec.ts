import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { SEED_PASSWORD } from "../../playwright.config";

async function signIn(page: Page, role: "admin" | "billing" | "support" | "analyst") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(`${role}@planpulse.example`);
  await page.getByLabel("Password").fill(SEED_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL(role === "support" ? "**/customers" : "**/overview");
}

test("a wrong password is refused and signed-out visitors are sent to sign in", async ({ page }) => {
  await page.goto("/customers");
  await expect(page).toHaveURL(/login/);
  await page.getByRole("button", { name: /Analyst/ }).click();
  await page.getByLabel("Password").fill("wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Email or password is incorrect.")).toBeVisible();
});

test("the overview answers what changed and who to contact", async ({ page }) => {
  await signIn(page, "analyst");
  await expect(page.getByText("Annual run rate")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Accounts to contact" })).toBeVisible();
  await page.getByText("3 months", { exact: true }).click();
  await page.getByRole("button", { name: "Show table" }).first().click();
  await expect(page.locator("section", { hasText: "Monthly recurring revenue" }).locator("tbody tr")).toHaveCount(3);
});

test("a customer goes from sign-up through upgrade to cancellation", async ({ page }) => {
  await signIn(page, "admin");
  await page.getByRole("link", { name: "Customers" }).click();
  await page.getByRole("button", { name: "Add customer" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Company name").fill("Walkthrough Ltd");
  await dialog.getByLabel("Billing email").fill("not-an-email");
  await dialog.getByLabel("Country code").fill("GB");
  await dialog.getByRole("button", { name: "Add customer" }).click();
  await expect(dialog.getByText("Enter a valid email address")).toBeVisible();
  await dialog.getByLabel("Billing email").fill("pay@walkthrough.example");
  await dialog.getByRole("button", { name: "Add customer" }).click();
  await expect(page.getByRole("heading", { name: /Walkthrough Ltd/ })).toBeVisible();

  await page.getByRole("button", { name: "Start subscription" }).click();
  await dialog.getByLabel("Seats").fill("2");
  await dialog.getByLabel(/Skip the/).check();
  await dialog.getByRole("button", { name: "Start subscription" }).click();
  await expect(page.getByRole("heading", { name: /Active/ })).toBeVisible();

  await page.getByRole("button", { name: "Record usage" }).click();
  await dialog.getByLabel("Units used").fill("12000");
  await dialog.getByRole("button", { name: "Record usage" }).click();
  await expect(page.getByText("Usage recorded")).toBeVisible();
  await expect(page.getByText(/12,000 of/)).toBeVisible();

  await page.getByRole("button", { name: "Change plan" }).click();
  await dialog.getByLabel("Seats").fill("5");
  const due = await dialog.locator("dt", { hasText: "Charged today" }).locator("xpath=following-sibling::dd").innerText();
  await dialog.getByRole("button", { name: "Confirm change" }).click();
  await expect(dialog).toHaveCount(0);
  const row = page.getByRole("row", { name: /Plan change/ });
  await expect(row).toContainText("Paid");
  // A few seconds pass between preview and confirmation, so allow one cent of drift.
  const charged = await row.locator("td").nth(3).innerText();
  expect(Math.abs(Number(due.slice(1)) - Number(charged.slice(1)))).toBeLessThanOrEqual(0.011);

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.getByRole("button", { name: "Cancel subscription" }).click();
  await expect(page.getByText(/Leaving on/)).toBeVisible();
  await page.getByRole("button", { name: "Keep subscription" }).click();
  await expect(page.getByText(/Leaving on/)).toHaveCount(0);

  await page.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByText("Withdrew a scheduled cancellation")).toBeVisible();
});

test("a declined card is chased, then recovered by hand", async ({ page }) => {
  await signIn(page, "billing");
  await page.getByRole("link", { name: "Customers" }).click();
  await page.getByRole("button", { name: "Add customer" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Company name").fill("Declined Co");
  await dialog.getByLabel("Billing email").fill("pay@declined.example");
  await dialog.getByLabel("Country code").fill("US");
  await dialog.getByLabel("Simulated card").selectOption("declined");
  await dialog.getByRole("button", { name: "Add customer" }).click();
  await page.getByRole("button", { name: "Start subscription" }).click();
  await dialog.getByLabel(/Skip the/).check();
  await dialog.getByRole("button", { name: "Start subscription" }).click();
  await expect(page.getByRole("heading", { name: /Past due/ })).toBeVisible();
  const url = page.url();

  await page.getByRole("link", { name: "Billing activity" }).click();
  await page.getByRole("button", { name: "Skip ahead 7 days" }).click();
  await expect(page.getByText(/^Processed \d+ customers/)).toBeVisible();
  await expect(page.getByText(/Billing time is simulated/)).toBeVisible();
  await expect(page.getByText("Passed")).toHaveCount(4);

  await page.goto(url);
  await page.getByRole("button", { name: "Edit" }).click();
  await dialog.getByLabel("Simulated card").selectOption("ok");
  await dialog.getByRole("button", { name: "Save changes" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("row", { name: /Open/ }).getByRole("link").click();
  await expect(page.getByText("Failed", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Retry payment" }).click();
  await expect(page.getByRole("heading", { name: /Paid/ })).toBeVisible();
  await page.goto(url);
  await expect(page.getByRole("heading", { name: /Active/ })).toBeVisible();
});

test("the chosen theme is remembered", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Dark theme" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Light theme" })).toBeVisible();
});

test("each role sees only its own controls", async ({ page }) => {
  await signIn(page, "support");
  await expect(page.getByRole("link", { name: "Overview" })).toHaveCount(0);
  await page.goto("/overview");
  await expect(page.getByText("Your role does not include analytics")).toBeVisible();
  expect((await page.request.get("/api/v1/analytics/overview")).status()).toBe(403);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL("**/login");

  await signIn(page, "analyst");
  await page.getByRole("link", { name: "Customers" }).click();
  await expect(page.getByRole("heading", { name: "Customers", exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("button", { name: "Add customer" })).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const) test(`pages pass automated accessibility checks and fit a phone, ${theme} theme`, async ({ page }) => {
  test.setTimeout(60_000);
  await page.emulateMedia({ colorScheme: theme });
  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  await signIn(page, "admin");
  for (const path of ["overview", "customers", "plans", "invoices", "billing", "team", "audit"]) {
    await page.goto(`/${path}`);
    await page.waitForLoadState("networkidle");
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
    expect(violations.map((v) => `${path}: ${v.id} ${v.nodes[0]?.html}`)).toEqual([]);
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth), path).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 860 });
  }
});
