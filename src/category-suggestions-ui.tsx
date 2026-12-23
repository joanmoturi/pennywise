import { useEffect, useRef } from "react";
import { useApp } from "./context";
import { today } from "./domain";
import { formatMoney } from "./money";
import {
  addSuggestedCategories,
  ignoreCategorySuggestions,
  previousMonth,
  repeatedUnbudgetedCategories,
  suggestionBudget,
} from "./category-suggestions";

/** Per device: the month-end review already offered, as "YYYY-MM". */
export const ASKED_MONTH_KEY = "pennywise:budget-suggestions-asked";

function askedMonth() {
  try {
    return localStorage.getItem(ASKED_MONTH_KEY);
  } catch {
    return null;
  }
}
function rememberAsked(month: string) {
  try {
    localStorage.setItem(ASKED_MONTH_KEY, month);
  } catch {
    // Private mode or storage blocked: the prompt may simply show again.
  }
}

/**
 * Once a month, on the first visit after the month ends, offers to add expense
 * categories that keep coming up but are not in the budget.
 */
export function BudgetSuggestionPrompt() {
  const app = useApp();
  const shown = useRef(false);
  const s = app.state;
  const dialogOpen = app.hasOpenSyncForm;
  useEffect(() => {
    if (shown.current || dialogOpen || !s.settings.setup || s.settings.demo)
      return;
    const asOf = today();
    const month = previousMonth(asOf.slice(0, 7));
    if (askedMonth() === month) return;
    const budget = suggestionBudget(s);
    const repeated = repeatedUnbudgetedCategories(s, asOf);
    if (!budget || !repeated.length) return;
    shown.current = true;
    rememberAsked(month);
    const fmt = (n: number) => formatMoney(n, s.settings.currency);
    app.dialog({
      title: "Add to your budget?",
      description: `These keep coming up but aren't in your ${budget.name} budget.`,
      fields: [
        ...repeated.map((r, i) => ({
          key: `add${i}`,
          label: `${r.category}: ${r.lastMonthCount}× last month, ${fmt(r.lastMonthTotal)}`,
          type: "checkbox" as const,
        })),
        {
          key: "stop",
          label: "Don't ask again about the ones I leave unticked",
          type: "checkbox" as const,
        },
      ],
      values: Object.fromEntries(repeated.map((_, i) => [`add${i}`, true])),
      submitLabel: "Add to budget",
      submit: async (v) => {
        const picks = repeated.filter((_, i) => v[`add${i}`]);
        const skipped = repeated.filter((_, i) => !v[`add${i}`]);
        if (!picks.length && !(v.stop && skipped.length)) return;
        await app.mutate("Add repeated categories to budget", (draft) => {
          addSuggestedCategories(
            draft,
            budget.id,
            picks.map((p) => ({
              category: p.category,
              amount: p.lastMonthTotal,
            })),
          );
          if (v.stop)
            ignoreCategorySuggestions(
              draft,
              skipped.map((r) => r.category),
            );
        });
        if (picks.length)
          app.notify(
            `Added ${picks.map((p) => p.category).join(", ")} using last month's spending. Change amounts in Budget.`,
          );
      },
    });
  }, [app, s, dialogOpen]);
  return null;
}
