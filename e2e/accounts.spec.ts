import { expect, nav, test, type Page } from "./test";

async function save(page: Page) {
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
const card = (page: Page) =>
  page.locator(".card").filter({ hasText: "TEST Wallet" });

test("accounts use today's balance, show this month by default and let bonds be left out", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Set up first account", exact: true })
    .click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("TEST Wallet");
  await dialog.getByLabel("Balance", { exact: true }).fill("1000");
  await save(page);

  // Spend 200 today; then correct the balance to what the bank shows (900).
  await nav(page, "Transactions");
  await page
    .getByRole("button", { name: "Add transaction", exact: true })
    .click();
  dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Transaction type", { exact: true })
    .selectOption("expense");
  await dialog.getByLabel("Amount", { exact: true }).fill("200");
  await dialog.getByLabel("Category", { exact: true }).fill("TEST food");
  await dialog.getByLabel("Description", { exact: true }).fill("TEST lunch");
  await save(page);

  await nav(page, "Accounts");
  await expect(card(page).locator(".big-number")).toContainText("800");
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  await expect(page.getByLabel("Balances from")).toHaveValue(
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`,
  );
  await card(page).getByRole("button", { name: /Edit/ }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Balance", { exact: true })).toHaveValue(
    /800/,
  );
  await dialog.getByLabel("Balance", { exact: true }).fill("900");
  await save(page);
  await expect(card(page).locator(".big-number")).toContainText("900");

  // The balance can be entered as it was at the start of the month instead.
  await card(page).getByRole("button", { name: /Edit/ }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Balance", { exact: true }).fill("1500");
  await dialog
    .getByLabel("As of", { exact: true })
    .selectOption("month");
  await save(page);
  await expect(card(page).locator(".big-number")).toContainText("1,300");

  await page
    .getByRole("button", { name: "Choose what counts in net position" })
    .click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Bonds", { exact: true }).uncheck();
  await save(page);
  await expect(page.getByText("Not counted: bonds")).toBeVisible();
});

test("starting next month's budget opens it, and tapping again doesn't fail", async ({
  page,
}) => {
  await page.goto("/");
  await nav(page, "Budgets");
  await page.getByRole("button", { name: "New budget", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("TEST monthly budget");
  await save(page);
  await page
    .getByRole("button", { name: /TEST monthly budget/ })
    .first()
    .click();
  const start = page.getByRole("button", { name: "Start next month" });
  await start.click();
  await expect(
    page.getByRole("button", { name: /TEST monthly budget/ }),
  ).toHaveCount(2);
  await start.click();
  await expect(
    page.getByRole("button", { name: /TEST monthly budget/ }),
  ).toHaveCount(3);
  await expect(page.getByRole("alert")).toHaveCount(0);
});
