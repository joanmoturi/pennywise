import { describe, expect, it } from "vitest";
import {
  checkKeywordsUnique,
  parseKeywords,
  rememberKeyword,
} from "../src/account-keywords";
import { parseMpesaText } from "../src/mpesa";
import {
  guessAccount,
  ingestNotifications,
  suggestPosting,
} from "../src/notifications";
import { stateSchema, type State } from "../src/domain";
import { fixture } from "./fixtures";

function banks(): State {
  const s = fixture();
  for (const [id, keywords] of [
    ["TEST-main", ["3352", "4701"]],
    ["TEST-other", ["8890", "gold visa"]],
  ] as const)
    s.accounts.push({
      id,
      name: id,
      kind: "bank",
      opening: 0,
      restricted: 0,
      notes: "",
      keywords: [...keywords],
    });
  return s;
}
async function accountFor(s: State, message: string) {
  const { batch } = await parseMpesaText(message);
  ingestNotifications(s, batch);
  const record = s.notifications.inbox.at(-1)!;
  expect(record.candidate.raw).toBeUndefined();
  return guessAccount(s, record.candidate);
}
// Synthetic card wording; the shop, numbers and references are made up.
const card = (number: string) =>
  `Dear Customer, KES 1,200.00 was paid to TEST SHOP using your ${number} on 05/12/2026.`;

describe("account keywords", () => {
  it.each([
    "card ending 3352",
    "card ending with 3352",
    "Card No. 4123****3352",
    "card XXXX3352",
    "card 3352",
  ])("matches %s to its account", async (number) => {
    const s = banks();
    expect(await accountFor(s, card(number))).toBe("TEST-main");
  });
  it("matches the account number and card to the same account", async () => {
    expect(
      await accountFor(
        banks(),
        "Dear Client, KES 6,000.00 received in account ending 4701 from JANE TEST on 05/12/2026.",
      ),
    ).toBe("TEST-main");
  });
  it("matches words from the message even though its text isn't kept", async () => {
    const s = banks();
    expect(await accountFor(s, card("Gold Visa"))).toBe("TEST-other");
  });
  it("does not mistake an amount or part of a longer number for a card", async () => {
    for (const text of [
      "Dear Customer, KES 3352.00 was paid to TEST SHOP on 05/12/2026.",
      "Dear Customer, KES 3352 was paid to TEST SHOP on 05/12/2026.",
      "Dear Customer, KES 50.00 was paid to TEST SHOP 0733520001 on 05/12/2026.",
      "Dear Customer, KES 50.00 was paid by card 3352.00 on 05/12/2026.",
    ])
      expect(await accountFor(banks(), text)).toBeUndefined();
  });
  it("does not choose when a message names two accounts", async () => {
    expect(
      await accountFor(
        banks(),
        "Dear Customer, KES 50.00 was transferred from 3352 to 8890 on 05/12/2026.",
      ),
    ).toBeUndefined();
  });
  it("leaves M-Pesa messages on the M-Pesa account", async () => {
    const s = banks();
    s.accounts.push({ ...s.accounts[0], id: "TEST-mpesa", name: "M-Pesa" });
    expect(
      await accountFor(
        s,
        "TKA1B2C3D6 Confirmed. Ksh1,000.00 sent to TEST BANK for account 4701 on 4/12/26 at 5:00 PM New M-PESA balance is Ksh845.50. Transaction cost, Ksh0.00.",
      ),
    ).toBe("TEST-mpesa");
  });
  it("applies a number remembered later to messages already waiting", async () => {
    const s = banks();
    expect(await accountFor(s, card("card ending 5566"))).toBeUndefined();
    rememberKeyword(s, "TEST-other", "5566");
    expect(suggestPosting(s, s.notifications.inbox[0]).posting.accountId).toBe(
      "TEST-other",
    );
    expect(stateSchema.safeParse(s).success).toBe(true);
  });
  it("cleans the list and refuses a number used by another account", () => {
    expect(parseKeywords(" 3352, 4701 ,3352, Gold  Visa ")).toEqual([
      "3352",
      "4701",
      "gold visa",
    ]);
    expect(() => parseKeywords("12")).toThrow("3 to 40");
    expect(() => parseKeywords("M-Pesa")).toThrow("automatically");
    expect(() => checkKeywordsUnique(banks(), "TEST-other", ["3352"])).toThrow(
      "already used by TEST-main",
    );
  });
});
