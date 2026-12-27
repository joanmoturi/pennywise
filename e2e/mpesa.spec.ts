import { expect, nav, openRow, test } from "./test";

const sms =
  "TKA1B2C3D4 Confirmed.You have received Ksh1,500.00 from JANE TEST 0700000001 on 2/12/26 at 3:45 PM  New M-PESA balance is Ksh2,345.50.\n" +
  "TKA1B2C3D5 Confirmed. Ksh500.00 sent to JOHN SAMPLE 0700000002 on 3/12/26 at 9:05 AM. New M-PESA balance is Ksh1,845.50. Transaction cost, Ksh7.00.";

test("pasted M-Pesa messages land in the inbox for approval", async ({
  page,
}) => {
  await page.goto("/");
  await nav(page, "Transaction Inbox");
  await page.getByLabel("M-Pesa messages").fill(sms);
  await page.getByRole("button", { name: "Read messages" }).click();
  await expect(page.getByText("Read 2", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add to inbox" }).click();
  await expect(
    page.locator(".badge").filter({ hasText: /^pending$/ }),
  ).toHaveCount(2);
});

test("a card number is remembered for its account and used for the next message", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Set up first account", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  for (const name of ["TEST first", "TEST current 2"]) {
    if (name !== "TEST first") {
      await nav(page, "Accounts");
      await page
        .getByRole("button", { name: "Add account", exact: true })
        .click();
    }
    await dialog.getByLabel("Name", { exact: true }).fill(name);
    await dialog.getByLabel("Account type").selectOption("bank");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  const add = async (shop: string) => {
    await nav(page, "Transaction Inbox");
    await page
      .getByLabel("M-Pesa messages")
      .fill(
        `Dear Customer, KES 120.00 was paid to ${shop} using card ending 3352 on 02/12/2026.`,
      );
    await page.getByRole("button", { name: "Read messages" }).click();
    await page.getByRole("button", { name: "Add to inbox" }).click();
    await page
      .getByRole("row")
      .filter({ hasText: shop })
      .getByRole("button", { name: "Add", exact: true })
      .click();
  };
  await add("TEST SHOP ONE");
  await dialog
    .getByLabel("Account", { exact: true })
    .selectOption({ label: "TEST current 2" });
  await expect(
    dialog.getByLabel("Always use this account for 3352"),
  ).toBeChecked();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await add("TEST SHOP TWO");
  await expect(
    dialog.getByLabel("Account", { exact: true }).locator("option:checked"),
  ).toHaveText("TEST current 2");
  await expect(dialog.getByLabel(/Always use this account/)).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);

  await nav(page, "Accounts");
  const row = await openRow(page, "TEST current 2");
  await expect(row).toContainText("3352");
  await row.getByRole("button", { name: /Edit/ }).click();
  await expect(dialog.getByLabel("Card or account numbers")).toHaveValue(
    "3352",
  );
});
