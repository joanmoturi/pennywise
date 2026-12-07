import { test, expect } from "./test";

test("first use asks to agree to the terms once, before any data is shown", async ({
  browser,
  baseURL,
}) => {
  // A brand-new device: no earlier agreement.
  const context = await browser.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: "Before you start", exact: true }),
    ).toBeVisible();
    await expect(page.locator(".app-shell")).toHaveCount(0);
    const go = page.getByRole("button", { name: "Continue", exact: true });
    await expect(go).toBeDisabled();
    await page.getByText("Read the full terms", { exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Not financial advice" }),
    ).toBeVisible();
    await page.getByLabel("I agree to the Pennywise terms").check();
    await go.click();
    await expect(page.locator(".app-shell")).toBeVisible();
    await page.reload();
    await expect(page.locator(".app-shell")).toBeVisible();
    await expect(page.getByText("Before you start")).toHaveCount(0);
  } finally {
    await context.close();
  }
});
