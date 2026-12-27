import {
  test as base,
  expect,
  type BrowserContext,
  type Page,
} from "@playwright/test";
import { TERMS_STORAGE_KEY, TERMS_VERSION } from "../src/terms";

export * from "@playwright/test";

/** Every test starts as someone who has already agreed to the terms. */
export async function acceptTerms(context: BrowserContext) {
  await context.addInitScript(
    ([key, value]) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, value);
    },
    [TERMS_STORAGE_KEY, JSON.stringify({ version: TERMS_VERSION })] as const,
  );
}
export const test = base.extend({
  context: async ({ context }, use) => {
    await acceptTerms(context);
    await use(context);
  },
});

/** Taps a list row (account, income source, bond) open to reach its buttons. */
export async function openRow(page: Page, name: string) {
  const row = page
    .locator(".item-row")
    .filter({ has: page.getByRole("heading", { name, exact: true }) });
  if ((await row.getAttribute("open")) === null)
    await row.locator("summary").first().click();
  return row;
}

/** Opens a page from the main menu, including pages folded under "More". */
export async function nav(page: Page, name: string) {
  await expect(page.locator(".app-shell")).toBeVisible();
  const menu = page.getByRole("button", {
    name: "Open navigation",
    exact: true,
  });
  if (await menu.isVisible()) await menu.click();
  const main = page.getByRole("navigation", {
    name: "Main navigation",
    exact: true,
  });
  const item = main.getByRole("button", {
    name: ["Obligations", "Receivables"].includes(name) ? "Debts" : name,
    exact: true,
  });
  if (!(await item.isVisible()))
    await main.getByText("More", { exact: true }).click();
  await item.click();
  if (name === "Receivables")
    await page.getByRole("tab", { name: "Owed to me", exact: true }).click();
}
