import { type Budget, type State } from "./domain";
import { sum } from "./money";
import { personalExpense } from "./connected-finance";
import { effectiveAllocations } from "./expense-engine";

/** Shown before the user has their own history, so the first entries are easy. */
export const commonCategories = [
  "Food",
  "Groceries",
  "Eating out",
  "Transport",
  "Uber ride",
  "Fuel",
  "Rent",
  "Bills",
  "Electricity",
  "Water",
  "Internet",
  "Airtime",
  "Health",
  "School fees",
  "Clothing",
  "Personal care",
  "Entertainment",
  "Gifts",
  "Church / giving",
  "Savings",
];

const key = (category: string) => category.trim().toLowerCase();

/**
 * Categories to offer while typing: the user's own most-used first, then their
 * budget and recurring categories, then common ones. Case-insensitive duplicates
 * collapse to the spelling the user has used most.
 */
export function categorySuggestions(s: State, limit = 200): string[] {
  const counts = new Map<string, Map<string, number>>();
  const add = (category: string, weight: number) => {
    const k = key(category);
    if (!k) return;
    const spellings = counts.get(k) ?? new Map<string, number>();
    spellings.set(
      category.trim(),
      (spellings.get(category.trim()) ?? 0) + weight,
    );
    counts.set(k, spellings);
  };
  for (const t of s.transactions) if (t.type === "expense") add(t.category, 2);
  for (const b of s.budgets)
    if (!b.archived) for (const a of b.allocations) add(a.category, 1);
  for (const r of s.recurring) add(r.category, 1);
  for (const c of commonCategories) add(c, 0);
  return [...counts.values()]
    .map((spellings) => {
      const ranked = [...spellings].sort((a, b) => b[1] - a[1]);
      return {
        label: ranked[0][0],
        weight: ranked.reduce((total, [, n]) => total + n, 0),
      };
    })
    .sort((a, b) => b.weight - a.weight)
    .slice(0, limit)
    .map((c) => c.label);
}

/** "2026-12" -> "2026-11". */
export function previousMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** The budget new categories should go into: the active one, if still usable. */
export function suggestionBudget(s: State): Budget | undefined {
  return s.budgets.find(
    (b) => b.id === s.settings.activeBudgetId && !b.archived,
  );
}

export interface RepeatedCategory {
  category: string;
  /** Expenses in the month just ended. */
  lastMonthCount: number;
  /** Spending in the month just ended; used as the starting budget amount. */
  lastMonthTotal: number;
}

/** Repeated means this many expenses over the last three finished months. */
export const repeatThreshold = 3;

/**
 * Personal expense categories outside the budget that keep coming up: at least
 * `repeatThreshold` expenses in the three months before `asOf`'s month, one of
 * them in the month just ended. Categories the user said to stop asking about
 * are left out.
 */
export function repeatedUnbudgetedCategories(
  s: State,
  asOf: string,
): RepeatedCategory[] {
  const b = suggestionBudget(s);
  if (!b) return [];
  const budgeted = new Set(
    effectiveAllocations(s, b).map((a) => key(a.category)),
  );
  const ignored = new Set(
    (s.settings.ignoredCategorySuggestions ?? []).map(key),
  );
  const last = previousMonth(asOf.slice(0, 7));
  const window = new Set([
    last,
    previousMonth(last),
    previousMonth(previousMonth(last)),
  ]);
  const found = new Map<
    string,
    {
      spellings: Map<string, number>;
      count: number;
      lastCount: number;
      lastTotal: number;
    }
  >();
  for (const t of s.transactions) {
    const month = t.date.slice(0, 7);
    const k = key(t.category);
    if (
      !window.has(month) ||
      t.amount <= 0 ||
      t.reversalOf ||
      !personalExpense(s, t) ||
      budgeted.has(k) ||
      ignored.has(k)
    )
      continue;
    const row = found.get(k) ?? {
      spellings: new Map<string, number>(),
      count: 0,
      lastCount: 0,
      lastTotal: 0,
    };
    row.spellings.set(
      t.category.trim(),
      (row.spellings.get(t.category.trim()) ?? 0) + 1,
    );
    row.count++;
    if (month === last) {
      row.lastCount++;
      row.lastTotal = sum([row.lastTotal, t.amount]);
    }
    found.set(k, row);
  }
  return [...found.values()]
    .filter((r) => r.count >= repeatThreshold && r.lastCount > 0)
    .map((r) => ({
      category: [...r.spellings].sort((a, b) => b[1] - a[1])[0][0],
      lastMonthCount: r.lastCount,
      lastMonthTotal: r.lastTotal,
    }))
    .sort((a, b) => b.lastMonthTotal - a.lastMonthTotal);
}

/** Adds categories to a budget as discretionary spending; existing ones are kept. */
export function addSuggestedCategories(
  s: State,
  budgetId: string,
  picks: { category: string; amount: number }[],
) {
  const b = s.budgets.find((b) => b.id === budgetId && !b.archived);
  if (!b) throw new Error("That budget is no longer available.");
  const existing = new Set(b.allocations.map((a) => key(a.category)));
  for (const p of picks) {
    if (existing.has(key(p.category))) continue;
    existing.add(key(p.category));
    b.allocations.push({
      category: p.category,
      amount: Math.max(0, p.amount),
      essential: false,
      priority: 5,
      purpose: "spending",
      rolloverRule: "none",
      rolloverAmount: 0,
    });
  }
}

/** Remembers categories the user does not want suggested again. */
export function ignoreCategorySuggestions(s: State, categories: string[]) {
  const current = s.settings.ignoredCategorySuggestions ?? [];
  const seen = new Set(current.map(key));
  const next = [...current];
  for (const c of categories)
    if (!seen.has(key(c))) {
      seen.add(key(c));
      next.push(c.trim());
    }
  if (next.length) s.settings.ignoredCategorySuggestions = next.slice(-500);
}
