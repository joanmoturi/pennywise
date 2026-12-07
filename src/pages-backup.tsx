import { useState } from "react";
import { Download } from "lucide-react";
import { useApp } from "./context";
import { today } from "./domain";
import {
  fullBackup,
  encryptBackup,
  inspectBackup,
  APP_VERSION,
  type BackupPreview,
} from "./backup";
import { download } from "./storage";
import { csvCell, transactionsCsv } from "./import";
import { monthlyReview } from "./expense-engine";
import { outstanding } from "./engine";
import { decimal } from "./money";
import { PageHead, Card, Button, errorMessage } from "./ui";
import { DriveBackupPanel } from "./cloud-backup-ui";
import { backupTime } from "./backup-health";
import { WorkspaceSyncPanel } from "./workspace-sync-ui";
import { SYNC_CONFIGURED } from "./sync-config";
import { GOOGLE_CLIENT_ID } from "./drive-backup";

export function backupFilename(safety = false): string {
  return `Pennywise-${safety ? "SAFETY-" : "Full-Backup-"}${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
}
export function BackupCentre() {
  const app = useApp();
  const s = app.state;
  const [password, setPassword] = useState("");
  const [restorePassword, setRestorePassword] = useState("");
  const [preview, setPreview] = useState<BackupPreview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(encrypted = false) {
    setBusy(true);
    setError("");
    try {
      const snapshot = await app.repo.read();
      download(
        backupFilename().replace(
          ".json",
          encrypted ? ".encrypted.json" : ".json",
        ),
        encrypted
          ? await encryptBackup(snapshot, password)
          : await fullBackup(snapshot),
      );
      setPassword("");
      await app.mutate("Record full backup download initiation", (s) => {
        s.settings.lastBackupAt = new Date().toISOString();
        s.settings.lastBackupTransactionCount = s.transactions.length;
        s.settings.lastBackupAppVersion = APP_VERSION;
      });
      app.notify("Copy downloaded. Move it somewhere other than this device.");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  async function load(file: File) {
    setBusy(true);
    setError("");
    setPreview(undefined);
    try {
      if (file.size > 50_000_000) throw new Error("Backup limit is 50 MB");
      setPreview(await inspectBackup(await file.text(), restorePassword));
      setRestorePassword("");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  function restore() {
    if (!preview) return;
    app.confirm(
      "Replace your data with this backup?",
      "Everything on this device is replaced. A copy of your current data downloads first, just in case.",
      async () => {
        const current = await app.repo.read();
        download(backupFilename(true), await fullBackup(current));
        await app.mutate(
          "Restore full validated backup with safety snapshot",
          (s) => {
            const audit = s.audit;
            const ids = new Set(audit.map((a) => a.id));
            Object.assign(s, structuredClone(preview.state));
            s.audit = [
              ...audit,
              ...preview.state.audit.filter((r) => !ids.has(r.id)),
            ];
          },
        );
        setPreview(undefined);
      },
    );
  }
  function exportCsv(kind: string) {
    const start = "0001-01-01";
    const end = today();
    if (["transactions", "income", "expenses"].includes(kind)) {
      const filtered =
        kind === "transactions"
          ? s
          : {
              ...s,
              transactions: s.transactions.filter(
                (t) => t.type === (kind === "income" ? "income" : "expense"),
              ),
            };
      download(
        `Pennywise-${kind}-${today()}.csv`,
        transactionsCsv(filtered, start, end),
        "text/csv",
      );
    } else {
      const rows =
        kind === "budgets"
          ? [
              [
                "profile",
                "start",
                "end",
                "planned",
                "recognized_expenses",
                "saved",
                "carried",
              ],
              ...s.budgets.map((b) => {
                const r = monthlyReview(s, b).snapshot;
                return [
                  b.name,
                  b.start,
                  b.end,
                  decimal(r.planned),
                  decimal(r.actual),
                  decimal(r.saved),
                  decimal(r.carried),
                ];
              }),
            ]
          : [
              ["creditor", "original_principal", "outstanding", "due"],
              ...s.liabilities.map((l) => [
                l.name,
                decimal(l.principal),
                decimal(outstanding(s, l.id, "liability")),
                l.due,
              ]),
            ];
      download(
        `Pennywise-${kind}-${today()}.csv`,
        rows.map((r) => r.map(csvCell).join(",")).join("\r\n"),
        "text/csv",
      );
    }
  }
  return (
    <>
      <PageHead title="Backup Centre" />
      <DriveBackupPanel />
      {SYNC_CONFIGURED && <WorkspaceSyncPanel />}
      <details className="card" open={!GOOGLE_CLIENT_ID || undefined}>
        <summary>Download or restore a file</summary>
        <div className="grid two">
          <Card>
            <h3>Download a copy</h3>
            <label>
              File password
              <input
                aria-label="File password"
                type="password"
                autoComplete="new-password"
                placeholder="Optional"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <div className="actions">
              <Button
                id="backup-download"
                disabled={busy}
                onClick={() => void save(Boolean(password))}
              >
                <Download size={17} />
                Download a copy
              </Button>
            </div>
            <small className="muted">
              {s.settings.lastBackupAt
                ? `Last downloaded ${backupTime(s.settings.lastBackupAt)}.`
                : "Never downloaded."}{" "}
              Add a password to protect the file.
            </small>
          </Card>
          <Card>
            <h3>Restore from a file</h3>
            <label>
              Password of the file
              <input
                aria-label="Password of the file"
                type="password"
                autoComplete="current-password"
                placeholder="Only if the file has one"
                value={restorePassword}
                onChange={(e) => setRestorePassword(e.target.value)}
              />
            </label>
            <label>
              Backup file
              <input
                aria-label="Backup file"
                type="file"
                accept=".json,application/json"
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void load(file);
                  e.target.value = "";
                }}
              />
            </label>
            {error && (
              <div className="error" role="alert">
                {error}
              </div>
            )}
            {preview && (
              <div className="notice">
                <h4>Restore preview</h4>
                <p>
                  <strong>
                    {preview.state.settings.demo ? "Demo data" : "Backup"} from{" "}
                    {Number.isFinite(Date.parse(preview.createdAt))
                      ? backupTime(preview.createdAt)
                      : preview.createdAt}
                  </strong>
                  : {preview.state.accounts.length} accounts,{" "}
                  {preview.state.transactions.length} transactions,{" "}
                  {preview.state.budgets.length} budgets.
                  {!preview.integrityVerified &&
                    " Older file, not checksum-verified."}
                </p>
                <div className="actions">
                  <Button onClick={restore}>Restore this backup</Button>
                  <Button secondary onClick={() => setPreview(undefined)}>
                    Cancel
                  </Button>
                </div>
              </div>
            )}
            <Button
              secondary
              onClick={() => {
                void (async () => {
                  try {
                    const safety = await app.repo.safetyBackup();
                    if (!safety)
                      throw new Error("No safety copy on this device yet.");
                    setPreview({
                      state: safety,
                      createdAt: "before your last restore",
                      appVersion: APP_VERSION,
                      integrityVerified: true,
                    });
                  } catch (e) {
                    setError(errorMessage(e));
                  }
                })();
              }}
            >
              Undo last restore
            </Button>
          </Card>
        </div>
      </details>
      <details className="card">
        <summary>Spreadsheets and reminders</summary>
        <div className="actions">
          {["transactions", "income", "expenses", "budgets", "liabilities"].map(
            (kind) => (
              <Button secondary key={kind} onClick={() => exportCsv(kind)}>
                Export {kind} CSV
              </Button>
            ),
          )}
        </div>
        <small className="muted">
          For spreadsheets only. CSV files can't be restored.
        </small>
        <div className="form-grid">
          <label>
            Remind me after this many days
            <input
              type="number"
              min={1}
              max={365}
              defaultValue={s.settings.backupDays}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (n !== s.settings.backupDays)
                  void app.mutate("Change backup reminder days", (s) => {
                    s.settings.backupDays = n;
                  });
              }}
            />
          </label>
          <label>
            Or after this many new entries
            <input
              type="number"
              min={1}
              max={10000}
              defaultValue={s.settings.backupTransactions}
              onBlur={(e) => {
                const n = Number(e.target.value);
                if (n !== s.settings.backupTransactions)
                  void app.mutate("Change backup transaction reminder", (s) => {
                    s.settings.backupTransactions = n;
                  });
              }}
            />
          </label>
        </div>
      </details>
    </>
  );
}
