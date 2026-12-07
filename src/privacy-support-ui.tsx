import { useState } from "react";
import { useApp } from "./context";
import { collectSupportReport, type SupportReport } from "./support-report";
import { download } from "./storage";
import { Button, Card } from "./ui";

export function PrivacySupportPanel() {
  const app = useApp();
  const [report, setReport] = useState<SupportReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function prepare() {
    if (busy) return;
    setBusy(true);
    setError("");
    setReport(undefined);
    try {
      setReport(await collectSupportReport());
    } catch {
      setError(
        "The technical report could not be prepared. Your data is unchanged.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section aria-label="Privacy and support">
      <Card>
        <h3>Privacy & help</h3>
        <p>
          Your data stays on this device. Backups are encrypted before they
          leave it. No ads or trackers.
        </p>
        <details>
          <summary>Recovery, sign-out and deletion</summary>
          <p>
            Keep a backup somewhere other than this device. Keep your backup
            password safe: it can't be reset.
          </p>
          <p>
            Signing out, disconnecting or uninstalling doesn't delete or recover
            your data. Reset deletes data on this device only; your Google Drive
            backups stay.
          </p>
        </details>
        <details>
          <summary>Connection and saving help</summary>
          <p>
            If Google won't open, allow pop-ups for Pennywise and try again.
          </p>
          <p>
            If something doesn't save, keep the form open and read the message.
            Don't clear site data or reinstall: that can delete your records.
          </p>
          <p>
            When asking for help, never share your backup, password or
            screenshots of your finances.
          </p>
        </details>
        <div className="actions">
          <Button secondary onClick={() => app.navigate("backup")}>
            Open Backup Centre
          </Button>
          <Button secondary disabled={busy} onClick={() => void prepare()}>
            {busy ? "Preparing…" : "Prepare technical report"}
          </Button>
        </div>
        <small className="muted">
          The technical report helps with support. It contains no financial
          data.
        </small>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {report && (
          <>
            {(report.optionalFeatures.statusRead === "unavailable" ||
              report.browser.persistentStorage === "unavailable") && (
              <p className="notice warning" role="status">
                Some details weren't available and are marked as such.
              </p>
            )}
            <details open>
              <summary>Technical report preview</summary>
              <pre style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                {JSON.stringify(report, null, 2)}
              </pre>
            </details>
            <Button
              secondary
              onClick={() => {
                setError("");
                try {
                  download(
                    "Pennywise-technical-support.json",
                    JSON.stringify(report, null, 2),
                  );
                } catch {
                  setError(
                    "The download couldn't start. Your data is unchanged.",
                  );
                }
              }}
            >
              Download technical report
            </Button>
          </>
        )}
      </Card>
    </section>
  );
}
