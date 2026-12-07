import {
  backupDue,
  FREQUENCY_MS,
  type BackupQueue,
  type CloudConfig,
} from "./cloud-backup";

export interface BackupHealthInput {
  config: CloudConfig;
  queue: BackupQueue;
  revision: number;
  configured: boolean;
  connected: boolean;
  unlocked: boolean;
  online: boolean;
  now?: number;
}
export interface BackupHealth {
  label: string;
  message: string;
  action: string;
  warning: boolean;
  /** Drive backup is set up on this device. */
  active: boolean;
  /** One tap on the action can fix it: sign in to Google if needed, then back up. */
  quick: boolean;
}
/** "Today, 14:02", "Yesterday, 09:10" or "3 Dec 2026". */
export function backupTime(iso: string, now = Date.now()): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "Never";
  const time = date.toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
  const day = (d: Date) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((day(new Date(now)) - day(date)) / 86400000);
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return date.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
export function backupHealth(input: BackupHealthInput): BackupHealth {
  const { config, queue, revision, configured, connected, unlocked, online } =
    input;
  const now = input.now ?? Date.now();
  const result = (
    label: string,
    message: string,
    action: string,
    warning = true,
    quick = false,
  ): BackupHealth => ({
    label,
    message,
    action,
    warning,
    active: configured && Boolean(config.owner),
    quick,
  });
  const when = backupTime(queue.lastSuccess, now);
  const last =
    when === "Never"
      ? ""
      : `Last backup: ${when.replace(/^(Today|Yesterday)/, (d) => d.toLowerCase())}.`;
  if (!configured)
    return result(
      "Backup off",
      "Your data is only on this device. Download a copy to keep it safe.",
      "Download a copy",
    );
  if (!config.owner)
    return result(
      "Backup off",
      "Your data is only on this device.",
      "Turn on backup",
    );
  if (queue.status === "uploading" || queue.status === "uploaded")
    return result("Backing up…", last, "View backup", false);
  if (!online)
    return result(
      "Offline",
      `${last} Backup resumes when you're online.`.trim(),
      "View backup",
      !last,
    );
  // Google sign-in lasts about an hour, so being signed out is normal; only a due
  // backup needs the user, and then one tap signs in and backs up.
  if (!unlocked)
    return result(
      "Passphrase needed",
      "Set your backup passphrase to keep backing up.",
      "Set passphrase",
    );
  if (queue.status === "failed")
    return result(
      "Backup failed",
      queue.message || "The last backup didn't finish.",
      "Try again",
      true,
      true,
    );
  if (queue.status === "retry scheduled")
    return result(
      "Will retry",
      queue.message || "The last backup didn't finish. Retrying soon.",
      "View backup",
    );
  if (!last)
    return result(
      "Not backed up yet",
      "Back up now to protect your data.",
      "Back up now",
      true,
      true,
    );
  const upToDate = !queue.pending && queue.verifiedRevision === revision;
  if (upToDate) return result("Backed up", last, "View backup", false);
  if (config.frequency === "off")
    return result("Changes not backed up", last, "Back up now", true, true);
  const overdue =
    now - Date.parse(queue.lastSuccess) >= 2 * FREQUENCY_MS[config.frequency];
  const waitingForSignIn = !connected && backupDue(config, queue, now);
  if (overdue || queue.pending || waitingForSignIn)
    return result("Backup due", last, "Back up now", true, true);
  // Recent changes wait for the next scheduled backup; that's normal, not a warning.
  const next = backupDue(config, queue, now)
    ? "Backing up shortly."
    : `Next backup within a ${{ daily: "day", weekly: "week", monthly: "month" }[config.frequency]}.`;
  return result("Backed up", `${last} ${next}`, "View backup", false);
}
