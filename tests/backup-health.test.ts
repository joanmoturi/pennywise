import { describe, expect, it } from "vitest";
import {
  backupHealth,
  backupTime,
  type BackupHealthInput,
} from "../src/backup-health";

const now = Date.parse("2026-12-06T12:00:00Z");
const hourAgo = new Date(now - 3600000).toISOString();
function input(): BackupHealthInput {
  return {
    config: {
      provider: "google",
      deviceId: "synthetic",
      owner: "synthetic-owner",
      email: "synthetic@example.test",
      frequency: "daily",
      retention: 10,
    },
    queue: {
      status: "verified",
      verifiedRevision: 4,
      latestRevision: 4,
      attempts: 0,
      retryAt: 0,
      lastAttempt: hourAgo,
      lastSuccess: hourAgo,
      lastFile: "synthetic-file",
      lastSize: 4000,
      message: "",
    },
    revision: 4,
    configured: true,
    connected: true,
    unlocked: true,
    online: true,
    now,
  };
}

describe("backup status", () => {
  it("reports a current backup without warning", () => {
    expect(backupHealth(input())).toMatchObject({
      label: "Backed up",
      warning: false,
      active: true,
    });
  });
  it("treats recent changes as normal until the next scheduled backup", () => {
    const value = input();
    value.revision = 5;
    expect(backupHealth(value)).toMatchObject({
      label: "Backed up",
      warning: false,
    });
    expect(backupHealth(value).message).toMatch(/Next backup within a day/);
  });
  it("warns when a scheduled backup is well overdue", () => {
    const value = input();
    value.revision = 5;
    value.queue.lastSuccess = new Date(now - 3 * 86400000).toISOString();
    expect(backupHealth(value)).toMatchObject({
      label: "Backup due",
      warning: true,
    });
  });
  it("warns about unsaved changes when automatic backup is off", () => {
    const value = input();
    value.revision = 5;
    value.config.frequency = "off";
    expect(backupHealth(value).label).toBe("Changes not backed up");
  });
  it("does not treat an in-flight upload as backed up", () => {
    const value = input();
    value.queue.status = "uploading";
    expect(backupHealth(value).label).toBe("Backing up…");
  });
  it("doesn't nag about Google sign-in unless a backup is due", () => {
    const signedOut = input();
    signedOut.connected = false;
    expect(backupHealth(signedOut)).toMatchObject({
      label: "Backed up",
      warning: false,
    });
    signedOut.revision = 5;
    signedOut.queue.latestRevision = 5;
    expect(backupHealth(signedOut).warning).toBe(false);
    signedOut.queue.lastSuccess = new Date(now - 25 * 3600000).toISOString();
    expect(backupHealth(signedOut)).toMatchObject({
      label: "Backup due",
      action: "Back up now",
      warning: true,
      quick: true,
    });
  });
  it("asks for the passphrase when this device doesn't have it", () => {
    const locked = input();
    locked.unlocked = false;
    expect(backupHealth(locked)).toMatchObject({
      label: "Passphrase needed",
      quick: false,
    });
  });
  it("surfaces failures and scheduled retries", () => {
    const failed = input();
    failed.queue.status = "failed";
    failed.queue.message = "Your Drive is full.";
    expect(backupHealth(failed)).toMatchObject({
      label: "Backup failed",
      message: "Your Drive is full.",
      quick: true,
    });
    const retry = input();
    retry.queue.status = "retry scheduled";
    expect(backupHealth(retry).label).toBe("Will retry");
  });
  it("distinguishes offline with and without a previous backup", () => {
    const value = input();
    value.online = false;
    expect(backupHealth(value).warning).toBe(false);
    value.queue.lastSuccess = "";
    expect(backupHealth(value).warning).toBe(true);
  });
  it("shows backup as off when not set up or not available", () => {
    const off = input();
    off.config.owner = "";
    expect(backupHealth(off)).toMatchObject({
      label: "Backup off",
      active: false,
    });
    const unavailable = input();
    unavailable.configured = false;
    expect(backupHealth(unavailable)).toMatchObject({
      label: "Backup off",
      active: false,
    });
  });
  it("formats backup times briefly", () => {
    expect(backupTime(hourAgo, now)).toMatch(/^Today, /);
    expect(backupTime(new Date(now - 86400000).toISOString(), now)).toMatch(
      /^Yesterday, /,
    );
    expect(backupTime("2026-11-02T10:00:00Z", now)).toMatch(/2026/);
    expect(backupTime("", now)).toBe("Never");
  });
});
