import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DriveBackupPanel } from "../src/cloud-backup-ui";
import { cloudBackup, cloudConfig } from "../src/cloud-backup";
import { auxiliaryUpdate } from "../src/auxiliary-storage";
import { openDatabase, Repository } from "../src/storage";
import type { DriveAccount } from "../src/drive-backup";
import type { useApp } from "../src/context";
import { fixture } from "./fixtures";

vi.mock("../src/context", () => ({ useApp: () => app }));
vi.mock("../src/drive-backup", async (original) => ({
  ...(await original<typeof import("../src/drive-backup")>()),
  GOOGLE_CLIENT_ID: "synthetic-client.apps.googleusercontent.com",
}));

let app: Pick<
  ReturnType<typeof useApp>,
  "repo" | "state" | "notify" | "confirm" | "mutate"
>;
let db: IDBDatabase;
let signedIn: DriveAccount | undefined;
let unlocked = false;
const account = { id: "synthetic-owner", email: "synthetic@example.test" };
const passphrase = "synthetic backup passphrase";

beforeEach(async () => {
  db = await openDatabase(`TEST-cloud-ui-${crypto.randomUUID()}`);
  const repo = new Repository(db);
  await repo.restore(fixture());
  app = {
    repo,
    state: await repo.read(),
    notify: vi.fn(),
    confirm: vi.fn(),
    mutate: vi.fn(),
  };
  await auxiliaryUpdate("cloud-config", () => ({
    provider: "google",
    deviceId: crypto.randomUUID(),
    owner: "",
    email: "",
    frequency: "off",
    retention: 10,
  }));
  await auxiliaryUpdate("cloud-queue", () => undefined);
  signedIn = undefined;
  unlocked = false;
  vi.spyOn(cloudBackup.session, "account", "get").mockImplementation(
    () => signedIn,
  );
  vi.spyOn(cloudBackup.session, "connect").mockImplementation(async () => {
    signedIn = account;
    return account;
  });
  vi.spyOn(cloudBackup.session, "disconnect").mockImplementation(async () => {
    signedIn = undefined;
  });
  vi.spyOn(cloudBackup, "files").mockResolvedValue([]);
  vi.spyOn(cloudBackup, "loadKeys").mockImplementation(async () => unlocked);
  vi.spyOn(cloudBackup, "unlocked", "get").mockImplementation(() => unlocked);
  vi.spyOn(cloudBackup, "setPassphrase").mockImplementation(async () => {
    unlocked = true;
  });
  vi.spyOn(cloudBackup, "forgetKeys").mockImplementation(async () => {
    unlocked = false;
  });
  vi.spyOn(cloudBackup, "run").mockImplementation(async () => {
    await auxiliaryUpdate("cloud-queue", () => ({
      status: "verified",
      lastSuccess: new Date().toISOString(),
      lastSize: 2048,
    }));
  });
});
afterEach(() => {
  db.close();
  vi.restoreAllMocks();
});
async function connect() {
  const button = await screen.findByRole("button", {
    name: "Connect Google Drive",
  });
  fireEvent.click(button);
  await screen.findByLabelText("Backup password");
}
async function turnOn() {
  fireEvent.change(screen.getByLabelText("Backup password"), {
    target: { value: passphrase },
  });
  fireEvent.click(screen.getByRole("button", { name: "Turn on backup" }));
}

describe("Google Drive backup screen", () => {
  it("connects, sets the passphrase once, turns on daily backup and confirms the first backup", async () => {
    render(<DriveBackupPanel />);
    await connect();
    expect((await cloudConfig()).owner).toBe(account.id);
    expect(cloudBackup.run).not.toHaveBeenCalled();
    await turnOn();
    await waitFor(() =>
      expect(app.notify).toHaveBeenCalledWith("Backed up to Google Drive."),
    );
    expect(cloudBackup.setPassphrase).toHaveBeenCalledWith(
      passphrase,
      passphrase,
      app.repo,
      undefined,
    );
    expect(cloudBackup.run).toHaveBeenCalledWith(app.repo, true);
    expect((await cloudConfig()).frequency).toBe("daily");
    expect(await screen.findByText(/^Today, /)).toBeVisible();
    expect(screen.getByLabelText("Back up automatically")).toHaveValue("daily");
  });
  it("on a new device finds the existing backup and restores it instead of overwriting it", async () => {
    const backup = {
      id: "file-1",
      size: 2048,
      createdTime: new Date().toISOString(),
      backupId: crypto.randomUUID(),
      verified: true,
      protected: false,
    };
    vi.mocked(cloudBackup.files).mockResolvedValue([backup]);
    const state = await app.repo.read();
    const download = vi
      .spyOn(cloudBackup, "downloadFile")
      .mockResolvedValue("ciphertext");
    const open = vi.spyOn(cloudBackup, "open").mockResolvedValue({
      state,
      createdAt: backup.createdTime,
      appVersion: "test",
      integrityVerified: true,
    });
    render(<DriveBackupPanel />);
    await connect();
    expect(
      screen.getByRole("heading", { name: "Restore your backup" }),
    ).toBeVisible();
    fireEvent.change(screen.getByLabelText("Backup password"), {
      target: { value: passphrase },
    });
    fireEvent.click(screen.getByRole("button", { name: "Restore my data" }));
    expect(
      await screen.findByRole("button", { name: "Replace my data" }),
    ).toBeVisible();
    expect(download).toHaveBeenCalledWith(backup);
    expect(open).toHaveBeenCalledWith("ciphertext", passphrase, false);
    expect(cloudBackup.run).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Replace my data" }));
    expect(app.confirm).toHaveBeenCalled();
  });
  it("restores with a recovery key when the old password is lost, then sets a new password", async () => {
    const backup = {
      id: "file-1",
      size: 2048,
      createdTime: new Date().toISOString(),
      backupId: crypto.randomUUID(),
      verified: true,
      protected: false,
    };
    vi.mocked(cloudBackup.files).mockResolvedValue([backup]);
    const state = await app.repo.read();
    vi.spyOn(cloudBackup, "downloadFile").mockResolvedValue("ciphertext");
    const open = vi.spyOn(cloudBackup, "open").mockResolvedValue({
      state,
      createdAt: backup.createdTime,
      appVersion: "test",
      integrityVerified: true,
    });
    const key = "ab".repeat(32);
    render(<DriveBackupPanel />);
    await connect();
    fireEvent.click(
      screen.getByRole("button", { name: "Forgot it? Use recovery key" }),
    );
    fireEvent.change(screen.getByLabelText("Recovery key"), {
      target: { value: ` ${key.toUpperCase()} ` },
    });
    fireEvent.change(screen.getByLabelText("New backup password"), {
      target: { value: passphrase },
    });
    fireEvent.click(screen.getByRole("button", { name: "Restore my data" }));
    expect(
      await screen.findByRole("button", { name: "Replace my data" }),
    ).toBeVisible();
    expect(cloudBackup.setPassphrase).toHaveBeenCalledWith(
      passphrase,
      passphrase,
      app.repo,
      key,
    );
    expect(open).toHaveBeenCalledWith("ciphertext", key, true);
  });
  it("changes the automatic schedule", async () => {
    unlocked = true;
    signedIn = account;
    await auxiliaryUpdate("cloud-config", (c) => ({
      ...(c as object),
      owner: account.id,
      email: account.email,
      frequency: "daily",
    }));
    render(<DriveBackupPanel />);
    const select = await screen.findByLabelText("Back up automatically");
    fireEvent.change(select, { target: { value: "weekly" } });
    await waitFor(async () =>
      expect((await cloudConfig()).frequency).toBe("weekly"),
    );
  });
  it("leaves everything off and records unchanged when sign-in is cancelled", async () => {
    vi.mocked(cloudBackup.session.connect).mockRejectedValue(
      new Error("Google Drive sign-in was cancelled."),
    );
    const before = await app.repo.read();
    render(<DriveBackupPanel />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Connect Google Drive" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Google Drive sign-in was cancelled.",
    );
    expect(await cloudConfig()).toMatchObject({ owner: "", frequency: "off" });
    expect(cloudBackup.run).not.toHaveBeenCalled();
    expect(await app.repo.read()).toEqual(before);
  });
  it("keeps the original account when a different one signs in", async () => {
    unlocked = true;
    await auxiliaryUpdate("cloud-config", (c) => ({
      ...(c as object),
      owner: account.id,
      email: account.email,
      frequency: "daily",
    }));
    vi.mocked(cloudBackup.session.connect).mockImplementation(async () => {
      signedIn = { id: "someone-else", email: "other@example.test" };
      return signedIn;
    });
    render(<DriveBackupPanel />);
    fireEvent.click(await screen.findByRole("button", { name: "Back up now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      `Sign in with ${account.email}`,
    );
    expect(cloudBackup.session.connect).toHaveBeenCalledWith(account.email);
    expect((await cloudConfig()).owner).toBe(account.id);
    expect(cloudBackup.session.disconnect).toHaveBeenCalled();
  });
  it("reports a failed first backup without claiming success", async () => {
    vi.mocked(cloudBackup.run).mockImplementation(async () => {
      await auxiliaryUpdate("cloud-queue", () => ({
        status: "retry scheduled",
        message: "Google Drive could not complete this operation.",
      }));
    });
    render(<DriveBackupPanel />);
    await connect();
    await turnOn();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Google Drive could not complete this operation.",
    );
    expect(app.notify).not.toHaveBeenCalled();
  });
});
