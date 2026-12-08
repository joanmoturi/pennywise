import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createCloudBackup,
  deriveWrappingKey,
  inspectCloudBackup,
  newRecoveryKey,
  rewrapCloudBackup,
} from "../src/cloud-crypto";
import { decodeBackup, encryptBackup } from "../src/backup";
import { auxiliaryRead, auxiliaryUpdate } from "../src/auxiliary-storage";
import {
  CloudBackupController,
  backupDue,
  backupQueue,
  cloudConfig,
  configureCloud,
  type BackupQueue,
  type CloudConfig,
} from "../src/cloud-backup";
import { DriveError, DriveBackups, type BackupFile } from "../src/drive-backup";
import { openDatabase, Repository } from "../src/storage";
import { fixture, tx } from "./fixtures";

const passphrase = "synthetic private passphrase";
const deviceId = "8f09e87b-e9fa-4dfe-8c34-f30f6c1a3178";
const account = { id: "owner", email: "synthetic@example.test" };
const DAY = 24 * 3600 * 1000;
function backupFile(
  id: string,
  createdTime: string,
  extra: Partial<BackupFile> = {},
): BackupFile {
  return {
    id,
    size: 100,
    createdTime,
    backupId: crypto.randomUUID(),
    verified: true,
    protected: false,
    ...extra,
  };
}
const file = backupFile("synthetic-file", "2026-11-10T12:00:00Z");
beforeEach(async () => {
  await auxiliaryUpdate("cloud-config", () => ({
    provider: "google",
    deviceId,
    owner: "owner",
    email: account.email,
    frequency: "daily",
    retention: 2,
  }));
  await auxiliaryUpdate("cloud-queue", () => undefined);
  await auxiliaryUpdate("cloud-key", () => undefined);
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  vi.stubGlobal(
    "navigator",
    Object.assign(Object.create(navigator), {
      locks: {
        request: async (
          _name: string,
          _options: unknown,
          run: (lock: object) => Promise<void>,
        ) => run({}),
      },
    }),
  );
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
describe("cloud authenticated encryption", () => {
  it("round-trips complete financial relationships on another simulated device and manual import", async () => {
    const state = fixture();
    state.transactions.push(tx("income", "123.45"));
    const text = await createCloudBackup(state, passphrase, deviceId);
    expect(text).not.toContain("TEST");
    expect((await inspectCloudBackup(text, passphrase)).state).toEqual(state);
    expect(await decodeBackup(text, passphrase)).toEqual(state);
  });
  it("uses fresh keys, salt and IV and supports independent recovery", async () => {
    const recovery = newRecoveryKey();
    const state = fixture();
    const first = await createCloudBackup(
      state,
      passphrase,
      deviceId,
      recovery,
    );
    const second = await createCloudBackup(
      state,
      passphrase,
      deviceId,
      recovery,
    );
    expect(JSON.parse(first).iv).not.toEqual(JSON.parse(second).iv);
    expect(JSON.parse(first).password.salt).not.toEqual(
      JSON.parse(second).password.salt,
    );
    expect((await inspectCloudBackup(first, recovery, true)).state).toEqual(
      state,
    );
  });
  it("backs up data holding empty (undefined) fields, as stored on a phone", async () => {
    const state = fixture();
    // IndexedDB keeps keys whose value is undefined; JSON files drop them.
    (state.settings as Record<string, unknown>).netWorthExcludes = undefined;
    const text = await createCloudBackup(state, passphrase, deviceId);
    await expect(inspectCloudBackup(text, passphrase)).resolves.toBeTruthy();
  });
  it("says a backup made before the recovery key needs the password, not that it's damaged", async () => {
    const text = await createCloudBackup(fixture(), passphrase, deviceId);
    await expect(
      inspectCloudBackup(text, newRecoveryKey(), true),
    ).rejects.toThrow(/made before you created a recovery key/);
  });
  it("rejects wrong passphrases, corrupted ciphertext, changed metadata and unsupported versions", async () => {
    const text = await createCloudBackup(fixture(), passphrase, deviceId);
    await expect(
      inspectCloudBackup(text, "wrong synthetic phrase"),
    ).rejects.toThrow(/doesn't open|couldn't be opened/);
    for (const change of [
      (e: Record<string, unknown>) => {
        e.data = "AAAA";
      },
      (e: Record<string, unknown>) => {
        (e.metadata as Record<string, unknown>).revision = 100;
      },
      (e: Record<string, unknown>) => {
        (e.metadata as Record<string, unknown>).format = "v99";
      },
      (e: Record<string, unknown>) => {
        e.iv = "AAAA";
      },
      (e: Record<string, unknown>) => {
        (e.password as Record<string, unknown>).salt = "AAAA";
      },
      (e: Record<string, unknown>) => {
        (e.metadata as Record<string, unknown>).iterations = 1;
      },
    ]) {
      const envelope = JSON.parse(text);
      change(envelope);
      await expect(
        inspectCloudBackup(JSON.stringify(envelope), passphrase),
      ).rejects.toThrow();
    }
  });
  it("rewraps only the data key without changing payload and retains the original readable version", async () => {
    const state = fixture();
    const original = await createCloudBackup(state, passphrase, deviceId);
    const changed = await rewrapCloudBackup(
      original,
      passphrase,
      "new synthetic passphrase",
    );
    expect(JSON.parse(changed).data).toBe(JSON.parse(original).data);
    expect(
      (await inspectCloudBackup(changed, "new synthetic passphrase")).state,
    ).toEqual(state);
    await expect(inspectCloudBackup(changed, passphrase)).rejects.toThrow();
    expect((await inspectCloudBackup(original, passphrase)).state).toEqual(
      state,
    );
  });
  it("keeps existing manual encrypted backups readable and rejects oversized or invalid files", async () => {
    const state = fixture();
    expect(
      await decodeBackup(await encryptBackup(state, passphrase), passphrase),
    ).toEqual(state);
    await expect(inspectCloudBackup("{", passphrase)).rejects.toThrow();
    await expect(
      createCloudBackup(fixture(), "short", deviceId),
    ).rejects.toThrow(/12/);
    await expect(
      inspectCloudBackup(" ".repeat(50_000_001), passphrase),
    ).rejects.toThrow(/50 MB/);
  });
  it("encrypts and validates a larger synthetic attached-receipt payload", async () => {
    const state = fixture();
    const transaction = tx("expense", "1");
    transaction.receipt = {
      name: "synthetic.pdf",
      mime: "application/pdf",
      data: "data:application/pdf;base64," + "A".repeat(1_000_000),
    };
    state.transactions.push(transaction);
    const text = await createCloudBackup(state, passphrase, deviceId);
    expect((await inspectCloudBackup(text, passphrase)).state).toEqual(state);
  });
});
describe("remembered device key", () => {
  it("encrypts with a stored non-extractable key that the passphrase alone still opens", async () => {
    const state = fixture();
    const key = await deriveWrappingKey(passphrase);
    expect(key.key.extractable).toBe(false);
    const first = await createCloudBackup(state, key, deviceId);
    const second = await createCloudBackup(state, key, deviceId);
    expect(JSON.parse(first).iv).not.toEqual(JSON.parse(second).iv);
    expect((await inspectCloudBackup(first, passphrase)).state).toEqual(state);
    expect((await inspectCloudBackup(second, key)).state).toEqual(state);
    await expect(
      inspectCloudBackup(first, "wrong synthetic phrase"),
    ).rejects.toThrow(/doesn't open|couldn't be opened/);
  });
  it("does not open backups made under another passphrase's key", async () => {
    const other = await createCloudBackup(
      fixture(),
      "another synthetic passphrase",
      deviceId,
    );
    await expect(
      inspectCloudBackup(other, await deriveWrappingKey(passphrase)),
    ).rejects.toThrow(/doesn't open|couldn't be opened/);
  });
});
describe("backup schedule", () => {
  const config = { frequency: "daily" } as CloudConfig;
  const queue = (change: Partial<BackupQueue>) =>
    ({
      retryAt: 0,
      latestRevision: 5,
      verifiedRevision: 4,
      lastSuccess: new Date(0).toISOString(),
      ...change,
    }) as BackupQueue;
  const now = Date.parse("2026-12-06T12:00:00Z");
  it("is due once the interval has passed and data changed", () => {
    const yesterday = new Date(now - DAY).toISOString();
    const hourAgo = new Date(now - 3600000).toISOString();
    expect(backupDue(config, queue({ lastSuccess: yesterday }), now)).toBe(
      true,
    );
    expect(backupDue(config, queue({ lastSuccess: hourAgo }), now)).toBe(false);
    expect(
      backupDue(
        { frequency: "weekly" } as CloudConfig,
        queue({ lastSuccess: yesterday }),
        now,
      ),
    ).toBe(false);
    expect(backupDue(config, queue({ lastSuccess: "" }), now)).toBe(true);
  });
  it("never runs when off, unchanged, or waiting to retry; always finishes a pending upload", () => {
    expect(backupDue({ frequency: "off" } as CloudConfig, queue({}), now)).toBe(
      false,
    );
    expect(backupDue(config, queue({ verifiedRevision: 5 }), now)).toBe(false);
    expect(backupDue(config, queue({ retryAt: now + 1000 }), now)).toBe(false);
    const pending = {
      text: "x",
      revision: 5,
      backupId: deviceId,
      owner: "owner",
    };
    expect(
      backupDue(
        config,
        queue({ pending, lastSuccess: new Date(now).toISOString() }),
        now,
      ),
    ).toBe(true);
  });
  it("keeps an existing Google Drive setup: same account and history, on becomes daily", async () => {
    await auxiliaryUpdate("cloud-config", () => ({
      deviceId,
      owner: "google-sub",
      enabled: true,
      retention: 7,
    }));
    await auxiliaryUpdate("cloud-queue", () => ({
      status: "verified",
      verifiedRevision: 9,
      lastSuccess: "2026-11-01T00:00:00Z",
    }));
    expect(await cloudConfig()).toMatchObject({
      provider: "google",
      deviceId,
      owner: "google-sub",
      frequency: "daily",
      retention: 7,
    });
    expect((await backupQueue()).verifiedRevision).toBe(9);
    await auxiliaryUpdate("cloud-config", () => ({
      deviceId,
      owner: "google-sub",
      enabled: false,
    }));
    expect((await cloudConfig()).frequency).toBe("off");
  });
});
async function setupController() {
  const db = await openDatabase(`TEST-cloud-${crypto.randomUUID()}`);
  const repo = new Repository(db);
  await repo.restore(fixture());
  const controller = new CloudBackupController();
  vi.spyOn(controller.session, "account", "get").mockReturnValue(account);
  vi.spyOn(DriveBackups.prototype, "list").mockResolvedValue([]);
  let uploaded = "";
  const upload = vi
    .spyOn(DriveBackups.prototype, "upload")
    .mockImplementation(async (text) => {
      uploaded = text;
      return { ...file, verified: false };
    });
  vi.spyOn(DriveBackups.prototype, "download").mockImplementation(
    async () => uploaded,
  );
  const verified = vi
    .spyOn(DriveBackups.prototype, "markVerified")
    .mockImplementation(async (f) => ({ ...f, verified: true }));
  const remove = vi.spyOn(DriveBackups.prototype, "remove").mockResolvedValue();
  await controller.setPassphrase(passphrase, passphrase, repo);
  return { db, repo, controller, upload, verified, remove };
}
describe("scheduled Google Drive backup engine", () => {
  it("uploads ciphertext, downloads and authenticates before marking success; avoids unchanged duplicates", async () => {
    const { db, repo, controller, upload, verified } = await setupController();
    try {
      await controller.run(repo);
      expect(upload).toHaveBeenCalledTimes(1);
      expect(upload.mock.calls[0][0]).not.toContain("TEST");
      expect(verified).toHaveBeenCalledTimes(1);
      const queue = await backupQueue();
      expect(queue.status).toBe("verified");
      expect(queue.pending).toBeUndefined();
      expect(queue.verifiedRevision).toBe((await repo.read()).revision);
      await controller.run(repo);
      expect(upload).toHaveBeenCalledTimes(1);
    } finally {
      db.close();
    }
  });
  it("waits for the schedule after a recent backup, but Back up now runs immediately", async () => {
    const { db, repo, controller, upload } = await setupController();
    try {
      await controller.run(repo);
      await repo.update("Synthetic change", (state) =>
        state.transactions.push(tx("income", "1")),
      );
      await controller.run(repo);
      expect(upload).toHaveBeenCalledTimes(1);
      await controller.run(repo, true);
      expect(upload).toHaveBeenCalledTimes(2);
    } finally {
      db.close();
    }
  });
  it("runs a due backup once the interval passes", async () => {
    const { db, repo, controller, upload } = await setupController();
    try {
      await controller.run(repo);
      await repo.update("Synthetic change", (state) =>
        state.transactions.push(tx("income", "1")),
      );
      await auxiliaryUpdate("cloud-queue", (q) => ({
        ...(q as BackupQueue),
        lastSuccess: new Date(Date.now() - DAY - 1000).toISOString(),
      }));
      await controller.run(repo);
      expect(upload).toHaveBeenCalledTimes(2);
    } finally {
      db.close();
    }
  });
  it("retains encrypted pending payload and earlier backups after failed upload, with bounded exponential retry", async () => {
    const { db, repo, controller, upload, remove } = await setupController();
    try {
      upload.mockRejectedValue(
        new DriveError("transient", "Network unavailable"),
      );
      await controller.run(repo);
      const queue = await backupQueue();
      expect(queue.status).toBe("retry scheduled");
      expect(queue.pending?.text).toBeTruthy();
      expect(queue.verifiedRevision).toBe(-1);
      expect(queue.retryAt).toBeGreaterThan(Date.now());
      expect(remove).not.toHaveBeenCalled();
      await controller.run(repo);
      expect(upload).toHaveBeenCalledTimes(1);
    } finally {
      db.close();
    }
  });
  it("does not mark verified or prune when uploaded bytes fail integrity", async () => {
    const { db, repo, controller, verified, remove } = await setupController();
    try {
      vi.mocked(DriveBackups.prototype.download).mockResolvedValue("{}");
      await expect(controller.run(repo, true)).rejects.toThrow(/didn't match/);
      expect((await backupQueue()).pending).toBeDefined();
      expect(verified).not.toHaveBeenCalled();
      expect(remove).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });
  it("retains writes made during upload as dirty for another backup", async () => {
    const { db, repo, controller, upload } = await setupController();
    try {
      const original = upload.getMockImplementation()!;
      upload.mockImplementation(async (...args) => {
        await repo.update("Synthetic concurrent transaction", (state) =>
          state.transactions.push(tx("income", "1")),
        );
        return original(...args);
      });
      await controller.run(repo);
      const queue = await backupQueue();
      expect(queue.latestRevision).toBeGreaterThan(queue.verifiedRevision);
    } finally {
      db.close();
    }
  });
  it("remembers the key after restart, and needs a Google sign-in rather than the passphrase", async () => {
    const { db, repo, controller, upload } = await setupController();
    try {
      await controller.run(repo);
      await repo.update("Synthetic offline write", (state) =>
        state.transactions.push(tx("income", "1")),
      );
      const restarted = new CloudBackupController();
      const signedIn = vi
        .spyOn(restarted.session, "account", "get")
        .mockReturnValue(undefined);
      await restarted.run(repo, true).catch(() => undefined);
      expect((await backupQueue()).status).toBe("authorization required");
      expect(restarted.unlocked).toBe(true);
      signedIn.mockReturnValue(account);
      await restarted.run(repo, true);
      expect((await backupQueue()).status).toBe("verified");
      expect(upload).toHaveBeenCalledTimes(2);
      expect((await repo.read()).transactions).toHaveLength(1);
    } finally {
      db.close();
    }
  });
  it("stores only a non-extractable key, never the passphrase", async () => {
    const { db } = await setupController();
    try {
      const stored = await auxiliaryRead<{ password: { key: CryptoKey } }>(
        "cloud-key",
        undefined as never,
      );
      expect(stored.password.key.extractable).toBe(false);
      expect(JSON.stringify(stored)).not.toContain(passphrase);
    } finally {
      db.close();
    }
  });
  it("requires the existing passphrase when Drive already has backups", async () => {
    const { db, repo, controller } = await setupController();
    try {
      const existing = await createCloudBackup(fixture(), passphrase, deviceId);
      vi.mocked(DriveBackups.prototype.list).mockResolvedValue([file]);
      vi.mocked(DriveBackups.prototype.download).mockResolvedValue(existing);
      await expect(
        controller.setPassphrase(
          "different synthetic phrase",
          "different synthetic phrase",
          repo,
        ),
      ).rejects.toThrow(/existing Google Drive backups/);
      await controller.setPassphrase(passphrase, passphrase, repo);
      expect(controller.unlocked).toBe(true);
    } finally {
      db.close();
    }
  });
  it("replaces a waiting backup the current key can't open instead of failing forever", async () => {
    // A backup queued by an earlier version: same passphrase, but its own salt.
    const stale = await createCloudBackup(fixture(), passphrase, deviceId);
    const pending = {
      text: stale,
      backupId: JSON.parse(stale).metadata.backupId as string,
      revision: 1,
      owner: (await cloudConfig()).owner,
    };
    await auxiliaryUpdate<BackupQueue>("cloud-queue", (q) => ({
      ...(q as BackupQueue),
      pending,
    }));
    const { db, repo, controller, upload } = await setupController();
    try {
      // Setting the password drops the old waiting copy...
      expect((await backupQueue()).pending).toBeUndefined();
      // ...and one queued later (e.g. by another tab) is rebuilt, not retried forever.
      await auxiliaryUpdate<BackupQueue>("cloud-queue", (q) => ({
        ...(q as BackupQueue),
        pending,
      }));
      await controller.run(repo, true);
      const queue = await backupQueue();
      expect(queue.status).toBe("verified");
      expect(upload.mock.calls[0][0]).not.toBe(stale);
      expect(queue.verifiedRevision).toBe((await repo.read()).revision);
    } finally {
      db.close();
    }
  });
  it("does not retry authorization failures or upload to another account", async () => {
    const { db, repo, controller, upload } = await setupController();
    try {
      vi.spyOn(controller.session, "account", "get").mockReturnValue({
        id: "other",
        email: "other@example.test",
      });
      await controller.run(repo);
      expect((await backupQueue()).status).toBe("authorization required");
      expect(upload).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });
  it("backup turned off and a forgotten key never upload", async () => {
    const { db, repo, controller, upload } = await setupController();
    try {
      await configureCloud({ frequency: "off" });
      await controller.run(repo);
      expect(upload).not.toHaveBeenCalled();
      await controller.forgetKeys();
      await controller.run(repo, true);
      expect((await backupQueue()).status).toBe("encryption required");
      expect(upload).not.toHaveBeenCalled();
    } finally {
      db.close();
    }
  });
  it("adds a recovery key that opens every later backup", async () => {
    const { db, repo, controller, upload } = await setupController();
    try {
      const recovery = newRecoveryKey();
      await controller.addRecoveryKey(recovery);
      await controller.run(repo, true);
      const text = upload.mock.calls[0][0];
      expect((await inspectCloudBackup(text, recovery, true)).state).toEqual(
        await repo.read().then((s) => ({ ...s, revision: s.revision })),
      );
    } finally {
      db.close();
    }
  });
  it("retains recent, monthly and manual versions and only prunes after verification", async () => {
    const { db, repo, controller, verified, remove } = await setupController();
    try {
      vi.mocked(DriveBackups.prototype.list).mockResolvedValue([
        file,
        backupFile("recent", "2026-11-09T12:00:00Z"),
        backupFile("monthly", "2026-10-30T12:00:00Z"),
        backupFile("prunable", "2026-10-20T12:00:00Z"),
        backupFile("manual", "2026-10-10T12:00:00Z", { protected: true }),
        backupFile("unverified", "2026-10-05T12:00:00Z", { verified: false }),
      ]);
      await controller.run(repo);
      expect(remove.mock.calls.map(([file]) => file.id)).toEqual(["prunable"]);
      expect(verified.mock.invocationCallOrder[0]).toBeLessThan(
        remove.mock.invocationCallOrder[0],
      );
    } finally {
      db.close();
    }
  });
  it("pruning failure never converts a verified upload into a failed backup", async () => {
    const { db, repo, controller, remove } = await setupController();
    try {
      vi.mocked(DriveBackups.prototype.list).mockResolvedValue([
        file,
        backupFile("recent", "2026-11-09T12:00:00Z"),
        backupFile("old", "2026-11-08T12:00:00Z"),
      ]);
      remove.mockRejectedValue(new Error("quota"));
      await controller.run(repo);
      expect((await backupQueue()).status).toBe("verified");
      expect((await backupQueue()).pending).toBeUndefined();
    } finally {
      db.close();
    }
  });
});
