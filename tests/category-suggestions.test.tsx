import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Context, type AppContext, type DialogSpec } from "../src/context";
import type { State } from "../src/domain";
import {
  ASKED_MONTH_KEY,
  BudgetSuggestionPrompt,
} from "../src/category-suggestions-ui";
import {
  addSuggestedCategories,
  categorySuggestions,
  ignoreCategorySuggestions,
  previousMonth,
  repeatedUnbudgetedCategories,
} from "../src/category-suggestions";
import { validateState } from "../src/engine";
import { FormDialog } from "../src/ui";
import { budget, cash, fixture, tx } from "./fixtures";

beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
  };
});

function withRides() {
  const s = fixture();
  const b = budget(s, "10000", "Food");
  b.start = "2026-12-01";
  b.end = "2026-12-31";
  s.transactions.push(
    tx("expense", "500", { category: "Uber ride", date: "2026-10-04" }),
    tx("expense", "700", { category: "uber ride", date: "2026-11-02" }),
    tx("expense", "800", { category: "Uber ride", date: "2026-11-20" }),
    tx("expense", "300", { category: "Food", date: "2026-11-21" }),
  );
  return s;
}

describe("category suggestions while typing", () => {
  it("puts the user's most-used categories first and merges spellings", () => {
    const s = withRides();
    const list = categorySuggestions(s);
    expect(list[0]).toBe("Uber ride");
    expect(list.filter((c) => c.toLowerCase() === "uber ride")).toHaveLength(1);
    expect(list).toContain("Electricity");
    expect(list).toContain("Bills");
  });

  it("renders a dropdown list on the Category field", () => {
    render(
      <FormDialog
        spec={{
          title: "TEST category",
          fields: [
            {
              key: "category",
              label: "Category",
              suggestions: ["Uber ride", "Electricity"],
            },
          ],
          values: { category: "" },
          submit: async () => {},
        }}
        close={() => {}}
      />,
    );
    const input = screen.getByLabelText("Category");
    const list = document.getElementById(input.getAttribute("list")!);
    expect(list?.tagName).toBe("DATALIST");
    expect([...list!.querySelectorAll("option")].map((o) => o.value)).toEqual([
      "Uber ride",
      "Electricity",
    ]);
  });
});

describe("repeated categories outside the budget", () => {
  it("finds a category used 3+ times in the last three months", () => {
    const [ride] = repeatedUnbudgetedCategories(withRides(), "2026-12-01");
    expect(ride).toEqual({
      category: "Uber ride",
      lastMonthCount: 2,
      lastMonthTotal: cash("1500"),
    });
  });

  it("ignores budgeted, too-rare, stale and dismissed categories", () => {
    const s = withRides();
    expect(repeatedUnbudgetedCategories(s, "2026-12-01")).toHaveLength(1);
    // Nothing in the month just ended (December) means no prompt in January.
    expect(repeatedUnbudgetedCategories(s, "2027-01-03")).toEqual([]);
    s.transactions.pop();
    s.transactions.pop();
    expect(repeatedUnbudgetedCategories(s, "2026-12-01")).toEqual([]);
    const t = withRides();
    ignoreCategorySuggestions(t, ["UBER RIDE"]);
    expect(repeatedUnbudgetedCategories(t, "2026-12-01")).toEqual([]);
  });

  it("adds picked categories once and the state stays valid", () => {
    const s = withRides();
    const b = s.budgets[0];
    addSuggestedCategories(s, b.id, [
      { category: "Uber ride", amount: cash("1500") },
      { category: "food", amount: cash("1") },
    ]);
    ignoreCategorySuggestions(s, ["Gifts", "gifts"]);
    expect(b.allocations.map((a) => a.category)).toEqual(["Food", "Uber ride"]);
    expect(b.allocations[1]).toMatchObject({
      amount: cash("1500"),
      essential: false,
      purpose: "spending",
    });
    expect(s.settings.ignoredCategorySuggestions).toEqual(["Gifts"]);
    expect(repeatedUnbudgetedCategories(s, "2026-12-01")).toEqual([]);
    expect(() => validateState(structuredClone(s))).not.toThrow();
  });

  it("steps back across a year", () => {
    expect(previousMonth("2027-01")).toBe("2026-12");
    expect(previousMonth("2026-12")).toBe("2026-11");
  });
});

describe("month-end prompt", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-01T09:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  function show(state: State) {
    let current = state;
    const dialog = vi.fn<(spec: DialogSpec) => void>();
    const app = {
      state,
      dialog,
      notify: vi.fn(),
      mutate: async (_: string, change: (s: State) => void) => {
        current = structuredClone(current);
        change(current);
      },
      hasOpenSyncForm: false,
    } as unknown as AppContext;
    const view = render(
      <Context.Provider value={app}>
        <BudgetSuggestionPrompt />
      </Context.Provider>,
    );
    return { dialog, view, result: () => current, app };
  }

  it("asks once a month and adds the ticked category", async () => {
    const { dialog, result } = show(withRides());
    expect(dialog).toHaveBeenCalledTimes(1);
    const spec = dialog.mock.calls[0][0];
    expect(spec.fields[0].label).toContain("Uber ride");
    await spec.submit({ ...spec.values, stop: false });
    expect(result().budgets[0].allocations.map((a) => a.category)).toContain(
      "Uber ride",
    );
    expect(localStorage.getItem(ASKED_MONTH_KEY)).toBe("2026-11");
    expect(show(withRides()).dialog).not.toHaveBeenCalled();
  });

  it("can stop asking about unticked categories", async () => {
    const { dialog, result } = show(withRides());
    const spec = dialog.mock.calls[0][0];
    await spec.submit({ add0: false, stop: true });
    expect(result().budgets[0].allocations).toHaveLength(1);
    expect(result().settings.ignoredCategorySuggestions).toEqual(["Uber ride"]);
  });
});
