import { useState } from "react";
import { ArrowRight, ArrowUp, ArrowDown } from "lucide-react";
import { useApp } from "./context";
import { today, scenarioSchema, type Scenario } from "./domain";
import { formatMoney, sum } from "./money";
import {
  summary,
  dailyAllowance,
  forecast,
  decision,
  allocateWindfall,
  eventRemaining,
  budgetStats,
  budgetActual,
  sourceAccount,
} from "./engine";
import { reports } from "./reports";
import {
  editRecord,
  deleteRecord,
  baseScenario,
  confirmWindfall,
  editTransaction,
} from "./forms";
import {
  PageHead,
  Card,
  Metric,
  Empty,
  AddButton,
  Button,
  Badge,
  Table,
  BarChart,
  LineChart,
  Actions,
  errorMessage,
  Progress,
} from "./ui";
import {
  effectiveAllocations,
  monthlyReview,
  occurrenceRemaining,
  coveringPrepaid,
  prepaidSavings,
  recurringReminders,
} from "./expense-engine";
import { timing } from "./performance";
import { AllowanceWorkspace } from "./pages-connected";
import { businessStats, businessForAccount } from "./connected-finance";
import { BackupHealthCard } from "./backup-health-ui";
import { dailyOverview } from "./daily-overview";

export function OverviewPage() {
  const endCalculation = timing("overview-calculation");
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const totals = summary(s);
  const allowance = dailyAllowance(s);
  const daily = dailyOverview(s);
  const projection = forecast(s, baseScenario());
  const report = reports(s, today().slice(0, 4) + "-01-01", today());
  const next = s.events
    .filter(
      (e) =>
        !businessForAccount(s, sourceAccount(s, e)) &&
        e.due >= today() &&
        e.status === "expected" &&
        eventRemaining(s, e) > 0,
    )
    .sort((a, b) => a.due.localeCompare(b.due))[0];
  const b = s.budgets.find((b) => b.id === s.settings.activeBudgetId)!;
  const budget = budgetStats(s, b);
  const expected = sum(
    s.events
      .filter(
        (e) =>
          !businessForAccount(s, sourceAccount(s, e)) &&
          e.due >= today() &&
          e.status !== "cancelled",
      )
      .map((e) => eventRemaining(s, e)),
  );
  endCalculation();
  return (
    <>
      <PageHead
        title="Overview"
        subtitle={new Date(`${today()}T12:00:00`).toLocaleDateString(
          undefined,
          {
            weekday: "long",
            day: "numeric",
            month: "long",
          },
        )}
        action={
          <Button secondary onClick={() => app.navigate("accounts")}>
            Manage accounts
            <ArrowRight size={16} />
          </Button>
        }
      />
      <div className="actions quick-actions">
        <Button
          onClick={() =>
            s.accounts.length
              ? editTransaction(app)
              : editRecord(app, "accounts")
          }
        >
          Record expense
        </Button>
        <Button
          secondary
          onClick={() =>
            s.accounts.length
              ? editTransaction(app, undefined, {
                  type: "income",
                  category: "Income",
                })
              : editRecord(app, "accounts")
          }
        >
          Record income
        </Button>
        <Button secondary onClick={() => app.navigate("budgets")}>
          Plan a budget
        </Button>
      </div>
      <div className="hero">
        <div>
          <span className="eyebrow">AVAILABLE AFTER COMMITMENTS</span>
          <div className="hero-amount">{fmt(totals.available)}</div>
          <p>Cash you can use now, after what you owe and set aside.</p>
          <Badge>{b.name}</Badge>
        </div>
        <div className="hero-aside">
          <span>Safe discretionary allowance</span>
          <strong>
            {fmt(allowance.daily)}
            <small>/ day</small>
          </strong>
          <p>{allowance.days} day planning horizon</p>
        </div>
      </div>
      <BackupHealthCard />
      <section aria-label="Daily priorities">
        <h2>Your daily overview</h2>
        {totals.available < 0 && (
          <p className="notice warning">
            <strong>Protect the essentials.</strong> Your bills are more than
            your available cash.
          </p>
        )}
        <div className="grid two">
          <Card>
            <div className="card-head">
              <h3>Budget remaining</h3>
              <Badge>{b.name}</Badge>
            </div>
            <p className="daily-amount">{fmt(budget.remaining)}</p>
            <p>
              {fmt(budget.actual)} spent of {fmt(budget.planned)} planned.
            </p>
            <Progress value={budget.actual} total={budget.planned} />
            <Button secondary onClick={() => app.navigate("budgets")}>
              Review budget
            </Button>
          </Card>
          <Card>
            <h3>Transactions to review</h3>
            <p className="daily-amount">{daily.reviewCount}</p>
            <p>
              {daily.reviewCount
                ? "Check these before they're added."
                : "Nothing to review."}
            </p>
            <Button secondary onClick={() => app.navigate("inbox")}>
              Review transaction inbox
            </Button>
          </Card>
        </div>
        <Card>
          <div className="card-head">
            <h3>Upcoming bills & overdue items</h3>
            <Badge
              warning={daily.commitments.some((item) => item.due < today())}
            >
              {daily.commitments.length} to review
            </Badge>
          </div>
          <p>Due in the next 7 days, plus anything overdue.</p>
          {daily.commitments.length ? (
            <ul className="daily-commitments">
              {daily.commitments.slice(0, 4).map((item) => (
                <li key={item.id}>
                  <div>
                    <strong>{item.name}</strong>
                    <p>
                      {item.kind} /{" "}
                      {item.due < today()
                        ? "Overdue"
                        : item.due === today()
                          ? "Due today"
                          : "Due"}{" "}
                      {item.due} / {fmt(item.remaining)} remaining
                    </p>
                  </div>
                  <Button
                    secondary
                    aria-label={`Review ${item.name}`}
                    onClick={() => app.navigate(item.section)}
                  >
                    Review
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p>No bills due in this period.</p>
          )}
          {daily.commitments.length > 4 && (
            <p>
              Showing the first 4 of {daily.commitments.length}. Open Recurring
              Expenses, Debts or Budgets for the full lists.
            </p>
          )}
          <Button secondary onClick={() => app.navigate("recurring")}>
            Manage recurring bills
          </Button>
        </Card>
      </section>
      <details className="overview-details">
        <summary>Financial details & reports</summary>
        <div className="metrics">
          <Metric
            label="Liquid cash"
            value={fmt(totals.liquid)}
            hint="Actual account balances"
          />
          <Metric
            label="Total recorded assets"
            value={fmt(totals.assets)}
            hint={`Net worth: ${fmt(totals.netWorth)}`}
          />
          <Metric
            label="Restricted + reserved"
            value={fmt(sum([totals.restricted, totals.reserves]))}
            hint={`Restricted: ${fmt(totals.restricted)}`}
          />
          <Metric
            label="Outstanding liabilities"
            value={fmt(totals.liabilities)}
            hint="Not personal earned income"
          />
        </div>
        <div className="metrics">
          <Metric
            label="Owed to me (not cash)"
            value={fmt(totals.receivables)}
          />
          <Metric
            label="Business-owned cash"
            value={fmt(totals.businessCash)}
            hint="Excluded from personal available money"
          />
          <Metric
            label="Personal savings / earmarks"
            value={fmt(totals.reserves)}
            hint="Already owned, not extra income"
          />
          <Metric
            label="Month-end available (forecast)"
            value={fmt(
              projection.lines.find(
                (l) =>
                  l.date ===
                  new Date(
                    Date.UTC(
                      Number(today().slice(0, 4)),
                      Number(today().slice(5, 7)),
                      0,
                    ),
                  )
                    .toISOString()
                    .slice(0, 10),
              )?.expected ?? totals.available,
            )}
            hint="After protected money and liabilities; not actual cash"
          />
        </div>
        {s.businesses.length > 0 && (
          <Card>
            <div className="card-head">
              <h3>Business position, separately owned</h3>
              <Button secondary onClick={() => app.navigate("businesses")}>
                Businesses & distributions
              </Button>
            </div>
            {s.businesses.map((b) => {
              const stats = businessStats(s, b.id);
              return (
                <p key={b.id}>
                  <strong>{b.name}</strong>: cash {fmt(stats.cash)} / revenue{" "}
                  {fmt(stats.revenue)} / retained profit {fmt(stats.retained)} /
                  actually distributed to me {fmt(stats.ownerDistributions)}.
                </p>
              );
            })}
            <p>Business money isn't counted as your personal cash.</p>
          </Card>
        )}
        <div className="metrics">
          <Metric
            label="Recurring expenses due this month"
            value={fmt(
              sum(
                s.occurrences
                  .filter((o) => o.due.startsWith(today().slice(0, 7)))
                  .map((o) => occurrenceRemaining(s, o)),
              ),
            )}
          />
          <Metric
            label="Under-budget, not yet saved"
            value={fmt(monthlyReview(s, b).remainingDecision)}
          />
          <Metric
            label="Captured savings / earmarks"
            value={fmt(monthlyReview(s, b).snapshot.saved)}
          />
          <Metric
            label="Advance-payment savings"
            value={fmt(sum(s.prepaids.map(prepaidSavings)))}
          />
        </div>
        <Card>
          <div className="card-head">
            <h3>Planned expenses & coverage</h3>
            <button
              className="text-button"
              onClick={() => app.navigate("review")}
            >
              Monthly review
            </button>
          </div>
          {recurringReminders(s)
            .slice(0, 5)
            .map((o) => (
              <p key={o.id} className="notice warning">
                <strong>Recurring reminder:</strong>{" "}
                {s.recurring.find((r) => r.id === o.recurringId)?.name} / due{" "}
                {o.due} / unpaid {fmt(occurrenceRemaining(s, o))}.
              </p>
            ))}
          <p>
            {s.occasional.filter((o) => o.month >= today().slice(0, 7)).length}{" "}
            upcoming occasional plans /{" "}
            {
              s.occurrences.filter(
                (o) =>
                  coveringPrepaid(s, o) &&
                  o.due.startsWith(today().slice(0, 7)),
              ).length
            }{" "}
            recurring periods already prepaid / remaining budget{" "}
            {fmt(budget.remaining)}.
          </p>
          {s.prepaids
            .filter(
              (p) =>
                !p.terminatedOn &&
                p.coverageEnd >= today() &&
                p.coverageEnd <=
                  new Date(Date.parse(today()) + 30 * 86400000)
                    .toISOString()
                    .slice(0, 10),
            )
            .map((p) => (
              <p key={p.id}>
                {p.name} renews after {p.coverageEnd}.
              </p>
            ))}
        </Card>
        <div className="grid two">
          <Card>
            <div className="card-head">
              <h3>This month's rhythm</h3>
              <Badge>Actual only</Badge>
            </div>
            <div className="mini-metrics">
              <div>
                <span>Earned / distributed income</span>
                <strong>{fmt(totals.income)}</strong>
              </div>
              <div>
                <span>Expenses</span>
                <strong>{fmt(totals.expenses)}</strong>
              </div>
            </div>
            <h4>Active budget consumption</h4>
            <Progress value={budget.actual} total={budget.planned} />
            <p>
              {fmt(budget.actual)} spent of {fmt(budget.planned)} planned
            </p>
            <button
              className="text-button"
              onClick={() => app.navigate("budgets")}
            >
              Review category allocations <ArrowRight size={15} />
            </button>
          </Card>
          <Card>
            <h3>On the horizon</h3>
            <dl>
              <dt>Next expected receipt</dt>
              <dd>
                {next
                  ? `${next.due} / ${fmt(eventRemaining(s, next))}`
                  : "None configured"}
              </dd>
              <dt>All upcoming projections</dt>
              <dd>{fmt(expected)}</dd>
              <dt>Receivables outstanding</dt>
              <dd>{fmt(totals.receivables)}</dd>
              <dt>Emergency reserve</dt>
              <dd>{fmt(totals.emergency)}</dd>
              <dt>Forecast runway</dt>
              <dd>
                {projection.runwayDays === null
                  ? `Beyond ${baseScenario().days} days under assumptions`
                  : `${projection.runwayDays} days`}
              </dd>
            </dl>
            <p className="notice">
              Forecasts are estimates, not money you have.
            </p>
          </Card>
        </div>
        {(totals.available < 0 ||
          allowance.safeAmount === 0 ||
          s.necessities.some((n) => n.due < today())) && (
          <div className="notice warning">
            <strong>Protect the essentials.</strong>{" "}
            {totals.available < 0
              ? "Your recorded commitments exceed available liquid cash."
              : "Review essential bills and discretionary allocations before spending."}
          </div>
        )}
        <div className="grid two">
          <BarChart
            title="Income versus expenses"
            data={report.monthly.map((m) => ({
              name: m.month,
              amount: m.income,
              secondary: m.expense,
            }))}
            format={fmt}
          />
          <BarChart
            title="Spending by category"
            data={report.spending}
            format={fmt}
          />
        </div>
        <div className="grid two">
          <LineChart
            title="Actual liquid cash over time"
            lines={[
              {
                name: "Recorded cash",
                values: report.monthly.map((m) => m.cash),
                color: "var(--chart-primary)",
              },
            ]}
          />
          <BarChart
            title="Actual versus category budget"
            data={effectiveAllocations(s, b)
              .filter((a) => a.purpose === "spending")
              .map((a) => ({
                name: a.category,
                amount: budgetActual(s, b, a.category),
                secondary: a.amount,
              }))}
            format={fmt}
          />
        </div>
        <DecisionPanel />
      </details>
    </>
  );
}
export function DecisionPanel() {
  const app = useApp();
  const s = app.state;
  const [result, setResult] = useState<{ outcome: string; reason: string }>();
  const allowance = dailyAllowance(s);
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  return (
    <Card>
      <div className="card-head">
        <div>
          <h3>Before you spend</h3>
          <p>Works offline. Nothing is sent to AI.</p>
        </div>
        <Button
          secondary
          onClick={() =>
            app.dialog({
              title: "Assess a purchase",
              fields: [
                { key: "amount", label: "Proposed purchase", type: "money" },
              ],
              values: { amount: 0 },
              submitLabel: "Assess without changing ledger",
              submit: async (v) => {
                setResult(decision(s, Number(v.amount)));
              },
            })
          }
        >
          Assess a purchase
        </Button>
      </div>
      <div className="mini-metrics">
        <div>
          <span>Safe today</span>
          <strong>{fmt(allowance.daily)}</strong>
        </div>
        <div>
          <span>Weekly allowance</span>
          <strong>{fmt(allowance.weekly)}</strong>
        </div>
        <div>
          <span>Remaining discretionary pool</span>
          <strong>{fmt(allowance.safeAmount)}</strong>
        </div>
      </div>
      <small>
        Spare cash after essentials, spread over {allowance.days} days.
      </small>
      {result && (
        <div className="notice">
          <strong>{result.outcome}</strong>
          <p>{result.reason}</p>
        </div>
      )}
    </Card>
  );
}
export function ForecastPage() {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const [assumptions, setAssumptions] = useState<Scenario>(baseScenario());
  const result = forecast(s, assumptions);
  function configure() {
    app.dialog({
      title: "Forecast assumptions",
      description:
        "These are local hypothetical inputs. No account balance or transaction is changed.",
      fields: [
        { key: "days", label: "Days (1-730)", type: "number" },
        { key: "income", label: "Scenario-only one-off income", type: "money" },
        { key: "expense", label: "Scenario-only expense", type: "money" },
        {
          key: "monthlyIncome",
          label: "Scenario-only monthly net income",
          type: "money",
        },
        {
          key: "spendingBps",
          label: "Budget spending multiplier (%)",
          type: "rate",
        },
        {
          key: "delayDays",
          label: "Delay expected payments (days)",
          type: "number",
        },
        {
          key: "includeExpected",
          label: "Show expected / optimistic receipts",
          type: "checkbox",
        },
      ],
      values: { ...assumptions },
      submit: async (v) => {
        setAssumptions(scenarioSchema.parse(v));
      },
    });
  }
  return (
    <>
      <PageHead
        title="Plan beyond this month"
        subtitle="See what's coming up."
        action={<Button onClick={configure}>Adjust assumptions</Button>}
      />
      <AllowanceWorkspace />
      <div className="toolbar">
        <label>
          Forecast horizon
          <select
            aria-label="Forecast horizon"
            value={assumptions.days}
            onChange={(e) =>
              setAssumptions({ ...assumptions, days: Number(e.target.value) })
            }
          >
            {[30, 60, 90, 180, 365, 730].map((d) => (
              <option key={d} value={d}>
                {d} days
              </option>
            ))}
            {![30, 60, 90, 180, 365, 730].includes(assumptions.days) && (
              <option value={assumptions.days}>
                {assumptions.days} days (custom)
              </option>
            )}
          </select>
        </label>
        <Button secondary onClick={() => setAssumptions(baseScenario())}>
          Reset assumptions
        </Button>
        <AddButton onClick={() => editRecord(app, "scenarios")}>
          Save custom scenario
        </AddButton>
      </div>
      <div className="metrics">
        <Metric
          label="Minimum survival / planning month"
          value={fmt(result.monthlySurvival)}
          hint="Active budget essential spending"
        />
        <Metric
          label="Monthly deficit / (surplus)"
          value={fmt(result.monthlyDeficit)}
        />
        <Metric label="Lowest conservative balance" value={fmt(result.low)} />
        <Metric
          label="Funds become insufficient"
          value={result.insufficient || `Beyond ${assumptions.days} days`}
          hint="Under displayed assumptions only"
        />
      </div>
      <LineChart
        title="Projected cash flow (not a guarantee)"
        lines={[
          {
            name: "Conservative / confirmed receipts",
            values: result.lines.map((l) => l.confirmed),
            color: "var(--chart-primary)",
          },
          {
            name: "Expected / reliable receipts",
            values: result.lines.map((l) => l.expected),
            color: "var(--chart-secondary)",
          },
          {
            name: "Optimistic / all scheduled receipts",
            values: result.lines.map((l) => l.optimistic),
            color: "var(--chart-tertiary)",
          },
        ]}
      />
      <p className="notice">Forecasts don't change your real balances.</p>
      <Card>
        <h3>Exact projected balances</h3>
        <Table headers={["Date", "Conservative", "Expected", "Optimistic"]}>
          {result.lines
            .filter((_, i) => i % 7 === 0 || i === result.lines.length - 1)
            .map((l) => (
              <tr key={l.date}>
                <td>{l.date}</td>
                <td>{fmt(l.confirmed)}</td>
                <td>{fmt(l.expected)}</td>
                <td>{fmt(l.optimistic)}</td>
              </tr>
            ))}
        </Table>
      </Card>
      <Card>
        <div className="card-head">
          <h3>What-if scenario comparison</h3>
          <AddButton onClick={() => editRecord(app, "scenarios")}>
            New scenario
          </AddButton>
        </div>
        {!s.scenarios.length ? (
          <p>Try “what if” changes. Your real balances don't change.</p>
        ) : (
          <Table
            headers={[
              "Scenario",
              "Days",
              "Conservative final",
              "Lowest cash",
              "Insufficient date",
              "Actions",
            ]}
          >
            {s.scenarios.map((scenario) => {
              const projection = forecast(s, scenario);
              return (
                <tr key={scenario.id}>
                  <td>{scenario.name}</td>
                  <td>{scenario.days}</td>
                  <td>{fmt(projection.lines.at(-1)!.confirmed)}</td>
                  <td>{fmt(projection.low)}</td>
                  <td>{projection.insufficient || "Beyond horizon"}</td>
                  <td>
                    <Actions
                      label={scenario.name}
                      edit={() => editRecord(app, "scenarios", scenario)}
                      remove={() => deleteRecord(app, "scenarios", scenario)}
                    />
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
      <DecisionPanel />
    </>
  );
}
export function WindfallsPage() {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const receipts = s.transactions.filter(
    (t) =>
      ["income", "loan_recovery", "bond_maturity"].includes(t.type) &&
      !t.windfallId &&
      !s.transactions.some((a) => a.windfallId === t.id),
  );
  const [receiptId, setReceiptId] = useState("");
  let preview: ReturnType<typeof allocateWindfall> | undefined;
  let error = "";
  if (receiptId && receipts.some((t) => t.id === receiptId)) {
    try {
      preview = allocateWindfall(s, receiptId);
    } catch (e) {
      error = errorMessage(e);
    }
  }
  async function reorder(index: number, direction: number) {
    await app.mutate("Reorder allocation priorities", (s) => {
      const swap = index + direction;
      if (swap < 0 || swap >= s.rules.length) return;
      [s.rules[index], s.rules[swap]] = [s.rules[swap], s.rules[index]];
    });
  }
  return (
    <>
      <PageHead
        title="Make a windfall work harder"
        subtitle="Split money you received."
        action={
          <AddButton onClick={() => editRecord(app, "rules")}>
            Add allocation rule
          </AddButton>
        }
      />
      <Card>
        <h3>Your allocation waterfall</h3>
        <p>Rules run from top to bottom.</p>
        {!s.rules.length ? (
          <Empty title="Set your priorities">
            Start with debts, essentials and emergency savings.
          </Empty>
        ) : (
          <Table headers={["Priority", "Rule", "Target", "Value", "Actions"]}>
            {s.rules.map((r, i) => (
              <tr key={r.id}>
                <td>
                  <div className="actions">
                    <span>{i + 1}</span>
                    <button
                      aria-label={`Move ${r.name} up`}
                      className="icon-button"
                      onClick={() => void reorder(i, -1)}
                    >
                      <ArrowUp size={15} />
                    </button>
                    <button
                      aria-label={`Move ${r.name} down`}
                      className="icon-button"
                      onClick={() => void reorder(i, 1)}
                    >
                      <ArrowDown size={15} />
                    </button>
                  </div>
                </td>
                <td>
                  {r.name}
                  <small>Apply above {fmt(r.minimumCash)} remaining</small>
                </td>
                <td>{r.target}</td>
                <td>
                  {r.mode === "percent" ? `${r.value / 100}%` : fmt(r.value)}
                  <small>
                    {r.mode} / cap {r.cap ? fmt(r.cap) : "none"}
                  </small>
                </td>
                <td>
                  <Actions
                    label={r.name}
                    edit={() => editRecord(app, "rules", r)}
                    remove={() => deleteRecord(app, "rules", r)}
                  />
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
      <Card>
        <h3>Preview an actual windfall</h3>
        <label>
          Select received transaction
          <select
            aria-label="Windfall receipt"
            value={receiptId}
            onChange={(e) => setReceiptId(e.target.value)}
          >
            <option value="">Choose a receipt</option>
            {receipts.map((t) => (
              <option key={t.id} value={t.id}>
                {t.description} / {fmt(t.amount)}
              </option>
            ))}
          </select>
        </label>
        {!receipts.length && (
          <p>Record the money you received first, then split it here.</p>
        )}
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        {preview && (
          <>
            <div className="mini-metrics">
              <div>
                <span>Recorded receipt</span>
                <strong>{fmt(preview.receipt.amount)}</strong>
              </div>
              <div>
                <span>Cash available to allocate</span>
                <strong>{fmt(preview.initial)}</strong>
              </div>
              <div>
                <span>Unallocated balance</span>
                <strong>{fmt(preview.remaining)}</strong>
              </div>
            </div>
            <Table headers={["Priority allocation", "Target", "Amount"]}>
              {preview.allocations.map((a) => (
                <tr key={a.ruleId}>
                  <td>{a.name}</td>
                  <td>{a.target}</td>
                  <td>{fmt(a.amount)}</td>
                </tr>
              ))}
            </Table>
            <Button
              disabled={!preview.allocations.length}
              onClick={() => confirmWindfall(app, receiptId)}
            >
              Confirm allocations
            </Button>
            <p className="notice">
              This only records your plan. Move the money yourself, then
              confirm.
            </p>
          </>
        )}
      </Card>
      <Card>
        <h3>Allocated windfall history</h3>
        {s.transactions
          .filter(
            (t) =>
              !t.windfallId &&
              s.transactions.some((r) => r.windfallId === t.id),
          )
          .map((t) => (
            <p key={t.id}>
              {t.date} / {t.description} /{" "}
              <Badge>
                {fmt(
                  sum(
                    s.transactions
                      .filter((r) => r.windfallId === t.id)
                      .map((r) => r.amount),
                  ),
                )}
              </Badge>
            </p>
          ))}
      </Card>
    </>
  );
}
