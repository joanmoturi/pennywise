import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BackupHealthCard, BackupReminder } from "../src/backup-health-ui";
import { backupQueue, cloudBackup, cloudConfig } from "../src/cloud-backup";
import { fixture } from "./fixtures";

const app = {
  state: fixture(),
  navigate: vi.fn(),
  notify: vi.fn(),
  repo: {},
};
vi.mock("../src/context", () => ({ useApp: () => app }));
vi.mock("../src/drive-backup", async (original) => ({
  ...(await original<typeof import("../src/drive-backup")>()),
  GOOGLE_CLIENT_ID: "synthetic-client.apps.googleusercontent.com",
}));
vi.mock("../src/cloud-backup", async (original) => ({
  ...(await original<typeof import("../src/cloud-backup")>()),
  cloudConfig: vi.fn(),
  backupQueue: vi.fn(),
}));
const account = { id: "synthetic-owner", email: "synthetic@example.test" };
beforeEach(() => {
  app.state = fixture();
  app.navigate.mockClear();
  app.notify.mockClear();
  vi.mocked(cloudConfig).mockResolvedValue({
    provider: "google",
    deviceId: "synthetic",
    owner: account.id,
    email: account.email,
    frequency: "off",
    retention: 10,
  });
  vi.mocked(backupQueue).mockResolvedValue({
    status: "verified",
    verifiedRevision: 0,
    latestRevision: 0,
    attempts: 0,
    retryAt: 0,
    lastAttempt: new Date().toISOString(),
    lastSuccess: new Date().toISOString(),
    lastFile: "synthetic-file",
    lastSize: 4000,
    message: "",
  });
  vi.spyOn(cloudBackup.session, "account", "get").mockReturnValue(account);
  vi.spyOn(cloudBackup, "unlocked", "get").mockReturnValue(true);
});
afterEach(() => vi.restoreAllMocks());

describe("backup status card", () => {
  it("updates as soon as local data changes and backs up in one tap", async () => {
    const view = render(<BackupHealthCard />);
    await screen.findByText("Backed up", { exact: true });
    app.state = { ...app.state, revision: 1 };
    view.rerender(<BackupHealthCard />);
    expect(
      screen.getByText("Changes not backed up", { exact: true }),
    ).toBeVisible();
    const run = vi.spyOn(cloudBackup, "run").mockImplementation(async () => {
      vi.mocked(backupQueue).mockResolvedValue({
        ...(await backupQueue()),
        lastSuccess: new Date(Date.now() + 1000).toISOString(),
      });
    });
    fireEvent.click(screen.getByRole("button", { name: "Back up now" }));
    await waitFor(() =>
      expect(app.notify).toHaveBeenCalledWith("Backed up to Google Drive."),
    );
    expect(run).toHaveBeenCalledWith(app.repo, true);
    expect(app.navigate).not.toHaveBeenCalled();
  });
  it("shows a storage failure without claiming success, and recovers on focus", async () => {
    vi.mocked(cloudConfig).mockRejectedValueOnce(
      new Error("synthetic storage failure"),
    );
    render(<BackupHealthCard />);
    await screen.findByText("Status unavailable", { exact: true });
    fireEvent.focus(window);
    await waitFor(() =>
      expect(screen.getByText("Backed up", { exact: true })).toBeVisible(),
    );
  });
});

describe("backup banner", () => {
  it("stays hidden while backup is healthy", async () => {
    const { container } = render(<BackupReminder />);
    await waitFor(() => expect(cloudConfig).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
  it("stays hidden while signed out of Google if nothing is due", async () => {
    vi.spyOn(cloudBackup.session, "account", "get").mockReturnValue(undefined);
    const { container } = render(<BackupReminder />);
    await waitFor(() => expect(cloudConfig).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
  it("signs in and backs up in one tap when a backup is due", async () => {
    let signedIn: typeof account | undefined;
    vi.spyOn(cloudBackup.session, "account", "get").mockImplementation(
      () => signedIn,
    );
    const connect = vi
      .spyOn(cloudBackup.session, "connect")
      .mockImplementation(async () => (signedIn = account));
    const run = vi.spyOn(cloudBackup, "run").mockImplementation(async () => {
      vi.mocked(backupQueue).mockResolvedValue({
        ...(await backupQueue()),
        status: "verified",
        lastSuccess: new Date().toISOString(),
      });
    });
    app.state = { ...app.state, revision: 3 };
    vi.mocked(backupQueue).mockResolvedValue({
      ...(await backupQueue()),
      lastSuccess: new Date(Date.now() - 3 * 86400000).toISOString(),
    });
    render(<BackupReminder />);
    expect(
      await screen.findByText("Backup: changes not backed up."),
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Back up now" }));
    await waitFor(() =>
      expect(app.notify).toHaveBeenCalledWith("Backed up to Google Drive."),
    );
    expect(connect).toHaveBeenCalledWith(account.email);
    expect(run).toHaveBeenCalledWith(app.repo, true);
  });
});
