import { expect, nav, test } from "./test";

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
