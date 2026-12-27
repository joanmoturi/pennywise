import { useMemo, useState } from "react";
import { CalendarDays, Copy, Check, Archive, Paperclip } from "lucide-react";
import { useApp } from "./context";
import { mpesaBalanceCheck } from "./notifications";
import {
  uid,
  today,
  addDays,
  type Budget,
  type PaymentEvent,
  type Transaction,
  netWorthParts,
  type NetWorthPart,
} from "./domain";
import { sum, formatMoney } from "./money";
import {
  accountBalances,
  outstanding,
  reserveBalance,
  necessitiesFunding,
  coupon,
  eventRemaining,
  eventStatus,
  budgetStats,
} from "./engine";
import {
  editRecord,
  deleteRecord,
  editTransaction,
  deleteTransaction,
  addSchedule,
  receive,
  transferReserve,
  type Collection,
} from "./forms";
import {
  PageHead,
  Card,
  ItemRow,
  Metric,
  Empty,
  AddButton,
  Button,
  Badge,
  Actions,
  Table,
  Progress,
  errorMessage,
} from "./ui";
import { download } from "./storage";
import { effectiveAllocations } from "./expense-engine";
import {
  BudgetActivity,
  allocationDialog,
  allocationFields,
  withCategorySuggestions,
} from "./connected-ui";
import { summary } from "./engine";
import { editBond, addPublishedCouponDates } from "./bond-lookup-ui";
import { pasteExpenses } from "./pasted-expenses-ui";

export function AccountsPage() {
  const app = useApp();
  const { state: s } = app;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const month = thisMonth();
  const [from, setFrom] = useState(month.from);
  const [to, setTo] = useState(month.to);
  const validRange = Boolean(from && to && from <= to);
  const startBalances = useMemo(
    () => accountBalances(s, addDays(from || month.from, -1)),
    [s, from, month.from],
  );
  const balances = useMemo(
    () => accountBalances(s, to || month.to),
    [s, to, month.to],
  );
  const position = summary(s);
  const mpesaChecks = useMemo(
    () =>
      new Map(
        mpesaBalanceCheck(s)
          .filter((c) => c.difference !== 0)
          .map((c) => [c.accountId, c]),
      ),
    [s],
  );
  const customDates = from !== month.from || to !== month.to;
  return (
    <>
      <PageHead
        title="Accounts"
        action={
          <AddButton onClick={() => editRecord(app, "accounts")}>
            Add account
          </AddButton>
        }
      />
      <div className="metrics">
        <Metric label="Cash" value={fmt(position.liquid)} />
        <Metric label="I owe" value={fmt(position.liabilities)} />
        <Metric label="Owed to me" value={fmt(position.receivables)} />
        <Metric
          label="Net position"
          value={fmt(position.netWorth)}
          hint={
            s.settings.netWorthExcludes?.length
              ? `Not counted: ${s.settings.netWorthExcludes.map((p) => netWorthLabels[p].toLowerCase()).join(", ")}`
              : position.businessCash
                ? `Business cash: ${fmt(position.businessCash)}`
                : undefined
          }
        />
      </div>
      {!validRange && s.accounts.length > 0 && (
        <p className="error">Choose a start date on or before the end date.</p>
      )}
      {!s.accounts.length ? (
        <Empty title="Give your money a home">
          Add your bank, cash and mobile-money accounts.
        </Empty>
      ) : (
        <div className="cards item-list">
          {s.accounts.map((a) => {
            const balance = balances.get(a.id)!;
            const start = startBalances.get(a.id)!;
            const check = mpesaChecks.get(a.id);
            const business = s.businesses.find((b) => b.id === a.businessId);
            return (
              <ItemRow
                key={a.id}
                title={a.name}
                amount={fmt(balance)}
                note={
                  <>
                    {a.kind}
                    {business && ` · ${business.name}`}
                    {check && <Badge warning>Check balance</Badge>}
                  </>
                }
              >
                {check && (
                  <div className="notice">
                    <p>
                      M-Pesa says {fmt(check.mpesa)} ({shortDate(check.date)}).
                      Pennywise shows {fmt(check.pennywise)}.
                    </p>
                    <Button
                      secondary
                      onClick={() =>
                        void app.mutate("Match M-Pesa balance", (state) => {
                          const check = mpesaBalanceCheck(state).find(
                            (c) => c.accountId === a.id,
                          );
                          if (!check?.difference) return;
                          state.accounts.find((x) => x.id === a.id)!.opening +=
                            check.difference;
                        })
                      }
                    >
                      Use M-Pesa&apos;s balance
                    </Button>
                  </div>
                )}
                <dl>
                  <dt>{shortDate(from || month.from)}</dt>
                  <dd>{fmt(start)}</dd>
                  <dt>{shortDate(to || month.to)}</dt>
                  <dd>
                    {fmt(balance)} ({change(balance - start, fmt)})
                  </dd>
                  {a.keywords && (
                    <>
                      <dt>Card or account numbers</dt>
                      <dd>{a.keywords.join(", ")}</dd>
                    </>
                  )}
                  {a.restricted > 0 && (
                    <>
                      <dt>Restricted</dt>
                      <dd>{fmt(a.restricted)}</dd>
                    </>
                  )}
                </dl>
                {a.notes && <p>{a.notes}</p>}
                <Actions
                  label={a.name}
                  edit={() => editRecord(app, "accounts", a)}
                  remove={() => deleteRecord(app, "accounts", a)}
                />
              </ItemRow>
            );
          })}
        </div>
      )}
      {s.accounts.length > 0 && (
        <details className="page-options" open={customDates || undefined}>
          <summary>
            Balance dates: {shortDate(from || month.from)} –{" "}
            {shortDate(to || month.to)}
          </summary>
          <div className="toolbar">
            <label>
              From
              <input
                aria-label="Balances from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </label>
            <label>
              To
              <input
                aria-label="Balances to"
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </label>
            {customDates && (
              <Button
                secondary
                onClick={() => {
                  setFrom(month.from);
                  setTo(month.to);
                }}
              >
                This month
              </Button>
            )}
          </div>
        </details>
      )}
      <button
        type="button"
        className="text-button"
        onClick={() => chooseNetWorthParts(app)}
      >
        Choose what counts in net position
      </button>
    </>
  );
}
export function TransactionsPage() {
  const app = useApp();
  const { state: s } = app;
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [ascending, setAscending] = useState(false);
  const [account, setAccount] = useState("");
  const [offset, setOffset] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const activeFilters = [type, account, start, end].filter(Boolean).length;
  const pageSize = 50;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const txs = useMemo(
    () =>
      (ascending ? s.transactions : [...s.transactions].reverse())
        .filter(
          (t) =>
            (!type || t.type === type) &&
            (!account || t.accountId === account) &&
            (!start || t.date >= start) &&
            (!end || t.date <= end) &&
            `${t.description} ${t.category} ${t.subcategory} ${t.notes}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .sort((a, b) => (ascending ? 1 : -1) * a.date.localeCompare(b.date)),
    [s.transactions, type, account, start, end, search, ascending],
  );
  const pageOffset = Math.min(
    offset,
    Math.max(0, Math.ceil(txs.length / pageSize) - 1) * pageSize,
  );
  const visible = txs.slice(pageOffset, pageOffset + pageSize);
  async function attach(t: Transaction, file: File) {
    try {
      if (
        !["image/png", "image/jpeg", "application/pdf"].includes(file.type) ||
        file.size > 2_000_000
      )
        throw new Error("Use PNG, JPEG or PDF receipts up to 2 MB");
      const reader = new FileReader();
      const data = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      await app.mutate("Attach local receipt", (s) => {
        s.transactions.find((r) => r.id === t.id)!.receipt = {
          name: file.name,
          mime: file.type as "image/png" | "image/jpeg" | "application/pdf",
          data,
        };
      });
    } catch (error) {
      app.notify(errorMessage(error));
    }
  }
  return (
    <>
      <PageHead
        title="Transactions"
        action={
          <div className="actions">
            <Button secondary onClick={() => pasteExpenses(app)}>
              Paste expenses
            </Button>
            <AddButton onClick={() => editTransaction(app)}>
              Add transaction
            </AddButton>
          </div>
        }
      />
      <div
        className={`toolbar filters ${filtersOpen ? "open" : ""}`}
        onChange={() => setOffset(0)}
      >
        <input
          aria-label="Search transactions"
          placeholder="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <button
          type="button"
          className="button secondary filter-toggle"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          Filters{activeFilters > 0 && ` (${activeFilters})`}
        </button>
        <select
          aria-label="Filter transaction type"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">All types</option>
          {[...new Set(s.transactions.map((t) => t.type))].map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <select
          aria-label="Filter account"
          value={account}
          onChange={(e) => setAccount(e.target.value)}
        >
          <option value="">All accounts</option>
          {s.accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <label>
          From
          <input
            aria-label="Transactions from"
            type="date"
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          To
          <input
            aria-label="Transactions to"
            type="date"
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <Button
          secondary
          onClick={() => {
            setAscending(!ascending);
            setOffset(0);
          }}
        >
          {ascending ? "Oldest first" : "Newest first"}
        </Button>
      </div>
      <Card>
        <div className="card-head">
          <h3>{txs.length} entries</h3>
        </div>
        {!txs.length ? (
          <Empty title="A clean slate">
            Record your first expense, receipt or transfer.
          </Empty>
        ) : (
          <Table
            className="compact transactions-table"
            headers={[
              "Date",
              "Description",
              "Account",
              "Type",
              "Amount",
              "Actions",
            ]}
          >
            {visible.map((t) => (
              <tr key={t.id}>
                <td>{t.date}</td>
                <td>
                  <strong>{t.description}</strong>
                  <small>
                    {t.category}
                    {t.subcategory && ` / ${t.subcategory}`}
                  </small>
                  {t.receipt && (
                    <button
                      className="text-button"
                      onClick={() => {
                        const data = t.receipt!.data.split(",")[1];
                        const bytes = Uint8Array.from(atob(data), (c) =>
                          c.charCodeAt(0),
                        );
                        download(
                          t.receipt!.name,
                          new Blob([bytes], { type: t.receipt!.mime }),
                        );
                      }}
                    >
                      Download receipt
                    </button>
                  )}
                </td>
                <td>{s.accounts.find((a) => a.id === t.accountId)?.name}</td>
                <td>
                  <Badge>{t.type.replaceAll("_", " ")}</Badge>
                </td>
                <td className="amount">{fmt(t.amount)}</td>
                <td>
                  <div className="actions">
                    <Actions
                      label={t.description}
                      edit={() => editTransaction(app, t)}
                      remove={() => deleteTransaction(app, t)}
                    />
                    <label
                      className="icon-button"
                      aria-label={`Attach receipt to ${t.description}`}
                    >
                      <Paperclip size={16} />
                      <input
                        type="file"
                        className="visually-hidden"
                        accept="image/png,image/jpeg,application/pdf"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void attach(t, file);
                        }}
                      />
                    </label>
                  </div>
                </td>
              </tr>
            ))}
          </Table>
        )}
        {txs.length > pageSize && (
          <nav className="pagination" aria-label="Transaction pages">
            <Button
              secondary
              disabled={pageOffset === 0}
              onClick={() => setOffset(Math.max(0, pageOffset - pageSize))}
            >
              Previous
            </Button>
            <span role="status">
              {pageOffset + 1}-{Math.min(pageOffset + pageSize, txs.length)} of{" "}
              {txs.length} entries
            </span>
            <Button
              secondary
              disabled={pageOffset + pageSize >= txs.length}
              onClick={() => setOffset(pageOffset + pageSize)}
            >
              Next
            </Button>
          </nav>
        )}
      </Card>
    </>
  );
}
export function PaymentCalendar({
  sourceId,
  kinds,
}: {
  sourceId?: string;
  kinds?: readonly PaymentEvent["kind"][];
}) {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const [span, setSpan] = useState<"3" | "12" | "custom">("3");
  const [customFrom, setCustomFrom] = useState(today());
  const [customTo, setCustomTo] = useState(monthsAhead(12));
  const from = span === "custom" ? customFrom : today();
  const to = span === "custom" ? customTo : monthsAhead(Number(span));
  const validRange = Boolean(from && to && from <= to);
  const events = s.events
    .filter(
      (e) =>
        (!sourceId || e.sourceId === sourceId) &&
        (!kinds || kinds.includes(e.kind)) &&
        validRange &&
        e.due <= to &&
        // Earlier payments still unpaid stay visible so a late one isn't lost.
        (e.due >= from ||
          (e.status !== "cancelled" && eventRemaining(s, e) > 0)),
    )
    .sort((a, b) => a.due.localeCompare(b.due));
  const stillExpected = sum(
    events
      .filter((e) => e.status !== "cancelled")
      .map((e) => eventRemaining(s, e)),
  );
  function edit(e: PaymentEvent) {
    app.dialog({
      title: "Edit expected payment",
      fields: [
        { key: "due", label: "Expected date", type: "date" },
        { key: "amount", label: "Expected net amount", type: "money" },
        {
          key: "status",
          label: "Status",
          type: "select",
          options: ["expected", "delayed", "cancelled"].map((value) => ({
            value,
            label: value,
          })),
        },
        {
          key: "reliability",
          label: "Reliability",
          type: "select",
          options: ["confirmed", "reliable", "uncertain"].map((value) => ({
            value,
            label: value,
          })),
        },
        { key: "notes", label: "Notes", type: "textarea" },
      ],
      values: { ...e },
      submit: async (v) =>
        app.mutate("Correct expected payment", (s) => {
          s.events[s.events.findIndex((r) => r.id === e.id)] =
            v as PaymentEvent;
        }),
    });
  }
  return (
    <Card>
      <div className="card-head">
        <h3>
          <CalendarDays size={18} />
          Payment calendar
        </h3>
        <select
          aria-label="Payment dates to show"
          value={span}
          onChange={(e) => setSpan(e.target.value as typeof span)}
        >
          <option value="3">Next 3 months</option>
          <option value="12">Next 12 months</option>
          <option value="custom">Custom dates</option>
        </select>
      </div>
      {span === "custom" && (
        <div className="toolbar">
          <label>
            From
            <input
              type="date"
              aria-label="Payments from"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
          </label>
          <label>
            To
            <input
              type="date"
              aria-label="Payments to"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </label>
        </div>
      )}
      {!validRange && (
        <p className="error" role="alert">
          The start date must be on or before the end date.
        </p>
      )}
      {validRange && events.length > 0 && (
        <p className="muted small">
          Still expected up to {shortDate(to)}:{" "}
          <strong>{fmt(stillExpected)}</strong>
        </p>
      )}
      {!events.length ? (
        <p className="muted">
          {s.events.length
            ? "No payment dates in this period."
            : "No payment dates yet."}
        </p>
      ) : (
        <Table
          className="compact calendar-table"
          headers={[
            "Expected date",
            "Source",
            "Expected / remaining",
            "Status",
            "Actions",
          ]}
        >
          {events.map((e) => (
            <tr key={e.id}>
              <td>{e.due}</td>
              <td>
                {
                  [...s.incomes, ...s.bonds, ...s.receivables].find(
                    (r) => r.id === e.sourceId,
                  )?.name
                }
                {(e.kind === "bond" || e.reliability === "uncertain") && (
                  <small>
                    {[
                      e.kind === "bond" && "Bond",
                      e.reliability === "uncertain" && "uncertain",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                )}
              </td>
              <td>
                {fmt(e.amount)}
                {eventRemaining(s, e) !== e.amount && (
                  <small>Remaining: {fmt(eventRemaining(s, e))}</small>
                )}
              </td>
              <td className={eventStatus(s, e) === "expected" ? "quiet" : ""}>
                <Badge warning={eventStatus(s, e) === "delayed"}>
                  {eventStatus(s, e)}
                </Badge>
              </td>
              <td>
                <div className="actions">
                  {e.status !== "cancelled" && eventRemaining(s, e) > 0 && (
                    <Button secondary onClick={() => receive(app, e.id)}>
                      Receive
                    </Button>
                  )}
                  <button className="text-button" onClick={() => edit(e)}>
                    Edit
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
export function IncomePage() {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const regular = [
    "weekly",
    "fortnightly",
    "monthly",
    "quarterly",
    "semiannual",
    "annual",
  ];
  // Finished: inactive, or a one-off/irregular source whose dates are all received
  // or cancelled. Hidden from the main cards, never deleted.
  const isFinished = (i: (typeof s.incomes)[number]) => {
    if (!i.active) return true;
    if (regular.includes(i.frequency)) return false;
    const dates = s.events.filter(
      (e) => e.kind === "income" && e.sourceId === i.id,
    );
    return (
      dates.some((e) => e.status !== "cancelled") &&
      dates.every((e) => e.status === "cancelled" || eventRemaining(s, e) === 0)
    );
  };
  const finished = s.incomes.filter(isFinished);
  const current = s.incomes.filter((i) => !isFinished(i));
  const incomeRow = (i: (typeof s.incomes)[number]) => {
    const business = s.businesses.find(
      (b) =>
        b.id ===
        (i.businessId ??
          s.accounts.find((a) => a.id === i.accountId)?.businessId),
    );
    return (
      <ItemRow
        key={i.id}
        title={i.name}
        amount={fmt(i.amount)}
        note={
          <>
            {i.frequency}
            {!i.active && " · inactive"}
            {i.active && i.reliability === "uncertain" && " · uncertain"}
            {business && ` · ${business.name}`}
          </>
        }
      >
        <dl>
          <dt>Type</dt>
          <dd>{i.type}</dd>
          <dt>Received so far</dt>
          <dd>
            {fmt(
              sum(
                s.transactions
                  .filter((t) => t.relatedId === i.id && t.type === "income")
                  .map((t) => t.amount),
              ),
            )}
          </dd>
        </dl>
        <div className="actions">
          <Button secondary onClick={() => addSchedule(app, "income", i.id)}>
            Add payment dates
          </Button>
          <Actions
            label={i.name}
            edit={() => editRecord(app, "incomes", i)}
            remove={() => deleteRecord(app, "incomes", i)}
          />
        </div>
      </ItemRow>
    );
  };
  return (
    <>
      <PageHead
        title="Income"
        subtitle={`This month: ${fmt(summary(s).income)}`}
        action={
          <AddButton onClick={() => editRecord(app, "incomes")}>
            Add income
          </AddButton>
        }
      />
      {!s.incomes.length && !s.bonds.length ? (
        <Empty title="Build your income picture">
          Add your salary, rent, business or other income.
        </Empty>
      ) : (
        <PaymentCalendar kinds={["income", "bond"]} />
      )}
      {current.length > 0 && (
        <section aria-labelledby="income-sources-heading">
          <h2 id="income-sources-heading">Sources</h2>
          <div className="cards item-list">{current.map(incomeRow)}</div>
        </section>
      )}
      {s.bonds.length > 0 && (
        <section aria-labelledby="bond-income-heading">
          <h2 id="bond-income-heading">Bond coupon income</h2>
          <div className="cards item-list">
            {s.bonds.map((b) => {
              const receipts = s.transactions
                .filter((t) => t.relatedId === b.id && t.type === "income")
                .sort((a, b) => b.date.localeCompare(a.date));
              const next = s.events
                .filter(
                  (e) =>
                    e.kind === "bond" &&
                    e.sourceId === b.id &&
                    e.status !== "cancelled",
                )
                .sort((a, b) => a.due.localeCompare(b.due))
                .find((e) => eventRemaining(s, e) > 0);
              return (
                <ItemRow
                  key={b.id}
                  title={b.name}
                  amount={fmt(coupon(b).net)}
                  note={next ? `Next ${next.due}` : "No dates yet"}
                >
                  <dl>
                    <dt>Bond</dt>
                    <dd>{b.identifier}</dd>
                    <dt>Payments per year</dt>
                    <dd>{b.paymentsPerYear}</dd>
                    <dt>Actual received</dt>
                    <dd>{fmt(sum(receipts.map((t) => t.amount)))}</dd>
                    <dt>Next unpaid coupon</dt>
                    <dd>{next?.due ?? "No unpaid dates configured"}</dd>
                    {next && (
                      <>
                        <dt>Still expected</dt>
                        <dd>
                          {fmt(eventRemaining(s, next))} /{" "}
                          {eventStatus(s, next)}
                        </dd>
                      </>
                    )}
                    <dt>Receiving account</dt>
                    <dd>
                      {s.accounts.find((a) => a.id === b.accountId)?.name}
                    </dd>
                  </dl>
                  <div className="actions">
                    <Button
                      secondary
                      onClick={() => addSchedule(app, "bond", b.id)}
                    >
                      Add payment dates
                    </Button>
                    <button
                      className="text-button"
                      onClick={() => app.navigate("bonds")}
                    >
                      Manage bond
                    </button>
                  </div>
                  <details>
                    <summary>
                      Recent coupon receipts ({receipts.length})
                    </summary>
                    {receipts.length ? (
                      <Table headers={["Date received", "Amount", "Account"]}>
                        {receipts.slice(0, 5).map((t) => (
                          <tr key={t.id}>
                            <td>{t.date}</td>
                            <td>{fmt(t.amount)}</td>
                            <td>
                              {
                                s.accounts.find((a) => a.id === t.accountId)
                                  ?.name
                              }
                            </td>
                          </tr>
                        ))}
                      </Table>
                    ) : (
                      <p>None yet.</p>
                    )}
                  </details>
                </ItemRow>
              );
            })}
          </div>
        </section>
      )}
      {finished.length > 0 && (
        <details>
          <summary>Finished ({finished.length})</summary>
          <div className="cards item-list">{finished.map(incomeRow)}</div>
        </details>
      )}
      {s.businesses.length > 0 && (
        <button
          className="text-button"
          onClick={() => app.navigate("businesses")}
        >
          Business revenue & distributions
        </button>
      )}
    </>
  );
}
export function BondsPage() {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  return (
    <>
      <PageHead
        title="Bonds"
        action={<AddButton onClick={() => editBond(app)}>Add bond</AddButton>}
      />
      {!s.bonds.length ? (
        <Empty title="Add a bond from your records">
          Enter your bond details, or look them up.
        </Empty>
      ) : (
        <div className="cards item-list">
          {s.bonds.map((b) => (
            <ItemRow
              key={b.id}
              title={b.name}
              amount={fmt(b.principal)}
              note={`${b.identifier} · matures ${b.maturity}`}
            >
              <dl>
                <dt>Issuer</dt>
                <dd>{b.issuer}</dd>
                <dt>Payments per year</dt>
                <dd>{b.paymentsPerYear}</dd>
                <dt>Coupon before tax</dt>
                <dd>{fmt(coupon(b).gross)}</dd>
                <dt>Tax</dt>
                <dd>{fmt(coupon(b).tax)}</dd>
                <dt>Coupon you get</dt>
                <dd>{fmt(coupon(b).net)}</dd>
                {b.reference && (
                  <>
                    <dt>Official reference</dt>
                    <dd>
                      {b.reference.isin}, checked {b.reference.verifiedAt}
                    </dd>
                  </>
                )}
              </dl>
              <div className="actions">
                <Button
                  secondary
                  onClick={() => addSchedule(app, "bond", b.id)}
                >
                  Configure payment dates
                </Button>
                {b.reference && (
                  <Button secondary onClick={() => editBond(app, b)}>
                    Refresh / review bond details
                  </Button>
                )}
                {b.reference && b.reference.couponDates.length > 0 && (
                  <Button
                    secondary
                    onClick={() => addPublishedCouponDates(app, b)}
                  >
                    Review published expected dates
                  </Button>
                )}
                <button
                  className="text-button"
                  onClick={() =>
                    editTransaction(app, undefined, {
                      type: "bond_maturity",
                      relatedId: b.id,
                      accountId: b.accountId,
                      category: "Principal recovery",
                      description: `Maturity: ${b.name}`,
                    })
                  }
                >
                  Record principal recovery
                </button>
                <Actions
                  label={b.name}
                  edit={() => editBond(app, b)}
                  remove={() => deleteRecord(app, "bonds", b)}
                />
              </div>
            </ItemRow>
          ))}
        </div>
      )}
      <PaymentCalendar kinds={["bond"]} />
    </>
  );
}
export function ObligationsPage({
  receivables = false,
}: {
  receivables?: boolean;
}) {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const kind: Collection = receivables ? "receivables" : "liabilities";
  const records = receivables ? s.receivables : s.liabilities;
  const changeDebtView = (section: string) => {
    app.navigate(section);
    requestAnimationFrame(() =>
      document.getElementById(`debt-tab-${section}`)?.focus(),
    );
  };
  return (
    <>
      <PageHead
        title={receivables ? "Owed to me" : "I owe"}
        action={
          <AddButton onClick={() => editRecord(app, kind)}>
            {receivables ? "Add receivable" : "Add liability"}
          </AddButton>
        }
      />
      <div
        className="actions"
        role="tablist"
        aria-label="Debts"
        onKeyDown={(event) => {
          const section =
            event.key === "ArrowRight" || event.key === "ArrowLeft"
              ? receivables
                ? "obligations"
                : "receivables"
              : event.key === "Home"
                ? "obligations"
                : event.key === "End"
                  ? "receivables"
                  : "";
          if (section) {
            event.preventDefault();
            changeDebtView(section);
          }
        }}
      >
        <button
          role="tab"
          id="debt-tab-obligations"
          tabIndex={receivables ? -1 : 0}
          aria-selected={!receivables}
          className="button secondary"
          onClick={() => changeDebtView("obligations")}
        >
          I owe
        </button>
        <button
          role="tab"
          id="debt-tab-receivables"
          tabIndex={receivables ? 0 : -1}
          aria-selected={receivables}
          className="button secondary"
          onClick={() => changeDebtView("receivables")}
        >
          Owed to me
        </button>
      </div>
      {!records.length ? (
        <Empty
          title={
            receivables
              ? "Track lending clearly"
              : "Keep borrowed money visible"
          }
        />
      ) : (
        <div className="grid cards">
          {records.map((r) => {
            const left = outstanding(
              s,
              r.id,
              receivables ? "receivable" : "liability",
            );
            const written =
              receivables &&
              s.receivables.find((a) => a.id === r.id)?.writtenOff;
            return (
              <Card key={r.id}>
                <div className="card-head">
                  <Badge warning={left > 0 && r.due < today()}>
                    {written
                      ? "written off"
                      : left === 0
                        ? "fully repaid"
                        : r.due < today()
                          ? "overdue"
                          : left < r.principal
                            ? "partially repaid"
                            : "outstanding"}
                  </Badge>
                  <Actions
                    label={r.name}
                    edit={() => editRecord(app, kind, r)}
                    remove={() => deleteRecord(app, kind, r)}
                  />
                </div>
                <h3>{r.name}</h3>
                <div className="big-number">{fmt(left)}</div>
                <p>
                  Due {r.due} / priority {r.priority}
                </p>
                <Progress value={r.principal - left} total={r.principal} />
                <small>Original principal: {fmt(r.principal)}</small>
                <p>
                  Already {receivables ? "received" : "paid"}:{" "}
                  {fmt(r.principal - left)} / originated {r.date}
                </p>
                <Button
                  secondary
                  onClick={() =>
                    editTransaction(app, undefined, {
                      type: receivables
                        ? "loan_recovery"
                        : "liability_repayment",
                      relatedId: r.id,
                      accountId: r.accountId,
                      amount: left,
                      category: receivables
                        ? "Loan recovery"
                        : "Business repayment",
                      description: `Repayment: ${r.name}`,
                    })
                  }
                  disabled={left === 0}
                >
                  Record repayment
                </Button>
                <button
                  className="text-button"
                  onClick={() =>
                    editTransaction(app, undefined, {
                      type: receivables
                        ? "loan_disbursement"
                        : "liability_draw",
                      relatedId: r.id,
                      amount: r.principal,
                      accountId: r.accountId,
                      category: receivables
                        ? "Loan disbursement"
                        : "Borrowed business funds",
                      description: `${receivables ? "Lend" : "Draw"}: ${r.name}`,
                    })
                  }
                >
                  Record new {receivables ? "disbursement" : "draw"}
                </button>
                {receivables && (
                  <>
                    <button
                      className="text-button"
                      onClick={() => addSchedule(app, "receivable", r.id)}
                    >
                      Add repayment schedule
                    </button>
                    {!written && (
                      <button
                        className="text-button danger"
                        onClick={() =>
                          app.confirm(
                            "Write off this loan?",
                            "The outstanding receivable will be removed from asset totals, but its historical transactions are preserved.",
                            async () =>
                              app.mutate("Write off receivable", (s) => {
                                s.receivables.find(
                                  (a) => a.id === r.id,
                                )!.writtenOff = true;
                              }),
                          )
                        }
                      >
                        Write off balance
                      </button>
                    )}
                  </>
                )}
                <details>
                  <summary>Repayment history</summary>
                  {s.transactions
                    .filter((t) => t.relatedId === r.id)
                    .map((t) => (
                      <p key={t.id}>
                        {t.date} / {t.type.replaceAll("_", " ")} /{" "}
                        {fmt(t.amount)}
                      </p>
                    ))}
                </details>
              </Card>
            );
          })}
        </div>
      )}
      {receivables ? (
        <PaymentCalendar kinds={["receivable"]} />
      ) : (
        <Necessities />
      )}
    </>
  );
}
export function Necessities() {
  const app = useApp();
  const fmt = (n: number) => formatMoney(n, app.state.settings.currency);
  const funded = necessitiesFunding(app.state);
  return (
    <Card>
      <div className="card-head">
        <div>
          <h3>Necessities first</h3>
        </div>
        <AddButton onClick={() => editRecord(app, "necessities")}>
          Add necessity
        </AddButton>
      </div>
      {!funded.length ? (
        <p>List unavoidable bills and their real due dates.</p>
      ) : (
        <Table
          headers={[
            "Necessity",
            "Due",
            "Outstanding / funded",
            "Status",
            "Actions",
          ]}
        >
          {funded.map((n) => (
            <tr key={n.id}>
              <td>
                {n.name}
                <small>
                  {n.category} / {n.essential ? "essential" : "discretionary"}
                </small>
              </td>
              <td>{n.due}</td>
              <td>
                {fmt(n.outstanding)}
                <small>Funded: {fmt(n.funded)}</small>
              </td>
              <td>
                <Badge
                  warning={
                    n.status === "unfunded" ||
                    (n.due < today() && n.outstanding > 0)
                  }
                >
                  {n.status}
                  {n.due < today() && n.outstanding > 0 ? " / overdue" : ""}
                </Badge>
              </td>
              <td>
                <div className="actions">
                  <Button
                    secondary
                    disabled={n.outstanding === 0}
                    onClick={() =>
                      editTransaction(app, undefined, {
                        type: "expense",
                        amount: n.outstanding,
                        relatedId: n.id,
                        description: n.name,
                        category: n.category,
                      })
                    }
                  >
                    Pay
                  </Button>
                  <Actions
                    label={n.name}
                    edit={() =>
                      editRecord(
                        app,
                        "necessities",
                        app.state.necessities.find((r) => r.id === n.id)!,
                      )
                    }
                    remove={() =>
                      deleteRecord(
                        app,
                        "necessities",
                        app.state.necessities.find((r) => r.id === n.id)!,
                      )
                    }
                  />
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
export function ReservesPage() {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  return (
    <>
      <PageHead
        title="Reserves"
        action={
          <AddButton onClick={() => editRecord(app, "reserves")}>
            Add reserve
          </AddButton>
        }
      />
      {!s.reserves.length ? (
        <Empty title="Give future expenses a funding plan">
          Create emergency, medical, annual insurance or other savings pots.
        </Empty>
      ) : (
        <div className="grid cards">
          {s.reserves.map((r) => (
            <Card key={r.id}>
              <div className="card-head">
                <Badge>{r.emergency ? "emergency" : r.frequency}</Badge>
                <Actions
                  label={r.name}
                  edit={() => editRecord(app, "reserves", r)}
                  remove={() => deleteRecord(app, "reserves", r)}
                />
              </div>
              <h3>{r.name}</h3>
              <div className="big-number">{fmt(reserveBalance(s, r.id))}</div>
              <Progress value={reserveBalance(s, r.id)} total={r.target} />
              <p>
                Target {fmt(r.target)} by {r.due}
              </p>
              <small>
                Planned contribution: {fmt(r.contribution)} / {r.frequency}
              </small>
              <small>
                {s.accounts.find((a) => a.id === r.accountId)?.name}
              </small>
              <div className="actions">
                <Button onClick={() => transferReserve(app, r.id)}>
                  Contribute
                </Button>
                <Button
                  secondary
                  onClick={() => transferReserve(app, r.id, true)}
                >
                  Release
                </Button>
              </div>
              <details>
                <summary>Contribution history</summary>
                {s.transactions
                  .filter((t) => t.reserveId === r.id)
                  .map((t) => (
                    <p key={t.id}>
                      {t.date}: {fmt(t.amount)}
                    </p>
                  ))}
              </details>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
export function BudgetsPage() {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const [selected, setSelected] = useState(s.settings.activeBudgetId);
  const [archived, setArchived] = useState(false);
  const b = s.budgets.find((b) => b.id === selected) || s.budgets[0];
  function allocation(
    b: Budget,
    index?: number,
    automatic?: Budget["allocations"][number],
  ) {
    const current =
      automatic ??
      (index === undefined
        ? {
            category: "",
            amount: 0,
            essential: true,
            priority: 1,
            purpose: "spending",
            rolloverRule: "none",
            rolloverAmount: 0,
          }
        : b.allocations[index]);
    app.dialog({
      title: index === undefined ? "Add category" : "Edit category",
      fields: withCategorySuggestions(allocationFields, app.state),
      values: { ...current },
      submit: async (v) =>
        app.mutate("Save independent budget allocation", (s) => {
          const target = s.budgets.find((a) => a.id === b.id)!;
          const item = v as Budget["allocations"][number];
          if (index === undefined) target.allocations.push(item);
          else target.allocations[index] = item;
        }),
    });
  }
  const stats = budgetStats(s, b);
  return (
    <>
      <PageHead
        title="Budget"
        action={
          <AddButton onClick={() => editRecord(app, "budgets")}>
            New budget
          </AddButton>
        }
      />
      <div className="profile-grid">
        {s.budgets
          .filter((b) => archived || !b.archived)
          .map((profile) => (
            <button
              key={profile.id}
              className={`profile ${profile.id === selected ? "selected" : ""}`}
              onClick={() => setSelected(profile.id)}
            >
              {(profile.id === s.settings.activeBudgetId ||
                profile.archived) && (
                <span>
                  {profile.id === s.settings.activeBudgetId
                    ? "In use"
                    : "Archived"}
                </span>
              )}
              <strong>{profile.name}</strong>
              <small>
                {shortDate(profile.start)} – {shortDate(profile.end)} ·{" "}
                {fmt(budgetStats(s, profile).planned)} planned
              </small>
            </button>
          ))}
      </div>
      {s.budgets.some((b) => b.archived) && (
        <label className="inline-check">
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
          />
          Show archived budgets
        </label>
      )}
      <div className="metrics">
        <Metric label="Planned" value={fmt(stats.planned)} />
        <Metric label="Spent" value={fmt(stats.actual)} />
        <Metric label="Left to spend" value={fmt(stats.remaining)} />
        <Metric
          label={
            stats.unallocated < 0
              ? "Planned more than you have"
              : "Cash not planned yet"
          }
          value={fmt(Math.abs(stats.unallocated))}
        />
      </div>
      <Card>
        <div className="card-head">
          <div>
            <h2>{b.name}</h2>
            <p className="muted">
              {b.start} to {b.end}
            </p>
          </div>
          <div className="actions">
            {b.id !== s.settings.activeBudgetId && (
              <Button
                secondary
                disabled={b.archived}
                onClick={() =>
                  void app.mutate(
                    "Activate budget without altering other profiles",
                    (s) => {
                      s.settings.activeBudgetId = b.id;
                    },
                  )
                }
              >
                <Check size={16} />
                Use this budget
              </Button>
            )}
            <button
              className="icon-button"
              aria-label="Edit budget"
              onClick={() => editRecord(app, "budgets", b)}
            >
              <CalendarDays size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="Copy budget"
              onClick={() =>
                void app.mutate("Duplicate independent budget", (s) => {
                  const copy = structuredClone(b);
                  copy.id = uid();
                  copy.profileId = copy.id;
                  copy.name += " (copy)";
                  copy.archived = false;
                  s.budgets.push(copy);
                })
              }
            >
              <Copy size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="Archive budget"
              onClick={() =>
                void app.mutate("Archive budget", (s) => {
                  if (s.settings.activeBudgetId === b.id)
                    throw new Error(
                      "Use another budget before archiving this one.",
                    );
                  s.budgets.find((a) => a.id === b.id)!.archived = !b.archived;
                })
              }
            >
              <Archive size={17} />
            </button>
          </div>
        </div>
        <div className="actions budget-buttons">
          <Button
            secondary
            onClick={() => {
              const start = addDays(b.end, 1);
              // The next period may already exist: show it instead of a second copy.
              const existing = s.budgets.find(
                (o) =>
                  o.profileId === b.profileId &&
                  o.start <= start &&
                  start <= o.end,
              );
              if (existing) {
                setSelected(existing.id);
                return;
              }
              const id = uid();
              void app
                .mutate(
                  "Create next budget period with retained history",
                  (s) => {
                    const next = structuredClone(b);
                    next.id = id;
                    next.start = start;
                    next.end =
                      b.frequency === "monthly"
                        ? new Date(
                            Date.UTC(
                              Number(next.start.slice(0, 4)),
                              Number(next.start.slice(5, 7)),
                              0,
                            ),
                          )
                            .toISOString()
                            .slice(0, 10)
                        : addDays(
                            next.start,
                            Math.round(
                              (Date.parse(b.end) - Date.parse(b.start)) /
                                86400000,
                            ),
                          );
                    next.archived = false;
                    s.budgets.push(next);
                  },
                )
                .then(() => setSelected(id));
            }}
          >
            {b.frequency === "monthly"
              ? "Start next month"
              : "Start next period"}
          </Button>
          <AddButton onClick={() => allocation(b)}>Add category</AddButton>
        </div>
        <BudgetActivity
          budget={b}
          edit={(category) => {
            const index = b.allocations.findIndex(
              (a) => a.category === category,
            );
            if (
              index < 0 &&
              !effectiveAllocations(s, b).some((a) => a.category === category)
            ) {
              allocationDialog(app, b, category);
              return;
            }
            allocation(
              b,
              index >= 0 ? index : undefined,
              index < 0
                ? effectiveAllocations(s, b).find(
                    (a) => a.category === category,
                  )
                : undefined,
            );
          }}
        />
      </Card>
      {s.budgets.filter((b) => !b.archived).length > 1 && (
        <details className="card">
          <summary>Compare budgets</summary>
          <Table headers={["Profile", "Planned", "Actual", "Remaining"]}>
            {s.budgets
              .filter((b) => !b.archived)
              .map((b) => {
                const stats = budgetStats(s, b);
                return (
                  <tr key={b.id}>
                    <td>{b.name}</td>
                    <td>{fmt(stats.planned)}</td>
                    <td>{fmt(stats.actual)}</td>
                    <td>{fmt(stats.remaining)}</td>
                  </tr>
                );
              })}
          </Table>
        </details>
      )}
    </>
  );
}

const netWorthLabels: Record<NetWorthPart, string> = {
  bonds: "Bonds",
  receivables: "Money owed to me",
  investments: "Investment accounts",
  prepaids: "Prepaid items",
};
/** Lets a person leave non-cash holdings (e.g. bonds) out of net position. */
function chooseNetWorthParts(app: ReturnType<typeof useApp>) {
  const excluded = new Set(app.state.settings.netWorthExcludes ?? []);
  app.dialog({
    title: "What counts in net position",
    description: "Untick anything you don't want added to your total.",
    fields: netWorthParts.map((part) => ({
      key: part,
      label: netWorthLabels[part],
      type: "checkbox" as const,
    })),
    values: Object.fromEntries(netWorthParts.map((p) => [p, !excluded.has(p)])),
    submit: async (values) => {
      const excludes = netWorthParts.filter((p) => !values[p]);
      await app.mutate("Choose what counts in net position", (s) => {
        if (excludes.length) s.settings.netWorthExcludes = excludes;
        else delete s.settings.netWorthExcludes;
      });
    },
  });
}

/** The current month, 1st to last day: the default range for balances. */
function thisMonth() {
  const now = today();
  const [y, m] = now.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${now.slice(0, 7)}-01`, to: `${now.slice(0, 7)}-${last}` };
}
/** The date the given number of calendar months from today (day clamped to month end). */
function monthsAhead(months: number) {
  const [y, m, d] = today().split("-").map(Number);
  const last = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last)))
    .toISOString()
    .slice(0, 10);
}
const shortDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
const change = (amount: number, fmt: (n: number) => string) =>
  `${amount >= 0 ? "+" : "−"}${fmt(Math.abs(amount))}`;
