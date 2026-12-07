import { useEffect, useState } from "react";
import { CloudUpload } from "lucide-react";
import { useApp } from "./context";
import {
  cloudBackup,
  cloudConfig,
  configureCloud,
  backupQueue,
  FREQUENCIES,
  type CloudConfig,
  type BackupQueue,
  type Frequency,
} from "./cloud-backup";
import { GOOGLE_CLIENT_ID, type BackupFile } from "./drive-backup";
import { newRecoveryKey } from "./cloud-crypto";
import { fullBackup, type BackupPreview } from "./backup";
import { backupTime } from "./backup-health";
import { download } from "./storage";
import { Card, Button, errorMessage } from "./ui";
import { backupFilename } from "./pages-backup";

const FREQUENCY_LABELS: Record<Frequency, string> = {
  off: "Only when I tap Back up now",
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};

/** Runs due backups while Pennywise is open. Never opens a sign-in window. */
export function CloudBackupMonitor() {
  const { repo, state } = useApp();
  useEffect(() => {
    const timer = setTimeout(() => {
      void cloudBackup.run(repo).catch(() => undefined);
    }, 10000);
    return () => clearTimeout(timer);
  }, [repo, state.revision]);
  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "visible")
        void cloudBackup.run(repo).catch(() => undefined);
    };
    const interval = setInterval(tick, 60000);
    window.addEventListener("online", tick);
    document.addEventListener("visibilitychange", tick);
    tick();
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [repo]);
  return null;
}

function size(bytes: number) {
  return bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export function DriveBackupPanel() {
  const app = useApp();
  const [config, setConfig] = useState<CloudConfig>();
  const [queue, setQueue] = useState<BackupQueue>();
  const [, rerender] = useState(0);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  // Set when the old password is lost: the recovery key proves ownership instead.
  const [recoveryKey, setRecoveryKey] = useState<string>();
  /** Backups already in Drive, found when setting up on a new device. */
  const [existing, setExisting] = useState<BackupFile[]>();
  const [files, setFiles] = useState<BackupFile[]>();
  const [restoreSecret, setRestoreSecret] = useState("");
  const [askSecret, setAskSecret] = useState(false);
  const [preview, setPreview] = useState<
    BackupPreview & { localRevision: number }
  >();

  async function refresh() {
    setConfig(await cloudConfig());
    setQueue(await backupQueue());
    rerender((n) => n + 1);
  }
  useEffect(() => {
    let active = true;
    const load = async () => {
      const [config, queue] = await Promise.all([cloudConfig(), backupQueue()]);
      if (!active) return;
      setConfig(config);
      setQueue(queue);
      rerender((n) => n + 1);
    };
    void (async () => {
      await cloudBackup.loadKeys();
      await load();
    })().catch(() => undefined);
    const timer = setInterval(() => void load().catch(() => undefined), 2000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  async function action(name: string, run: () => Promise<void>) {
    if (busy) return;
    setBusy(name);
    setError("");
    try {
      await run();
    } catch (error) {
      setError(errorMessage(error));
    } finally {
      setBusy("");
      await refresh().catch(() => undefined);
    }
  }
  async function backUpNow() {
    const before = await backupQueue();
    await cloudBackup.run(app.repo, true);
    const after = await backupQueue();
    if (after.status !== "verified" || after.lastSuccess === before.lastSuccess)
      throw new Error(after.message || "Backup didn't finish. Try again.");
    app.notify("Backed up to Google Drive.");
  }
  async function connect() {
    // Use the already-loaded email so Google's window opens straight from the tap.
    const account = await cloudBackup.session.connect(
      config?.email || undefined,
    );
    const current = await cloudConfig();
    if (current.owner && current.owner !== account.id) {
      await cloudBackup.session.disconnect();
      throw new Error(
        `That's a different account. Sign in with ${current.email || "the account you used before"}.`,
      );
    }
    await configureCloud({ owner: account.id, email: account.email });
    await cloudBackup.retryAfterAuthorization();
    if (!cloudBackup.unlocked)
      setExisting((await cloudBackup.files()).filter((f) => f.verified));
    else if (current.owner) await backUpNow();
  }
  /** Step 2: remember the password on this device, signing in first if needed. */
  async function savePassword() {
    if (!cloudBackup.session.account) await connect();
    await cloudBackup.setPassphrase(
      password,
      password,
      app.repo,
      recoveryKey?.trim().toLowerCase() || undefined,
    );
    setPassword("");
    setRecoveryKey(undefined);
    if ((await cloudConfig()).frequency === "off")
      await configureCloud({ frequency: "daily" });
  }
  /** New device: open the newest Drive backup and offer to replace local data. */
  async function restoreLatest() {
    const recovery = recoveryKey?.trim().toLowerCase();
    const secret = recovery || password;
    await savePassword();
    const latest = (existing ?? (await cloudBackup.files())).find(
      (f) => f.verified,
    );
    if (!latest) throw new Error("No backup found in Google Drive.");
    const localRevision = (await app.repo.read()).revision;
    const opened = await cloudBackup.open(
      await cloudBackup.downloadFile(latest),
      secret,
      Boolean(recovery),
    );
    setExisting(undefined);
    setPreview({ ...opened, localRevision });
  }
  const connectButton = (label: string, id?: string) => (
    <Button
      id={id}
      disabled={Boolean(busy)}
      onClick={() => void action("connect", connect)}
    >
      {busy === "connect" ? "Waiting for Google…" : label}
    </Button>
  );
  async function disconnect() {
    await cloudBackup.session.disconnect();
    await cloudBackup.forgetKeys();
    await configureCloud({ owner: "", email: "", frequency: "off" });
    setFiles(undefined);
    setPreview(undefined);
  }
  function restore() {
    if (!preview) return;
    app.confirm(
      "Replace your data with this backup?",
      "Everything on this device is replaced. A copy of your current data downloads first, just in case.",
      async () => {
        const current = await app.repo.read();
        if (current.revision !== preview.localRevision)
          throw new Error("Your data changed. Choose the backup again.");
        download(backupFilename(true), await fullBackup(current));
        await app.mutate("Restore Google Drive backup", (draft) => {
          if (draft.revision !== preview.localRevision)
            throw new Error("Your data changed. Choose the backup again.");
          const audit = draft.audit;
          const ids = new Set(audit.map((a) => a.id));
          Object.assign(draft, structuredClone(preview.state));
          draft.audit = [
            ...audit,
            ...preview.state.audit.filter((a) => !ids.has(a.id)),
          ];
        });
        const after = await app.repo.read();
        for (const key of Object.keys(preview.state) as (keyof typeof after)[])
          if (
            key !== "revision" &&
            key !== "audit" &&
            JSON.stringify(after[key]) !== JSON.stringify(preview.state[key])
          )
            throw new Error(
              "Restore needs checking. Your safety copy was downloaded.",
            );
        setPreview(undefined);
        app.notify("Backup restored.");
      },
    );
  }

  if (!GOOGLE_CLIENT_ID)
    return (
      <Card>
        <h2>Google Drive backup</h2>
        <p className="muted">Not available yet.</p>
      </Card>
    );
  if (!config || !queue) return <Card>Loading…</Card>;

  const account = cloudBackup.session.account;
  const signedIn = Boolean(config.owner && account?.id === config.owner);
  const working = queue.status === "uploading" || queue.status === "uploaded";
  const problem =
    queue.status === "failed" || queue.status === "retry scheduled"
      ? queue.message
      : "";
  const found = existing && existing.length > 0;
  const tooShort = password.length > 0 && password.length < 12;

  const restorePreview = preview && (
    <div className="notice">
      <p>
        <strong>Backup from {backupTime(preview.createdAt)}</strong>:{" "}
        {preview.state.accounts.length} accounts,{" "}
        {preview.state.transactions.length} transactions.
      </p>
      <div className="actions">
        <Button disabled={Boolean(busy)} onClick={restore}>
          Replace my data
        </Button>
        <Button secondary onClick={() => setPreview(undefined)}>
          Cancel
        </Button>
      </div>
    </div>
  );

  return (
    <Card className="drive-backup">
      <h2>
        <CloudUpload size={20} /> Google Drive backup
      </h2>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {!config.owner ? (
        <>
          <p className="muted">Step 1 of 2</p>
          <p>Keep a safe copy of your data in your own Google Drive.</p>
          {connectButton("Connect Google Drive", "drive-connect")}
        </>
      ) : !cloudBackup.unlocked ? (
        <>
          <p className="muted">Step 2 of 2</p>
          <h3>{found ? "Restore your backup" : "Create a backup password"}</h3>
          <p>
            {found
              ? `Found a backup from ${backupTime(existing[0].createdTime)}. ${recoveryKey === undefined ? "Enter the password you chose for it." : "Enter your recovery key and choose a new password."}`
              : "Write it down. You'll need it to restore on a new phone."}
          </p>
          {found && recoveryKey !== undefined && (
            <label>
              Recovery key
              <input
                aria-label="Recovery key"
                autoComplete="off"
                spellCheck={false}
                value={recoveryKey}
                onChange={(e) => setRecoveryKey(e.target.value)}
              />
            </label>
          )}
          <label>
            {found && recoveryKey !== undefined
              ? "New backup password"
              : "Backup password"}
            <span className="password-field">
              <input
                id="drive-passphrase"
                aria-label={
                  found && recoveryKey !== undefined
                    ? "New backup password"
                    : "Backup password"
                }
                type={showPassword ? "text" : "password"}
                autoComplete={found ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              <button
                type="button"
                className="text-button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
          </label>
          {tooShort && (
            <p className="muted small">Use at least 12 characters.</p>
          )}
          <div className="actions">
            {found ? (
              <>
                <Button
                  disabled={Boolean(busy) || password.length < 12}
                  onClick={() => void action("restore", restoreLatest)}
                >
                  {busy === "restore" ? "Opening backup…" : "Restore my data"}
                </Button>
                <Button
                  secondary
                  disabled={Boolean(busy) || password.length < 12}
                  onClick={() =>
                    void action("passphrase", async () => {
                      await savePassword();
                      await backUpNow();
                    })
                  }
                >
                  Keep this device's data
                </Button>
                <button
                  type="button"
                  className="text-button"
                  onClick={() =>
                    setRecoveryKey((v) => (v === undefined ? "" : undefined))
                  }
                >
                  {recoveryKey === undefined
                    ? "Forgot it? Use recovery key"
                    : "Use my password instead"}
                </button>
              </>
            ) : (
              <Button
                disabled={Boolean(busy) || password.length < 12}
                onClick={() =>
                  void action("passphrase", async () => {
                    await savePassword();
                    await backUpNow();
                  })
                }
              >
                {busy === "passphrase" ? "Backing up…" : "Turn on backup"}
              </Button>
            )}
          </div>
        </>
      ) : (
        <>
          <dl className="backup-summary">
            <dt>Last backup</dt>
            <dd id="backup-progress">
              {working
                ? "Backing up…"
                : queue.lastSuccess
                  ? backupTime(queue.lastSuccess)
                  : "Never"}
            </dd>
          </dl>
          <label>
            Back up automatically
            <select
              value={config.frequency}
              disabled={Boolean(busy)}
              onChange={(e) => {
                const frequency = e.target.value as Frequency;
                void action("frequency", () =>
                  configureCloud({ frequency }).then(() => undefined),
                );
              }}
            >
              {FREQUENCIES.map((value) => (
                <option key={value} value={value}>
                  {FREQUENCY_LABELS[value]}
                </option>
              ))}
            </select>
          </label>
          {problem && <p className="notice warning">{problem}</p>}
          <div className="actions">
            {signedIn ? (
              <Button
                id="drive-backup-now"
                disabled={Boolean(busy) || working}
                onClick={() => void action("backup", backUpNow)}
              >
                {busy === "backup" ? "Backing up…" : "Back up now"}
              </Button>
            ) : (
              <Button
                id="drive-signin"
                disabled={Boolean(busy)}
                // Signing in backs up straight away when backup is already set up.
                onClick={() => void action("backup", connect)}
              >
                {busy === "backup" ? "Backing up…" : "Back up now"}
              </Button>
            )}
          </div>
        </>
      )}
      {restorePreview}

      {cloudBackup.unlocked && (
        <details>
          <summary>More</summary>
          <p className="muted">
            Account: {config.email || account?.email || "—"}
          </p>
          <details
            onToggle={(e) => {
              if (e.currentTarget.open && !files)
                void action("list", async () => {
                  if (!cloudBackup.session.account) await connect();
                  setFiles(await cloudBackup.files());
                });
            }}
          >
            <summary>Restore from Google Drive</summary>
            {askSecret && (
              <label>
                Backup password or recovery key
                <input
                  type="password"
                  autoComplete="current-password"
                  value={restoreSecret}
                  onChange={(e) => setRestoreSecret(e.target.value)}
                />
              </label>
            )}
            {busy === "list" && <p>Loading backups…</p>}
            {files?.filter((f) => f.verified).length === 0 && (
              <p>No backups yet.</p>
            )}
            <ul className="backup-list">
              {files
                ?.filter((file) => file.verified)
                .map((file) => (
                  <li key={file.id}>
                    <span>
                      {backupTime(file.createdTime)} · {size(file.size)}
                    </span>
                    <Button
                      secondary
                      disabled={Boolean(busy)}
                      onClick={() =>
                        void action("open", async () => {
                          setPreview(undefined);
                          const localRevision = (await app.repo.read())
                            .revision;
                          const text = await cloudBackup.downloadFile(file);
                          const secret = restoreSecret.trim();
                          let opened: BackupPreview;
                          try {
                            opened = await cloudBackup.open(
                              text,
                              secret || undefined,
                              // Recovery keys are always 64 hex characters.
                              /^[0-9a-f]{64}$/.test(secret),
                            );
                          } catch (error) {
                            if (secret) throw error;
                            setAskSecret(true);
                            throw new Error(
                              "Enter the password for this backup.",
                            );
                          }
                          setRestoreSecret("");
                          setPreview({ ...opened, localRevision });
                        })
                      }
                    >
                      Restore
                    </Button>
                  </li>
                ))}
            </ul>
          </details>
          <div className="actions">
            {!cloudBackup.hasRecoveryKey && (
              <Button
                secondary
                disabled={Boolean(busy)}
                onClick={() =>
                  void action("recovery", async () => {
                    const key = newRecoveryKey();
                    await cloudBackup.addRecoveryKey(key);
                    download(
                      "Pennywise-recovery-key.txt",
                      `Pennywise recovery key\n${key}\n\nUse this instead of your backup password to restore backups made after ${new Date().toLocaleDateString()}. Keep it somewhere safe.`,
                      "text/plain",
                    );
                  })
                }
              >
                Create recovery key
              </Button>
            )}
            <Button
              secondary
              disabled={Boolean(busy)}
              onClick={() =>
                app.confirm(
                  "Disconnect Google Drive?",
                  "Automatic backup stops on this device. Your backups stay in Google Drive.",
                  () => action("disconnect", disconnect),
                )
              }
            >
              Disconnect Google Drive
            </Button>
          </div>
        </details>
      )}
    </Card>
  );
}
