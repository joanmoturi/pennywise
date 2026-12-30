import { useMemo } from "react";
import { useApp, type AppContext, type Field } from "./context";
import { today, uid, type Budget, type State } from "./domain";
import { categorySuggestions } from "./category-suggestions";
import { formatMoney, sum } from "./money";
import { budgetActual, budgetFunding, rolloverAmount } from "./engine";
import { effectiveAllocations, captured } from "./expense-engine";
import {
  personalExpense,
  reallocateBudget,
  renamePaidCategory,
  setCategoryPaid,
} from "./connected-finance";
import { editTransaction } from "./forms";
import { Table, Button, Badge, Progress, Actions } from "./ui";

/** Budget category fields: only Category and Amount show until "More options". */
export const allocationFields: Field[] = [
  { key: "category", label: "Category" },
  { key: "amount", label: "Amount", type: "money" },
  {
    key: "purpose",
    label: "What it's for",
    type: "select",
    advanced: true,
    options: [
      { value: "spending", label: "Spending" },
      { value: "savings", label: "Savings" },
      { value: "reserve", label: "Emergency or set-aside fund" },
      { value: "debt", label: "Paying off debt" },
    ],
  },
  { key: "essential", label: "Essential", type: "checkbox", advanced: true },
  {
    key: "priority",
    label: "Priority (1 = first)",
    type: "number",
    advanced: true,
  },
  {
    key: "rolloverRule",
    label: "Money left at the end",
    type: "select",
    advanced: true,
    options: [
      { value: "none", label: "Don't carry over" },
      { value: "full", label: "Carry all of it over" },
      { value: "partial", label: "Carry over up to a limit" },
      { value: "savings", label: "Move it to savings" },
      { value: "manual", label: "Decide each time" },
    ],
  },
  {
    key: "rolloverAmount",
    label: "Carry-over limit",
    type: "money",
    advanced: true,
  },
];
/** Adds typing suggestions to a form's Category field. */
export function withCategorySuggestions(fields: Field[], s: State): Field[] {
  const suggestions = categorySuggestions(s);
  return fields.map((f) => (f.key === "category" ? { ...f, suggestions } : f));
}
export function allocationDialog(
  app: AppContext,
  budget: Budget,
  category?: string,
) {
  const before = budget.allocations.find((a) => a.category === category);
  app.dialog({
    title: before ? "Edit category" : "Add category",
    fields: withCategorySuggestions(allocationFields, app.state),
    values: before
      ? { ...before }
      : {
          category: category ?? "",
          amount: 0,
          purpose: "spending",
          essential: false,
          priority: 5,
          rolloverRule: "none",
          rolloverAmount: 0,
        },
    submit: async (v) =>
      app.mutate("Save linked budget category", (s) => {
        const current = s.budgets.find(
          (b) => b.id === budget.id && !b.archived,
        );
        if (!current || JSON.stringify(current) !== JSON.stringify(budget))
          throw new Error(
            "Budget changed. Reopen this category before saving.",
          );
        const index = current.allocations.findIndex(
          (a) => a.category === category,
        );
        if (before && index >= 0) {
          const item = v as Budget["allocations"][number];
          renamePaidCategory(current, before.category, item.category);
          current.allocations[index] = item;
        } else current.allocations.push(v as Budget["allocations"][number]);
      }),
  });
}
export function fundingDialog(app: AppContext, b: Budget, category = "") {
  const categories = effectiveAllocations(app.state, b).filter(
    (a) => a.purpose === "spending",
  );
  const options = categories.map((a) => ({
    value: a.category,
    label: a.category,
  }));
  const fields: Field[] = [
    { key: "to", label: "Fund this category" },
    { key: "from0", label: "Funding category 1", type: "select", options },
    { key: "amount0", label: "Funding amount 1", type: "money" },
    {
      key: "from1",
      label: "Funding category 2 (optional)",
      type: "select",
      options,
      required: false,
    },
    {
      key: "amount1",
      label: "Funding amount 2 (optional)",
      type: "money",
      required: false,
    },
    { key: "reason", label: "Reason for reallocation" },
  ];
  app.dialog({
    title: "Reallocate budget funding",
    description: "Moves planned amounts only, not cash.",
    fields,
    values: {
      id: uid(),
      to: category,
      from0:
        categories.find((a) => /misc/i.test(a.category))?.category ??
        options[0]?.value ??
        "",
      from1: "",
      amount0: 0,
      amount1: 0,
      reason: "",
    },
    submit: async (v) =>
      app.mutate("Confirm cash-neutral budget reallocation", (s) => {
        const moves = [0, 1]
          .filter((i) => Number(v[`amount${i}`]) !== 0)
          .map((i) => ({
            from: String(v[`from${i}`]),
            to: String(v.to).trim(),
            amount: Number(v[`amount${i}`]),
          }));
        reallocateBudget(s, {
          id: String(v.id),
          budgetId: b.id,
          date: today(),
          reason: String(v.reason).trim(),
          moves,
        });
      }),
  });
}
export function BudgetActivity({
  budget: b,
  edit,
}: {
  budget: Budget;
  edit?: (category: string) => void;
}) {
  const app = useApp();
  const s = app.state;
  const fmt = (n: number) => formatMoney(n, s.settings.currency);
  const allowance = s.allowances.find((p) => p.budgetId === b.id);
  const model = useMemo(() => {
    const plan = s.allowances.find((p) => p.budgetId === b.id);
    const allocations = effectiveAllocations(s, b);
    const transactions = s.transactions.filter(
      (t) =>
        personalExpense(s, t) &&
        (!plan || t.accountId === plan.accountId) &&
        t.date >= b.start &&
        t.date <= b.end,
    );
    const byCategory = new Map<string, typeof transactions>();
    for (const t of transactions)
      byCategory.set(t.category, [...(byCategory.get(t.category) ?? []), t]);
    const categories = [
      ...new Set([...allocations.map((a) => a.category), ...byCategory.keys()]),
    ];
    const original = effectiveAllocations(
      { ...s, budgetChanges: [], captures: [] },
      b,
    );
    return {
      byCategory,
      rows: categories.map((category) => {
        const a = allocations.find((a) => a.category === category);
        const planned = sum([a?.amount ?? 0, rolloverAmount(s, b, category)]);
        const funding = budgetFunding(s, b, category);
        const actual = sum([budgetActual(s, b, category), funding]);
        const decided = captured(s, b.id, category);
        const originallyPlanned = original.some((a) => a.category === category);
        const paid = !!a && !!b.paidCategories?.includes(category);
        const status = !a
          ? "Unbudgeted"
          : paid
            ? actual > planned
              ? "Paid, over budget"
              : "Paid"
            : !originallyPlanned
              ? actual > planned
                ? "Unexpected / partly funded"
                : "Unexpected / funded"
              : actual > planned
                ? "Over budget"
                : planned > 0 && actual >= planned * 0.8
                  ? "Nearing limit"
                  : "On track";
        return {
          category,
          a,
          planned,
          actual,
          remaining: sum([planned, -actual, -decided]),
          status,
          paid,
          original: sum([
            original.find((a) => a.category === category)?.amount ?? 0,
            rolloverAmount(s, b, category),
          ]),
        };
      }),
    };
  }, [s, b]);
  const budgeted = model.rows.filter((row) => row.a);
  return (
    <>
      {budgeted.length > 0 && (
        <p className="muted">
          Paid {budgeted.filter((row) => row.paid).length} of {budgeted.length}
        </p>
      )}
      <div className="actions">
        <Button
          secondary
          disabled={b.archived || b.start > today() || b.end < today()}
          onClick={() => fundingDialog(app, b)}
        >
          Move money between categories
        </Button>
      </div>
      {!model.rows.length ? (
        <p className="muted">No categories yet. Add one to start.</p>
      ) : (
        <Table
          className="compact budget-table"
          headers={["Category", "Budget", "Spent", "Left", "Status", "Actions"]}
        >
          {model.rows.map((row) => (
            <tr key={row.category}>
              <td>
                <strong>{row.category}</strong>
                <details>
                  <summary>View transactions</summary>
                  {(model.byCategory.get(row.category) ?? [])
                    .slice(-10)
                    .map((t) => (
                      <p key={t.id}>
                        {t.date} / {t.description} / {fmt(t.amount)}
                      </p>
                    ))}
                </details>
              </td>
              <td>
                {fmt(row.planned)}
                {row.original !== row.planned && (
                  <small className="muted"> (was {fmt(row.original)})</small>
                )}
              </td>
              <td>{fmt(row.actual)}</td>
              <td>
                <Badge warning={row.remaining < 0}>{fmt(row.remaining)}</Badge>
              </td>
              <td>
                <span
                  className={row.status === "On track" ? "on-track" : undefined}
                >
                  <Badge
                    warning={[
                      "Over budget",
                      "Paid, over budget",
                      "Unbudgeted",
                    ].includes(row.status)}
                  >
                    {row.status}
                  </Badge>
                </span>
                <Progress value={row.actual} total={row.planned} />
              </td>
              <td>
                <div className="actions">
                  {row.a && (
                    <button
                      className="text-button"
                      aria-label={`${row.paid ? "Undo paid" : "Mark paid"}: ${row.category}`}
                      onClick={() =>
                        void app.mutate("Mark budget category paid", (draft) =>
                          setCategoryPaid(
                            draft.budgets.find((x) => x.id === b.id)!,
                            row.category,
                            !row.paid,
                          ),
                        )
                      }
                    >
                      {row.paid ? "Undo paid" : "Mark paid"}
                    </button>
                  )}
                  <button
                    className="text-button"
                    onClick={() =>
                      row.a?.purpose === "reserve"
                        ? app.navigate("reserves")
                        : editTransaction(app, undefined, {
                            category: row.category,
                            type:
                              row.a?.purpose === "savings"
                                ? "transfer"
                                : row.a?.purpose === "debt"
                                  ? "liability_repayment"
                                  : "expense",
                            ...(allowance
                              ? {
                                  accountId: allowance.accountId,
                                  allowanceId: allowance.id,
                                }
                              : {}),
                            ...(row.a?.purpose === "savings"
                              ? {
                                  destinationId: s.accounts.find(
                                    (a) =>
                                      a.kind === "savings" && !a.businessId,
                                  )?.id,
                                }
                              : {}),
                          })
                    }
                  >
                    {row.a && row.a.purpose !== "spending"
                      ? "Fund commitment"
                      : "Add expense"}
                  </button>
                  {(!row.a || row.remaining < 0) && (
                    <button
                      className="text-button"
                      onClick={() => fundingDialog(app, b, row.category)}
                    >
                      Fund expense
                    </button>
                  )}
                  <Actions
                    label={row.category}
                    edit={() =>
                      edit
                        ? edit(row.category)
                        : allocationDialog(app, b, row.category)
                    }
                    remove={() =>
                      app.confirm(
                        "Remove category allocation?",
                        "Your expenses are kept.",
                        async () =>
                          app.mutate(
                            "Remove original budget allocation",
                            (draft) => {
                              const current = draft.budgets.find(
                                (x) => x.id === b.id,
                              )!;
                              current.allocations = current.allocations.filter(
                                (a) => a.category !== row.category,
                              );
                              setCategoryPaid(current, row.category, false);
                            },
                          ),
                      )
                    }
                  />
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}
      {s.budgetChanges.some((c) => c.budgetId === b.id) && (
        <details>
          <summary>Funding history</summary>
          {s.budgetChanges
            .filter((c) => c.budgetId === b.id)
            .map((c) => (
              <div key={c.id} className="notice">
                <strong>
                  {c.date} / {c.reason}
                </strong>
                {c.moves.map((m, i) => (
                  <p key={i}>
                    {m.from} to {m.to}: {fmt(m.amount)}
                  </p>
                ))}
                {!c.reversalOf &&
                  !s.budgetChanges.some((r) => r.reversalOf === c.id) && (
                    <Button
                      secondary
                      onClick={() =>
                        app.confirm(
                          "Undo this reallocation?",
                          "Restores the planned amounts. Spending is kept.",
                          async () =>
                            app.mutate("Reverse budget reallocation", (draft) =>
                              reallocateBudget(draft, {
                                id: uid(),
                                budgetId: b.id,
                                date: today(),
                                reason: `Undo: ${c.reason}`.slice(0, 160),
                                reversalOf: c.id,
                                moves: c.moves.map((m) => ({
                                  from: m.to,
                                  to: m.from,
                                  amount: m.amount,
                                })),
                              }),
                            ),
                        )
                      }
                    >
                      Undo reallocation
                    </Button>
                  )}
              </div>
            ))}
        </details>
      )}
    </>
  );
}
