import { describe, expect, it } from "vitest";
import { parseMpesaText } from "../src/mpesa";
import { notificationBatchSchema } from "../src/notification-schema";
import { ingestNotifications } from "../src/notifications";
import { initialState } from "../src/domain";

// Synthetic messages in Safaricom's wording; names, numbers and codes are made up.
const received =
  "TKA1B2C3D4 Confirmed.You have received Ksh1,500.00 from JANE TEST 0700000001 on 2/12/26 at 3:45 PM  New M-PESA balance is Ksh2,345.50. Separate personal and business funds through Pochi la Biashara on *334#.";
const sent =
  "TKA1B2C3D5 Confirmed. Ksh500.00 sent to JOHN SAMPLE 0700000002 on 3/12/26 at 9:05 AM. New M-PESA balance is Ksh1,845.50. Transaction cost, Ksh7.00. Amount you can transact within the day is 499,500.00.";
const paybill =
  "TKA1B2C3D6 Confirmed. Ksh1,000.00 sent to KPLC PREPAID for account 12345678 on 4/12/26 at 5:00 PM New M-PESA balance is Ksh845.50. Transaction cost, Ksh0.00.";
const tillPaid =
  "TKA1B2C3D7 Confirmed. Ksh250.00 paid to TEST SUPERMARKET. on 5/12/26 at 6:10 PM.New M-PESA balance is Ksh595.50. Transaction cost, Ksh0.00.";
const withdraw =
  "TKA1B2C3D8 Confirmed.on 6/12/26 at 7:00 PMWithdraw Ksh400.00 from 123456 - TEST AGENT SHOP New M-PESA balance is Ksh166.50. Transaction cost, Ksh29.00.";
const airtime =
  "TKA1B2C3D9 confirmed.You bought Ksh100.00 of airtime on 6/12/26 at 8:00 PM.New M-PESA balance is Ksh66.50. Transaction cost, Ksh0.00.";

describe("M-Pesa SMS reader", () => {
  it("reads each common message type", async () => {
    const { batch, found, skipped } = await parseMpesaText(
      [received, sent, paybill, tillPaid, withdraw, airtime].join("\n\n"),
    );
    expect(found).toBe(6);
    expect(skipped).toBe(0);
    notificationBatchSchema.parse(batch);
    const c = batch!.candidates;
    expect(c.map((x) => [x.kind, x.direction, x.amount])).toEqual([
      ["received", "credit", 150000],
      ["sent", "debit", 50000],
      ["paybill", "debit", 100000],
      ["buy_goods", "debit", 25000],
      ["withdrawal", "debit", 40000],
      ["merchant", "debit", 10000],
    ]);
    expect(c[0]).toMatchObject({
      reference: "TKA1B2C3D4",
      counterparty: "JANE TEST 0700000001",
      occurredAt: "2026-12-02T15:45:00+03:00",
      balance: 234550,
      validation: "valid",
    });
    expect(c[1]).toMatchObject({
      fee: 700,
      occurredAt: "2026-12-03T09:05:00+03:00",
    });
    expect(c[2].counterparty).toBe("KPLC PREPAID (account 12345678)");
    expect(c[3].counterparty).toBe("TEST SUPERMARKET");
    expect(c[4]).toMatchObject({
      counterparty: "123456 - TEST AGENT SHOP",
      fee: 2900,
    });
  });

  it("skips text that is not a recognised M-Pesa message", async () => {
    const result = await parseMpesaText(
      "hello\nXYZ1234567 Confirmed. Something new we don't know yet.",
    );
    expect(result).toMatchObject({ batch: undefined, found: 2, skipped: 2 });
    expect((await parseMpesaText("")).found).toBe(0);
  });

  it("keeps unfamiliar wording with an amount for review, and returns the rest", async () => {
    const odd =
      "Dear Client, your account ending 4701 was credited with KES 750.00 by JANE TEST. Ref QWE1234567.";
    const noAmount = "Dear Client, your statement is ready.";
    const result = await parseMpesaText([received, odd, noAmount].join("\n\n"));
    expect(result).toMatchObject({
      found: 3,
      read: 1,
      review: 1,
      skipped: 1,
      skippedMessages: [noAmount],
    });
    notificationBatchSchema.parse(result.batch);
    expect(result.batch!.candidates[1]).toMatchObject({
      source: "sms.review",
      kind: "unknown",
      direction: "credit",
      amount: 75000,
      reference: "QWE1234567",
      accountHint: "4701",
      validation: "incomplete",
    });
    const s = initialState();
    ingestNotifications(s, result.batch);
    expect(s.notifications.inbox.map((r) => r.status)).toEqual([
      "pending",
      "pending",
    ]);
  });

  it("lands in the inbox once even when shared twice", async () => {
    const s = initialState();
    const first = await parseMpesaText(received);
    const again = await parseMpesaText(received);
    ingestNotifications(s, first.batch);
    ingestNotifications(s, again.batch);
    expect(s.notifications.inbox).toHaveLength(1);
    expect(s.notifications.inbox[0]).toMatchObject({
      status: "pending",
      deliveries: 2,
    });
    expect(s.notifications.inbox[0].candidate.raw).toBeUndefined();
  });
});

// Synthetic bank alerts in the "Dear Client" style; wording is approximate.
describe("bank SMS reader", () => {
  const credit =
    "Dear Client, KES 6,000.00 received in account ending 4701 from JANE TEST 0700000001 on 05/12/2026. Call 0700000000 for queries.";
  const toMpesa =
    "Dear Client, Transaction of KES 2,500.00 to M-PESA has been successfully processed. Ref TKA9Z8Y7X6 to JOHN SAMPLE. For enquiries contact 0700000000.";
  const deposit =
    "Dear Client, KES 21,000.00 has been deposited to your account ending with 4701.";
  const transfer =
    "Good day JANE TEST has transferred KES 3,000.00 to M-PESA account 0700000001.";

  it("reads received, paid-to-M-Pesa, deposit and transfer alerts", async () => {
    const { batch, skipped } = await parseMpesaText(
      [credit, toMpesa, deposit, transfer].join("\n"),
    );
    expect(skipped).toBe(0);
    notificationBatchSchema.parse(batch);
    const c = batch!.candidates;
    expect(c.map((x) => [x.kind, x.direction, x.amount])).toEqual([
      ["received", "credit", 600000],
      ["sent", "debit", 250000],
      ["deposit", "credit", 2100000],
      ["transfer", "debit", 300000],
    ]);
    expect(c[0]).toMatchObject({
      source: "bank.sms",
      accountHint: "4701",
      counterparty: "JANE TEST 0700000001",
      occurredAt: "2026-12-05T12:00:00+03:00",
      missing: [],
    });
    expect(c[1]).toMatchObject({
      reference: "TKA9Z8Y7X6",
      counterparty: "JOHN SAMPLE",
    });
    expect(c[2]).toMatchObject({ accountHint: "4701" });
    expect(c[2].missing).toEqual(["date (used the time it was added)"]);
    expect(c[2].occurredAt).toBe(c[2].capturedAt);
  });

  it("mixes M-Pesa and bank messages in one paste", async () => {
    const { batch } = await parseMpesaText(`${received}\n\n${deposit}`);
    expect(batch!.candidates.map((x) => x.source)).toEqual([
      "mpesa.sms",
      "bank.sms",
    ]);
  });
});
