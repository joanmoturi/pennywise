import { useEffect, useState } from "react";
import { Download, Upload, Database } from "lucide-react";
import { useApp } from "./context";
import {
  today,
  initialState,
  transactionTypes,
  type State,
  type Transaction,
} from "./domain";
import { formatMoney, sum } from "./money";
import { reports } from "./reports";
import { summary, accountBalance } from "./engine";
import { editRecord } from "./forms";
import { download } from "./storage";
import { fullBackup } from "./backup";
import { backupFilename } from "./pages-backup";
import { demoState } from "./demo";
import {
  parseCsv,
  previewStatement,
  commitStatement,
  transactionsCsv,
  type ColumnMapping,
  type ImportRow,
} from "./import";
import { AccountsPage } from "./pages-records";
import { PrivacySupportPanel } from "./privacy-support-ui";
import { BackupHealthCard } from "./backup-health-ui";
import { TermsText } from "./terms-ui";
import {
  PageHead,
  Card,
  Metric,
  Button,
  AddButton,
  Badge,
  Table,
  BarChart,
  LineChart,
  errorMessage,
} from "./ui";

export function ReportsPage() {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const [start, setStart] = useState(today().slice(0, 4) + "-01-01");
  const [end, setEnd] = useState(today());
  const report = reports(s, start, end);
  const actual = summary(s);
  return (
    <>
      <PageHead
        title="Reports & insight"
        subtitle="Your records for the selected period."
        action={
          <Button secondary onClick={() => window.print()}>
            Print / save PDF
          </Button>
        }
      />
      <div className="toolbar no-print">
        <label>
          From
          <input
            aria-label="Reports from"
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          To
          <input
            aria-label="Reports to"
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <Button
          secondary
          onClick={() =>
            download(
              `pennywise-transactions-${start}-${end}.csv`,
              transactionsCsv(s, start, end),
              "text/csv;charset=utf-8",
            )
          }
        >
          <Download size={16} />
          Export CSV
        </Button>
      </div>
      {start > end && (
        <p className="error">Start date must precede end date.</p>
      )}
      <p>
        Actual period: {start} - {end}
      </p>
      <div className="metrics">
        <Metric
          label="Earned / distributed income"
          value={fmt(report.income)}
        />
        <Metric label="Expenses" value={fmt(report.expense)} />
        <Metric
          label="Loan principal recoveries"
          value={fmt(report.recoveries)}
          hint="Not new earned income"
        />
        <Metric
          label="Business / debt repayments"
          value={fmt(report.repayments)}
        />
      </div>
      <div className="grid two">
        <BarChart
          title="Expense categories"
          data={report.spending}
          format={fmt}
        />
        <BarChart
          title="Income sources"
          data={report.incomeSources}
          format={fmt}
        />
      </div>
      <div className="grid two">
        <BarChart
          title="Monthly financial trends"
          data={report.monthly.map((m) => ({
            name: m.month,
            amount: m.income,
            secondary: m.expense,
          }))}
          format={fmt}
        />
        <LineChart
          title="Actual month-end liquid cash"
          lines={[
            {
              name: "Liquid cash",
              values: report.monthly.map((m) => m.cash),
              color: "var(--chart-primary)",
            },
          ]}
        />
      </div>
      <div className="metrics">
        <Metric
          label="Bond coupon receipts (period)"
          value={fmt(report.coupons)}
        />
        <Metric
          label="Emergency reserves (current)"
          value={fmt(actual.emergency)}
        />
        <Metric label="Liabilities (current)" value={fmt(actual.liabilities)} />
        <Metric label="Receivables (current)" value={fmt(actual.receivables)} />
      </div>
      <Card>
        <h3>Reserve progress / current balances</h3>
        <Table headers={["Reserve", "Funded", "Target"]}>
          {report.reserves.map((r) => (
            <tr key={r.name}>
              <td>{r.name}</td>
              <td>{fmt(r.amount)}</td>
              <td>{fmt(r.target)}</td>
            </tr>
          ))}
        </Table>
      </Card>
      <LineChart
        title="Actual reserve contribution trend"
        lines={[
          {
            name: "Recorded reserve balance",
            values: report.monthly.map((m) =>
              sum(
                s.transactions
                  .filter(
                    (t) =>
                      t.type === "reserve_transfer" &&
                      t.date <= `${m.month}-31`,
                  )
                  .map((t) => t.amount),
              ),
            ),
            color: "var(--chart-secondary)",
          },
        ]}
      />
      <Card>
        <h3>Ledger supporting this report</h3>
        <Table headers={["Date", "Description", "Type", "Amount"]}>
          {report.transactions.map((t) => (
            <tr key={t.id}>
              <td>{t.date}</td>
              <td>{t.description}</td>
              <td>{t.type}</td>
              <td>{fmt(t.amount)}</td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
export function StatementImport() {
  const app = useApp();
  const s = app.state;
  const [rows, setRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>({
    date: 0,
    description: 1,
    debit: 2,
    credit: 3,
    balance: -1,
    category: "Uncategorised",
    dateFormat: "ISO",
  });
  const [account, setAccount] = useState(s.accounts[0]?.id || "");
  const [preview, setPreview] = useState<ImportRow[]>([]);
  const [error, setError] = useState("");
  async function load(file: File) {
    try {
      if (file.size > 10_000_000) throw new Error("CSV limit is 10 MB");
      setRows(parseCsv(await file.text()));
      setPreview([]);
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function generate() {
    try {
      setPreview(previewStatement(s, rows, mapping, account));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  function change(index: number, apply: (row: ImportRow) => void) {
    setPreview((previous) =>
      previous.map((r, i) => {
        if (i !== index) return r;
        const copy = structuredClone(r);
        apply(copy);
        return copy;
      }),
    );
  }
  const selected = preview.filter((r) => r.selected && r.transaction);
  const projected =
    account && s.accounts.some((a) => a.id === account)
      ? sum([
          accountBalance(s, account),
          ...selected.map((r) =>
            r.transaction!.type === "expense" ||
            [
              "loan_disbursement",
              "liability_repayment",
              "transfer",
              "debt_repayment",
            ].includes(r.transaction!.type)
              ? -r.transaction!.amount
              : r.transaction!.amount,
          ),
        ])
      : 0;
  return (
    <Card className="no-print">
      <div className="card-head">
        <h3>
          <Upload size={19} />
          Bank statement import
        </h3>
        <Badge>Local CSV only</Badge>
      </div>
      <p>Upload a statement, check the rows, then import.</p>
      <label>
        Statement CSV
        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void load(file);
          }}
        />
      </label>
      {rows.length > 0 && (
        <>
          <div className="form-grid">
            <label>
              Receiving / statement account
              <select
                value={account}
                onChange={(e) => {
                  setAccount(e.target.value);
                  setPreview([]);
                }}
              >
                {s.accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            {(
              ["date", "description", "debit", "credit", "balance"] as const
            ).map((key) => (
              <label key={key}>
                {key} column
                <select
                  aria-label={`${key} column`}
                  value={mapping[key]}
                  onChange={(e) => {
                    setMapping({ ...mapping, [key]: Number(e.target.value) });
                    setPreview([]);
                  }}
                >
                  <option value={-1}>Not present</option>
                  {rows[0].map((name, i) => (
                    <option key={i} value={i}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <label>
              Date format
              <select
                value={mapping.dateFormat}
                onChange={(e) => {
                  setMapping({
                    ...mapping,
                    dateFormat: e.target.value as ColumnMapping["dateFormat"],
                  });
                  setPreview([]);
                }}
              >
                <option>ISO</option>
                <option>DMY</option>
                <option>MDY</option>
              </select>
            </label>
            <label>
              Default category
              <input
                value={mapping.category}
                onChange={(e) => {
                  setMapping({ ...mapping, category: e.target.value });
                  setPreview([]);
                }}
              />
            </label>
          </div>
          <Button secondary onClick={generate}>
            Preview import
          </Button>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {preview.length > 0 && (
        <>
          <Table
            headers={[
              "Include",
              "Date / description",
              "Amount / balance",
              "Review",
              "Classification",
              "Related / destination",
            ]}
          >
            {preview.map((r, i) => (
              <tr key={r.row}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={`Include row ${r.row}`}
                    checked={r.selected}
                    disabled={Boolean(r.error || r.duplicate)}
                    onChange={(e) =>
                      change(i, (r) => {
                        r.selected = e.target.checked;
                      })
                    }
                  />
                </td>
                <td>
                  {r.transaction?.date}
                  <small>{r.transaction?.description || `Row ${r.row}`}</small>
                </td>
                <td>
                  {r.transaction &&
                    formatMoney(r.transaction.amount, s.settings.currency)}
                  {r.balance !== undefined && (
                    <small>
                      Statement balance:{" "}
                      {formatMoney(r.balance, s.settings.currency)}
                    </small>
                  )}
                </td>
                <td>
                  {r.error ? (
                    <span className="error">{r.error}</span>
                  ) : (
                    <Badge warning={r.uncertain}>
                      {r.duplicate
                        ? "duplicate"
                        : r.uncertain
                          ? "manual review required"
                          : "ready"}
                    </Badge>
                  )}
                </td>
                <td>
                  {r.transaction && (
                    <>
                      <select
                        aria-label={`Classify row ${r.row}`}
                        value={r.transaction.type}
                        onChange={(e) =>
                          change(i, (r) => {
                            r.transaction!.type = e.target
                              .value as Transaction["type"];
                            delete r.transaction!.relatedId;
                          })
                        }
                      >
                        {transactionTypes
                          .filter(
                            (t) =>
                              ![
                                "reserve_transfer",
                                "bond_maturity",
                                "adjustment",
                              ].includes(t),
                          )
                          .map((t) => (
                            <option key={t} value={t}>
                              {t.replaceAll("_", " ")}
                            </option>
                          ))}
                      </select>
                      <input
                        aria-label={`Category row ${r.row}`}
                        value={r.transaction.category}
                        onChange={(e) =>
                          change(i, (r) => {
                            r.transaction!.category = e.target.value;
                          })
                        }
                      />
                    </>
                  )}
                </td>
                <td>
                  {r.transaction &&
                    (r.transaction.type === "transfer" ? (
                      <select
                        aria-label={`Destination row ${r.row}`}
                        value={r.transaction.destinationId || ""}
                        onChange={(e) =>
                          change(i, (r) => {
                            r.transaction!.destinationId = e.target.value;
                          })
                        }
                      >
                        <option value="">Choose destination</option>
                        {s.accounts
                          .filter((a) => a.id !== account)
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {a.name}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <select
                        aria-label={`Related record row ${r.row}`}
                        value={r.transaction.relatedId || ""}
                        onChange={(e) =>
                          change(i, (r) => {
                            if (e.target.value)
                              r.transaction!.relatedId = e.target.value;
                            else delete r.transaction!.relatedId;
                          })
                        }
                      >
                        <option value="">No linked record</option>
                        {[
                          ...s.incomes,
                          ...s.liabilities,
                          ...s.receivables,
                          ...s.necessities,
                        ].map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    ))}
                </td>
              </tr>
            ))}
          </Table>
          <p>
            Selected: {selected.length}. Projected statement-account balance
            after selected entries:{" "}
            <strong>{formatMoney(projected, s.settings.currency)}</strong>.
          </p>
          <p className="notice">Check this matches your bank statement.</p>
          <Button
            disabled={!selected.length}
            onClick={() =>
              app.confirm(
                "Import approved statement rows?",
                "Only checked rows will be imported. Duplicate detection runs again inside the database transaction; all rows save together or none do.",
                async () => {
                  await app.mutate("Import reviewed CSV statement", (s) =>
                    commitStatement(s, preview),
                  );
                  setPreview([]);
                  setRows([]);
                },
              )
            }
          >
            Import selected rows
          </Button>
        </>
      )}
    </Card>
  );
}
export function SettingsPage() {
  const app = useApp();
  const s = app.state;
  const [storageStatus, setStorageStatus] = useState("Checking…");
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const [estimate, persistent] = await Promise.all([
          navigator.storage?.estimate?.(),
          navigator.storage?.persisted?.(),
        ]);
        if (!active) return;
        const usage = estimate?.usage;
        const quota = estimate?.quota;
        setStorageStatus(
          usage !== undefined && quota
            ? `Using ${(usage / 1048576).toFixed(1)} MB of ${(quota / 1048576).toFixed(0)} MB.${usage / quota >= 0.8 ? " Storage is almost full; back up now." : ""}${persistent ? " Your browser will keep this data." : ""}`
            : "Storage details aren't available.",
        );
      } catch {
        if (active) setStorageStatus("Storage details aren't available.");
      }
    })();
    return () => {
      active = false;
    };
  }, []);
  return (
    <>
      <PageHead title="Settings" />
      <div className="grid two">
        <Card>
          <h3>Preferences</h3>
          <label>
            Currency
            <select
              aria-label="Currency"
              value={s.settings.currency}
              onChange={(e) => {
                const currency = e.target
                  .value as State["settings"]["currency"];
                void app.mutate("Set currency", (s) => {
                  if (
                    s.accounts.length ||
                    s.transactions.length ||
                    s.bonds.length
                  )
                    throw new Error(
                      "Currency can't change once you have records.",
                    );
                  s.settings.currency = currency;
                });
              }}
            >
              {["KES", "USD", "EUR", "GBP"].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label>
            Theme
            <select
              aria-label="Theme"
              value={s.settings.theme}
              onChange={(e) => {
                const theme = e.target.value as "light" | "dark";
                void app.mutate("Change theme", (s) => {
                  s.settings.theme = theme;
                });
              }}
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label>
            Allowance days (when no payday is set)
            <input
              type="number"
              min={1}
              max={730}
              defaultValue={s.settings.allowanceDays}
              onBlur={(e) => {
                const days = Number(e.target.value);
                if (days !== s.settings.allowanceDays)
                  void app.mutate("Set allowance horizon", (s) => {
                    s.settings.allowanceDays = days;
                  });
              }}
            />
          </label>
        </Card>
        <BackupHealthCard />
      </div>
      <AccountsPage />
      <StatementImport />
      <Card>
        <h3>Set up</h3>
        <div className="actions">
          <AddButton onClick={() => editRecord(app, "accounts")}>
            Add account
          </AddButton>
          <Button secondary onClick={() => app.navigate("income")}>
            Income
          </Button>
          <Button secondary onClick={() => app.navigate("obligations")}>
            Commitments
          </Button>
          <Button secondary onClick={() => app.navigate("budgets")}>
            Budget modes
          </Button>
        </div>
      </Card>
      <PrivacySupportPanel />
      <details className="card">
        <summary>Storage on this device</summary>
        <p role="status">{storageStatus}</p>
        <Button
          secondary
          onClick={() => {
            void (async () => {
              try {
                const granted = await navigator.storage?.persist?.();
                if (granted)
                  setStorageStatus("Your browser will keep Pennywise's data.");
                app.notify(
                  granted
                    ? "Your browser will keep Pennywise's data"
                    : "Your browser didn't allow this. Keep backing up.",
                );
              } catch {
                app.notify("Not available in this browser");
              }
            })();
          }}
        >
          <Database size={16} />
          Ask browser to keep my data
        </Button>
      </details>
      <details className="card">
        <summary>Install the app</summary>
        <p>
          In Chrome on Android, open the menu and choose Install app (or Add to
          Home screen).
        </p>
      </details>
      <details className="card" id="terms">
        <summary>Terms</summary>
        <TermsText />
      </details>
      <details className="card">
        <summary>Change history</summary>
        <Table headers={["Revision", "Time", "Action", "Changed records"]}>
          {s.audit
            .slice(-30)
            .reverse()
            .map((a) => (
              <tr key={a.id}>
                <td>{a.revision}</td>
                <td>{a.at}</td>
                <td>{a.action}</td>
                <td>
                  <details>
                    <summary>Inspect changes</summary>
                    <pre>{a.before}</pre>
                    <pre>{a.after}</pre>
                  </details>
                </td>
              </tr>
            ))}
        </Table>
      </details>
      <Card className="danger-zone">
        <h3>Demo & reset</h3>
        <p>Reset deletes all your data on this device.</p>
        <div className="actions">
          <Button
            secondary
            disabled={
              s.accounts.length > 0 ||
              s.transactions.length > 0 ||
              s.businesses.length > 0 ||
              s.allowances.length > 0 ||
              s.budgetChanges.length > 0
            }
            onClick={() =>
              app.confirm(
                "Load fictional demonstration data?",
                "Use this only in an empty database. Reset and remove the demo before recording personal information.",
                async () =>
                  app.mutate("Load labeled fictional demonstration", (s) => {
                    if (
                      s.accounts.length ||
                      s.transactions.length ||
                      s.businesses.length ||
                      s.allowances.length ||
                      s.budgetChanges.length
                    )
                      throw new Error(
                        "Workspace is no longer empty. No records were replaced.",
                      );
                    Object.assign(s, demoState());
                  }),
              )
            }
          >
            Load demonstration
          </Button>
          <Button
            secondary
            onClick={() =>
              app.dialog({
                title: s.settings.demo
                  ? "Remove all demonstration data"
                  : "Reset all financial data",
                description:
                  "Export a backup first. This deletes all records in this app's database. Type RESET to confirm.",
                fields: [{ key: "confirmation", label: "Type RESET" }],
                values: { confirmation: "" },
                submitLabel: "Reset permanently",
                submit: async (v) => {
                  if (v.confirmation !== "RESET")
                    throw new Error("Type RESET exactly");
                  download(
                    backupFilename(true),
                    await fullBackup(await app.repo.read()),
                  );
                  await app.mutate("Reset confirmed by user", (s) =>
                    Object.assign(s, initialState()),
                  );
                },
              })
            }
          >
            {s.settings.demo ? "Remove demo data" : "Reset data"}
          </Button>
        </div>
      </Card>
    </>
  );
}
