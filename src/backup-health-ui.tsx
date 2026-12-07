import { useEffect, useState } from "react";
import { useApp } from "./context";
import {
  cloudBackup,
  cloudConfig,
  configureCloud,
  backupQueue,
  type CloudConfig,
  type BackupQueue,
} from "./cloud-backup";
import { GOOGLE_CLIENT_ID } from "./drive-backup";
import { backupHealth, type BackupHealth } from "./backup-health";
import { backupReminder } from "./expense-engine";
import { Badge, Button, Card } from "./ui";

/** Reads saved backup status only; never opens a Google window by itself. */
function useBackupStatus(): { health?: BackupHealth; config?: CloudConfig } {
  const { state } = useApp();
  const [snapshot, setSnapshot] = useState<{
    config: CloudConfig;
    queue: BackupQueue;
  }>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    let reading = false;
    const refresh = async () => {
      if (reading) return;
      reading = true;
      try {
        const [config, queue] = await Promise.all([
          cloudConfig(),
          backupQueue(),
        ]);
        if (!cloudBackup.unlocked) await cloudBackup.loadKeys();
        if (active) {
          setSnapshot({ config, queue });
          setFailed(false);
        }
      } catch {
        if (active) setFailed(true);
      } finally {
        reading = false;
      }
    };
    void refresh();
    const timer = setInterval(() => void refresh(), 2000);
    window.addEventListener("online", refresh);
    window.addEventListener("offline", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener("offline", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [state.revision]);
  if (failed)
    return {
      health: {
        label: "Status unavailable",
        message: "Couldn't read backup status. Your data is unchanged.",
        action: "View backup",
        warning: true,
        active: false,
        quick: false,
      },
    };
  if (!snapshot) return {};
  return {
    config: snapshot.config,
    health: backupHealth({
      config: snapshot.config,
      queue: snapshot.queue,
      revision: state.revision,
      configured: Boolean(GOOGLE_CLIENT_ID),
      connected: Boolean(
        snapshot.config.owner &&
        cloudBackup.session.account?.id === snapshot.config.owner,
      ),
      unlocked: cloudBackup.unlocked,
      online: navigator.onLine,
    }),
  };
}

/**
 * The status action: "Back up now" signs in to Google if needed and backs up in the
 * same tap. Anything else, or a failure, opens the backup page.
 */
function useStatusAction() {
  const { repo, navigate, notify } = useApp();
  const { health, config } = useBackupStatus();
  const [busy, setBusy] = useState(false);
  async function run() {
    if (!health?.quick || !config) {
      navigate("backup");
      return;
    }
    setBusy(true);
    try {
      if (cloudBackup.session.account?.id !== config.owner) {
        // Called straight from the tap so Google's window isn't blocked.
        const account = await cloudBackup.session.connect(
          config.email || undefined,
        );
        if (account.id !== config.owner) {
          await cloudBackup.session.disconnect();
          throw new Error("Different Google account");
        }
        if (!config.email) await configureCloud({ email: account.email });
        await cloudBackup.retryAfterAuthorization();
      }
      const before = (await backupQueue()).lastSuccess;
      await cloudBackup.run(repo, true);
      const after = await backupQueue();
      if (after.status !== "verified" || after.lastSuccess === before)
        throw new Error(after.message);
      notify("Backed up to Google Drive.");
    } catch {
      navigate("backup");
    } finally {
      setBusy(false);
    }
  }
  return { health, busy, run };
}

export function BackupHealthCard() {
  const { health, busy, run } = useStatusAction();
  return (
    <section aria-label="Backup">
      <Card className="backup-health">
        <div className="card-head">
          <h2>Backup</h2>
          <span role="status" aria-live="polite">
            <Badge warning={health?.warning}>
              {health?.label ?? "Checking…"}
            </Badge>
          </span>
        </div>
        {health?.message && <p>{health.message}</p>}
        <Button secondary disabled={!health || busy} onClick={() => void run()}>
          {busy ? "Backing up…" : (health?.action ?? "View backup")}
        </Button>
      </Card>
    </section>
  );
}

/** One-line banner, shown only when backup needs attention. */
export function BackupReminder() {
  const { state } = useApp();
  const { health, busy, run } = useStatusAction();
  if (!health || !health.warning) return null;
  const message = health.active
    ? `Backup: ${health.label.toLowerCase()}.`
    : backupReminder(state)[0] && "Your data is only on this device.";
  if (!message) return null;
  return (
    <div className="backup-reminder">
      <span>{message}</span>
      <button
        className="text-button"
        disabled={busy}
        onClick={() => void run()}
      >
        {busy ? "Backing up…" : health.active ? health.action : "Back up"}
      </button>
    </div>
  );
}
