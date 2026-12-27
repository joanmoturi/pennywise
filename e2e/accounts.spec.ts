import { openRow, expect, nav, test, type Page } from "./test";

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
  await openRow(page, "TEST Wallet");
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
  await dialog.getByLabel("As of", { exact: true }).selectOption("month");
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

test("the income payment calendar shows the next 3 months by default, 12 or custom dates on request", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Set up first account", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Name", { exact: true })
    .fill("TEST bank");
  await save(page);
  await nav(page, "Income");
  await page.getByRole("button", { name: "Add income", exact: true }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("TEST rent");
  await dialog.getByLabel("Expected net amount").fill("100");
  await dialog.getByLabel("Frequency").selectOption("monthly");
  await save(page);
  await (
    await openRow(page, "TEST rent")
  )
    .getByRole("button", { name: "Add payment dates" })
    .click();
  dialog = page.getByRole("dialog");
  const pad = (n: number) => String(n).padStart(2, "0");
  const now = new Date();
  const first = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-01`;
  await dialog.getByLabel("First payment date").fill(first);
  await dialog.getByLabel("Schedule frequency").selectOption("monthly");
  await dialog.getByLabel("Number of dates").fill("12");
  await save(page);
  const rows = page.getByRole("row").filter({ hasText: "TEST rent" });
  // The 1st of this month (unpaid, so still shown) and the next three months.
  await expect(rows).toHaveCount(4);
  await page.getByLabel("Payment dates to show").selectOption("12");
  await expect(rows).toHaveCount(12);
  await page.getByLabel("Payment dates to show").selectOption("custom");
  await page.getByLabel("Payments to").fill(first);
  await expect(page.getByRole("alert")).toContainText("start date");
  await page.getByLabel("Payments from").fill(first);
  await expect(rows).toHaveCount(1);
  await expect(page.getByText("Still expected up to")).toBeVisible();
});

test("a one-off income moves to Finished once received, and recurring income stays", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Set up first account", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("Name", { exact: true })
    .fill("TEST bank");
  await save(page);
  await nav(page, "Income");
  const add = async (name: string, frequency: string) => {
    await page.getByRole("button", { name: "Add income", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await dialog.getByLabel("Expected net amount").fill("500");
    await dialog.getByLabel("Frequency").selectOption(frequency);
    await save(page);
    await (
      await openRow(page, name)
    )
      .getByRole("button", { name: "Add payment dates" })
      .click();
    await page
      .getByRole("dialog")
      .getByLabel("First payment date")
      .fill(new Date().toISOString().slice(0, 10));
    await save(page);
  };
  await add("TEST gift", "one-off");
  await add("TEST salary", "monthly");
  for (const name of ["TEST gift", "TEST salary"]) {
    await page
      .getByRole("row")
      .filter({ hasText: name })
      .getByRole("button", { name: "Receive", exact: true })
      .click();
    await save(page);
  }
  const finished = page.locator("details").filter({ hasText: "Finished (1)" });
  await expect(finished).toBeVisible();
  await expect(
    page
      .locator(".item-list")
      .first()
      .getByRole("heading", { name: "TEST salary" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "TEST gift" })).toBeHidden();
  await finished.locator("summary").first().click();
  await expect(
    finished.getByRole("heading", { name: "TEST gift" }),
  ).toBeVisible();
});

test("accounts and incoming payments are reachable without scrolling past full-size cards", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Phone layout");
  await page.goto("/");
  await page
    .getByRole("button", { name: "Set up first account", exact: true })
    .click();
  for (let i = 1; i <= 7; i++) {
    if (i > 1)
      await page
        .getByRole("button", { name: "Add account", exact: true })
        .click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name", { exact: true }).fill(`TEST account ${i}`);
    await dialog.getByLabel("Balance", { exact: true }).fill("1234567.89");
    await save(page);
    if (i === 1)
      await page
        .getByRole("navigation", { name: "Mobile navigation" })
        .getByRole("button", { name: "Accounts", exact: true })
        .click();
  }
  const list = await page.locator(".item-list").boundingBox();
  expect(list!.height).toBeLessThan(page.viewportSize()!.height * 0.6);
  await expect(page.getByText("Restricted", { exact: true })).toHaveCount(0);

  await nav(page, "Income");
  await page.getByRole("button", { name: "Add income", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("TEST rent");
  await dialog.getByLabel("Expected net amount").fill("500");
  await dialog.getByLabel("Frequency").selectOption("monthly");
  await save(page);
  await (
    await openRow(page, "TEST rent")
  )
    .getByRole("button", { name: "Add payment dates" })
    .click();
  await page
    .getByRole("dialog")
    .getByLabel("First payment date")
    .fill(new Date().toISOString().slice(0, 10));
  await save(page);
  // The payments to receive come before the sources, in short rows.
  const row = await page
    .getByRole("row")
    .filter({ hasText: "TEST rent" })
    .first()
    .boundingBox();
  expect(row!.height).toBeLessThan(110);
  expect(row!.y).toBeLessThan(
    (await page.getByRole("heading", { name: "Sources" }).boundingBox())!.y,
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
