import { devices, type Page, acceptTerms, nav } from "./test";
import { readFile } from "node:fs/promises";
import { test, expect } from "./google-drive-fixture";
import { inspectCloudBackup } from "../src/cloud-crypto";

const passphrase = "synthetic cloud backup passphrase";
test.use({ serviceWorkers: "block" });
async function account(page: Page, name: string) {
  await page
    .getByRole("button", { name: "Set up first account", exact: true })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill(name);
  await dialog.getByLabel("Opening balance", { exact: true }).fill("4321");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}
async function financialRecords(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open("pennywise-connected-v5");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<unknown[]>((resolve, reject) => {
        const request = db
          .transaction("records")
          .objectStore("records")
          .getAll();
        request.onsuccess = () =>
          resolve(
            request.result.filter(
              (r: { collection: string }) => r.collection !== "audit",
            ),
          );
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
}
async function optionalStorage(page: Page) {
  return page.evaluate(async () => {
    const request = indexedDB.open("pennywise-reference-and-backup", 1);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<string>((resolve, reject) => {
        const request = db
          .transaction("metadata")
          .objectStore("metadata")
          .getAll();
        request.onsuccess = () => resolve(JSON.stringify(request.result));
        request.onerror = () => reject(request.error);
      });
    } finally {
      db.close();
    }
  });
}
async function connect(page: Page) {
  await page
    .getByRole("button", { name: "Connect Google Drive", exact: true })
    .click();
  await expect(
    page.getByLabel("Backup password", { exact: true }),
  ).toBeVisible();
}
async function turnOn(page: Page, secret = passphrase) {
  await page.getByLabel("Backup password", { exact: true }).fill(secret);
  await page
    .getByRole("button", { name: "Turn on backup", exact: true })
    .click();
}
async function saveDownload(
  page: Page,
  isMobile: boolean,
  trigger: () => Promise<void>,
) {
  const download = page.waitForEvent("download");
  await trigger();
  if (isMobile)
    await page
      .getByRole("link", { name: "Save prepared file", exact: true })
      .click();
  return readFile((await (await download).path())!, "utf8");
}
test.beforeEach(async ({ page }, testInfo) => {
  test.skip(
    !testInfo.config.metadata.googleConfigured,
    "OAuth is intentionally disabled in this build",
  );
  await page.goto("/");
  await expect(page.locator(".app-shell")).toBeVisible();
});

test("Drive backs up encrypted records and restores them in a new browser", async ({
  page,
  browser,
  googleDrive,
  baseURL,
  isMobile,
}) => {
  await account(page, "TEST cloud source account");
  const source = await financialRecords(page);
  await nav(page, "Backup Centre");
  expect(googleDrive.requests).toEqual([]);
  await connect(page);
  expect(await financialRecords(page)).toEqual(source);
  await turnOn(page);
  await expect(page.locator("#backup-progress")).toHaveText(/^Today, /);
  await expect(page.getByLabel("Back up automatically")).toHaveValue("daily");
  await page
    .locator(".drive-backup summary")
    .filter({ hasText: /^More$/ })
    .click();
  await expect(
    page.getByText("Account: synthetic-owner@example.test"),
  ).toBeVisible();

  const uploaded = () =>
    [...googleDrive.files.values()].filter((f) => !f.folder && !f.trashed);
  expect(uploaded()).toHaveLength(1);
  expect(uploaded()[0].appProperties.verified).toBe("true");
  expect(uploaded()[0].text).not.toContain("TEST cloud source account");
  expect(
    (await inspectCloudBackup(uploaded()[0].text, passphrase)).state.accounts[0]
      .name,
  ).toBe("TEST cloud source account");
  const stored = await optionalStorage(page);
  for (const secret of [passphrase, "synthetic-memory-only-token"])
    expect(stored).not.toContain(secret);

  // After a reload Google needs a tap again, but not the password: one tap signs in and backs up.
  await page.reload();
  await nav(page, "Backup Centre");
  await page.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect.poll(() => uploaded().length).toBe(2);
  await expect(page.getByText("Backed up to Google Drive.")).toBeVisible();

  const destination = await browser.newContext({
    ...devices[isMobile ? "Pixel 7" : "Desktop Chrome"],
    baseURL,
    serviceWorkers: "block",
  });
  await acceptTerms(destination);
  try {
    await googleDrive.attach(destination);
    const fresh = await destination.newPage();
    await fresh.goto("/");
    await expect(fresh.locator(".app-shell")).toBeVisible();
    await account(fresh, "TEST destination safety account");
    const before = await financialRecords(fresh);
    await nav(fresh, "Backup Centre");
    await fresh
      .getByRole("button", { name: "Connect Google Drive", exact: true })
      .click();
    // A new device finds the existing backup and offers to restore it.
    await expect(
      fresh.getByRole("heading", { name: "Restore your backup", exact: true }),
    ).toBeVisible();
    const secret = fresh.getByLabel("Backup password", { exact: true });
    await secret.fill("wrong synthetic passphrase");
    await fresh
      .getByRole("button", { name: "Restore my data", exact: true })
      .click();
    await expect(fresh.getByRole("alert")).toContainText(
      "existing Google Drive backups",
    );
    expect(await financialRecords(fresh)).toEqual(before);
    await secret.fill(passphrase);
    await fresh
      .getByRole("button", { name: "Restore my data", exact: true })
      .click();
    await fresh
      .getByRole("button", { name: "Replace my data", exact: true })
      .click();
    const safety = JSON.parse(
      await saveDownload(fresh, isMobile, () =>
        fresh
          .getByRole("dialog")
          .getByRole("button", { name: "Confirm", exact: true })
          .click(),
      ),
    );
    expect(safety.data.accounts[0].name).toBe(
      "TEST destination safety account",
    );
    await expect.poll(() => financialRecords(fresh)).toEqual(source);
    // Nothing was uploaded over the existing backups while restoring.
    expect(uploaded()).toHaveLength(2);
    await fresh.reload();
    await expect(fresh.locator(".app-shell")).toBeVisible();
    expect(await financialRecords(fresh)).toEqual(source);
    await nav(fresh, "Backup Centre");
    await expect(fresh.getByLabel("Back up automatically")).toHaveValue(
      "daily",
    );
  } finally {
    await destination.close();
  }
});

test("Drive keeps the pending backup on provider failure and rejects a corrupted read-back", async ({
  page,
  googleDrive,
}) => {
  await account(page, "TEST failure account");
  await nav(page, "Backup Centre");
  await connect(page);
  googleDrive.uploadStatus = 503;
  await turnOn(page);
  await expect(page.getByRole("alert")).toBeVisible();
  expect([...googleDrive.files.values()].filter((f) => !f.folder)).toHaveLength(
    0,
  );
  expect(await optionalStorage(page)).toContain('"pending"');

  googleDrive.uploadStatus = 200;
  googleDrive.corruptReadback = true;
  await page.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("didn't match");
  const files = () => [...googleDrive.files.values()].filter((f) => !f.folder);
  expect(files().every((f) => f.appProperties.verified !== "true")).toBe(true);

  googleDrive.corruptReadback = false;
  await page.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(page.locator("#backup-progress")).toHaveText(/^Today, /);
  expect(files()).toHaveLength(1);
  expect(files()[0].appProperties.verified).toBe("true");
});

test("cancelled sign-in and a different Google account leave records and the linked account unchanged", async ({
  page,
  googleDrive,
}) => {
  await account(page, "TEST cancellation account");
  const before = await financialRecords(page);
  await nav(page, "Backup Centre");
  googleDrive.popupError = "popup_closed";
  await page
    .getByRole("button", { name: "Connect Google Drive", exact: true })
    .click();
  await expect(page.getByRole("alert")).toContainText("cancelled");
  await expect(
    page.getByRole("button", { name: "Connect Google Drive", exact: true }),
  ).toBeVisible();
  expect(await financialRecords(page)).toEqual(before);

  googleDrive.popupError = "";
  await connect(page);
  await turnOn(page);
  await expect(page.locator("#backup-progress")).toHaveText(/^Today, /);

  await page.reload();
  await nav(page, "Backup Centre");
  googleDrive.owner = "someone-else";
  await page.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Sign in with synthetic-owner@example.test",
  );
  googleDrive.owner = "synthetic-owner";
  await page.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(page.getByText("Backed up to Google Drive.")).toBeVisible();
  expect(await financialRecords(page)).toEqual(before);
});

test("Overview shows backup status and backs up in one tap", async ({
  page,
  googleDrive,
}) => {
  await account(page, "TEST overview account");
  const card = page.getByRole("region", { name: "Backup", exact: true });
  await expect(card.getByText("Backup off", { exact: true })).toBeVisible();
  await card
    .getByRole("button", { name: "Turn on backup", exact: true })
    .click();
  await connect(page);
  await turnOn(page);
  await expect(page.locator("#backup-progress")).toHaveText(/^Today, /);
  await nav(page, "Overview");
  await expect(card.getByText("Backed up", { exact: true })).toBeVisible();

  // Signed out of Google after a reload is normal: nothing changed, so no prompt.
  await page.reload();
  await expect(card.getByText("Backed up", { exact: true })).toBeVisible();
  await expect(page.locator(".backup-reminder")).toHaveCount(0);

  // With automatic backup off, a new change offers a one-tap sign-in and backup.
  await nav(page, "Backup Centre");
  await page.getByRole("button", { name: "Back up now", exact: true }).click();
  await expect(page.getByText("Backed up to Google Drive.")).toBeVisible();
  await page.getByLabel("Back up automatically").selectOption("off");
  await page.reload();
  await nav(page, "Accounts");
  await page.getByRole("button", { name: "Add account", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name", { exact: true }).fill("TEST second account");
  await dialog.getByLabel("Opening balance", { exact: true }).fill("10");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await nav(page, "Overview");
  const backUp = card.getByRole("button", { name: "Back up now", exact: true });
  await expect(backUp).toBeVisible();
  await backUp.click();
  await expect(card.getByText("Backed up", { exact: true })).toBeVisible();
  expect(
    [...googleDrive.files.values()].filter(
      (f) => !f.folder && f.appProperties.verified === "true",
    ),
  ).toHaveLength(3);
});
