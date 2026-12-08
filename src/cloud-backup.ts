import { z } from "zod";
import { auxiliaryRead, auxiliaryUpdate } from "./auxiliary-storage";
import {
  createCloudBackup,
  deriveWrappingKey,
  inspectCloudBackup,
  cloudEnvelopeSchema,
  type WrappingKey,
} from "./cloud-crypto";
import {
  DriveError,
  DriveBackups,
  DriveSession,
  type BackupFile,
} from "./drive-backup";
import type { Repository } from "./storage";

export const FREQUENCIES = ["off", "daily", "weekly", "monthly"] as const;
export type Frequency = (typeof FREQUENCIES)[number];
const DAY = 24 * 3600 * 1000;
export const FREQUENCY_MS: Record<Exclude<Frequency, "off">, number> = {
  daily: DAY,
  weekly: 7 * DAY,
  monthly: 30 * DAY,
};

const configSchema = z.object({
  provider: z.literal("google"),
  deviceId: z.string().uuid(),
  owner: z.string().default(""),
  email: z.string().default(""),
  frequency: z.enum(FREQUENCIES).default("off"),
  retention: z.number().int().min(2).max(100).default(10),
});
const queueSchema = z.object({
  status: z
    .enum([
      "pending",
      "uploading",
      "uploaded",
      "verified",
      "failed",
      "retry scheduled",
      "authorization required",
      "encryption required",
    ])
    .default("pending"),
  verifiedRevision: z.number().int().default(-1),
  latestRevision: z.number().int().default(0),
  attempts: z.number().int().nonnegative().default(0),
  retryAt: z.number().default(0),
  lastAttempt: z.string().default(""),
  lastSuccess: z.string().default(""),
  lastFile: z.string().default(""),
  lastSize: z.number().default(0),
  message: z.string().default(""),
  pending: z
    .object({
      text: z.string().max(50_000_000),
      revision: z.number().int(),
      backupId: z.string().uuid(),
      owner: z.string(),
    })
    .optional(),
});
export type CloudConfig = z.infer<typeof configSchema>;
export type BackupQueue = z.infer<typeof queueSchema>;

export async function cloudConfig(): Promise<CloudConfig> {
  return auxiliaryUpdate("cloud-config", (value) => {
    const previous = (value ?? {}) as Partial<CloudConfig> & {
      enabled?: boolean;
    };
    if (previous.provider === "google") return configSchema.parse(previous);
    // Before schedules, backup was on/off. Keep the linked account; "on" becomes daily.
    return configSchema.parse({
      provider: "google",
      deviceId: previous.deviceId ?? crypto.randomUUID(),
      owner: previous.owner ?? "",
      frequency: previous.enabled ? "daily" : "off",
      ...(previous.retention ? { retention: previous.retention } : {}),
    });
  });
}
export async function configureCloud(
  change: Partial<Omit<CloudConfig, "deviceId" | "provider">>,
) {
  await cloudConfig();
  return auxiliaryUpdate("cloud-config", (value) =>
    configSchema.parse({ ...(value as CloudConfig), ...change }),
  );
}
export async function backupQueue(): Promise<BackupQueue> {
  return queueSchema.parse(
    await auxiliaryRead("cloud-queue", queueSchema.parse({})),
  );
}
async function updateQueue(change: Partial<BackupQueue>) {
  return auxiliaryUpdate("cloud-queue", (value) =>
    queueSchema.parse({ ...queueSchema.parse(value ?? {}), ...change }),
  );
}

/** Whether the schedule calls for a backup now. Unchanged data never re-uploads. */
export function backupDue(
  config: CloudConfig,
  queue: BackupQueue,
  now = Date.now(),
): boolean {
  if (config.frequency === "off" || queue.retryAt > now) return false;
  if (queue.pending) return true;
  if (queue.latestRevision === queue.verifiedRevision) return false;
  const last = Date.parse(queue.lastSuccess);
  return !Number.isFinite(last) || now - last >= FREQUENCY_MS[config.frequency];
}

interface StoredKeys {
  password: WrappingKey;
  recovery?: WrappingKey;
}
const isKey = (value: unknown): value is WrappingKey =>
  typeof value === "object" &&
  value !== null &&
  (value as WrappingKey).key instanceof CryptoKey &&
  typeof (value as WrappingKey).salt === "string";

export class CloudBackupController {
  readonly session = new DriveSession();
  private keys?: StoredKeys;
  private running = false;
  /** True when this device holds the backup encryption key. */
  get unlocked() {
    return Boolean(this.keys);
  }
  get hasRecoveryKey() {
    return Boolean(this.keys?.recovery);
  }
  async loadKeys(): Promise<boolean> {
    const stored = await auxiliaryRead<unknown>("cloud-key", undefined);
    const keys = stored as Partial<StoredKeys> | undefined;
    this.keys =
      keys && isKey(keys.password)
        ? {
            password: keys.password,
            ...(isKey(keys.recovery) ? { recovery: keys.recovery } : {}),
          }
        : undefined;
    return this.unlocked;
  }
  /** Removes the remembered key from this device. Backups in Drive are unaffected. */
  async forgetKeys() {
    this.keys = undefined;
    await auxiliaryUpdate("cloud-key", () => undefined);
  }
  async retryAfterAuthorization() {
    await updateQueue({
      retryAt: 0,
      attempts: 0,
      message: "",
      status: "pending",
    });
  }
  private async repository(): Promise<DriveBackups> {
    const config = await cloudConfig();
    if (!config.owner || this.session.account?.id !== config.owner)
      throw new DriveError(
        "authorization",
        "Sign in to Google Drive to continue backing up.",
      );
    return new DriveBackups(this.session, config.owner);
  }
  async files(): Promise<BackupFile[]> {
    return (await this.repository()).list();
  }
  async downloadFile(file: BackupFile): Promise<string> {
    return (await this.repository()).download(file);
  }
  /** Opens a downloaded backup with the remembered key, or a typed passphrase/recovery key. */
  async open(text: string, secret?: string, useRecovery = false) {
    if (secret) return inspectCloudBackup(text, secret, useRecovery);
    if (!this.keys) throw new Error("Enter your backup passphrase");
    return inspectCloudBackup(text, this.keys.password);
  }
  /**
   * Sets the passphrase once for this device. If Drive already has backups, the
   * passphrase must open the newest one so all backups stay under one passphrase.
   */
  async setPassphrase(
    password: string,
    confirmation: string,
    repo: Repository,
    recoveryKey?: string,
  ) {
    if (password !== confirmation) throw new Error("Passphrases don't match");
    if (password.length < 12) throw new Error("Use at least 12 characters");
    const drive = await this.repository();
    const latest = (await drive.list()).find((f) => f.verified);
    if (latest)
      // Existing backups prove ownership with the old password or a recovery key.
      await inspectCloudBackup(
        await drive.download(latest),
        recoveryKey ?? password,
        Boolean(recoveryKey),
      ).catch((error: unknown) => {
        // The reader already says whether the key is wrong or the backup has none.
        if (recoveryKey) throw error;
        throw new Error(
          "That passphrase doesn't open your existing Google Drive backups. Use the passphrase you chose before, or your recovery key.",
        );
      });
    const keys: StoredKeys = { password: await deriveWrappingKey(password) };
    const config = await cloudConfig();
    const test = await createCloudBackup(
      await repo.read(),
      keys.password,
      config.deviceId,
    );
    await inspectCloudBackup(test, password);
    await auxiliaryUpdate("cloud-key", () => keys);
    this.keys = keys;
    // A copy waiting from before was locked with other keys; make a fresh one.
    await updateQueue({
      retryAt: 0,
      attempts: 0,
      message: "",
      status: "pending",
      pending: undefined,
    });
  }
  /** Adds a recovery key to every future backup. Returns the key to show the user once. */
  async addRecoveryKey(recovery: string) {
    if (!this.keys) throw new Error("Set a backup passphrase first");
    const keys: StoredKeys = {
      ...this.keys,
      recovery: await deriveWrappingKey(recovery),
    };
    await auxiliaryUpdate("cloud-key", () => keys);
    this.keys = keys;
  }
  async reconcile(repo: Repository): Promise<BackupQueue> {
    const state = await repo.read();
    return updateQueue({ latestRevision: state.revision });
  }
  /** Runs a backup if one is due, or always when `manual` (Back up now). */
  async run(repo: Repository, manual = false): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      if (!navigator.locks) {
        await updateQueue({
          status: "failed",
          message:
            "This browser can't run automatic backups. Download a copy instead.",
          retryAt: Number.MAX_SAFE_INTEGER,
        });
        return;
      }
      await navigator.locks.request(
        "pennywise-cloud-backup",
        { ifAvailable: true },
        async (lock) => {
          if (!lock) return;
          const config = await cloudConfig();
          let queue = await this.reconcile(repo);
          if (!manual && !backupDue(config, queue)) return;
          if (!navigator.onLine) {
            await updateQueue({
              status: "pending",
              message: "Waiting for internet.",
            });
            return;
          }
          if (!this.keys) await this.loadKeys();
          if (!this.keys) {
            await updateQueue({
              status: "encryption required",
              message: "Set your backup passphrase.",
            });
            return;
          }
          let drive: DriveBackups;
          try {
            drive = await this.repository();
          } catch (error) {
            await updateQueue({
              status: "authorization required",
              message:
                error instanceof DriveError
                  ? error.message
                  : "Sign in to Google Drive to continue backing up.",
            });
            if (manual) throw error;
            return;
          }
          const keys = this.keys;
          await updateQueue({
            lastAttempt: new Date().toISOString(),
            message: "",
          });
          if (queue.pending) {
            // The waiting copy is only a snapshot of local data. If the current key
            // can't open it (made before the password was set), rebuild it.
            const readable = await inspectCloudBackup(
              queue.pending.text,
              keys.password,
            ).then(
              () => true,
              () => false,
            );
            if (!readable)
              queue = await updateQueue({ pending: undefined, attempts: 0 });
          }
          try {
            if (queue.pending && queue.pending.owner !== config.owner)
              throw new DriveError(
                "permanent",
                "A waiting backup belongs to a different Google account.",
              );
            if (!queue.pending) {
              const snapshot = await repo.read();
              const text = await createCloudBackup(
                snapshot,
                keys.password,
                config.deviceId,
                keys.recovery,
              );
              await inspectCloudBackup(text, keys.password);
              const envelope = cloudEnvelopeSchema.parse(JSON.parse(text));
              queue = await updateQueue({
                pending: {
                  text,
                  backupId: envelope.metadata.backupId,
                  revision: snapshot.revision,
                  owner: config.owner,
                },
                status: "pending",
              });
            }
            const pending = queue.pending!;
            await updateQueue({ status: "uploading" });
            const uploaded = await drive.upload(pending.text, pending.backupId);
            await updateQueue({ status: "uploaded" });
            const downloaded = await drive.download(uploaded);
            if (downloaded !== pending.text)
              throw new DriveError(
                "permanent",
                "The uploaded backup didn't match. Earlier backups are kept.",
              );
            await inspectCloudBackup(downloaded, keys.password);
            const file = uploaded.verified
              ? uploaded
              : await drive.markVerified(uploaded);
            await updateQueue({
              status: "verified",
              verifiedRevision: pending.revision,
              pending: undefined,
              lastSuccess: new Date().toISOString(),
              lastFile: file.id,
              lastSize: new Blob([downloaded]).size,
              attempts: 0,
              retryAt: 0,
              message: "",
            });
            await this.prune(drive, file, config.retention).catch(() => {
              /* A failed clean-up leaves extra copies; the new backup is still good. */
            });
            await this.reconcile(repo);
          } catch (error) {
            const current = await backupQueue();
            const kind = error instanceof DriveError ? error.kind : "";
            const attempts = current.attempts + 1;
            const retry = kind === "transient" && attempts < 8;
            await updateQueue({
              status:
                kind === "authorization"
                  ? "authorization required"
                  : retry
                    ? "retry scheduled"
                    : "failed",
              attempts,
              retryAt: retry
                ? Date.now() + Math.min(3600000, 30000 * 2 ** (attempts - 1))
                : Number.MAX_SAFE_INTEGER,
              message:
                error instanceof DriveError
                  ? error.message
                  : "Backup didn't finish. Nothing was lost; try again.",
            });
            if (manual) throw error;
          }
        },
      );
    } finally {
      this.running = false;
    }
  }
  /** Keeps the newest `retention` backups, one per older month, and manual ones. */
  private async prune(
    drive: DriveBackups,
    latest: BackupFile,
    retention: number,
  ) {
    const verified = (await drive.list()).filter((f) => f.verified);
    const keep = new Set(verified.slice(0, retention).map((f) => f.id));
    const months = new Set<string>();
    for (const file of verified) {
      const month = file.createdTime.slice(0, 7);
      if (month && !months.has(month)) {
        months.add(month);
        keep.add(file.id);
      }
    }
    for (const file of verified)
      if (file.id !== latest.id && !file.protected && !keep.has(file.id))
        await drive.remove(file);
  }
}
export const cloudBackup = new CloudBackupController();
