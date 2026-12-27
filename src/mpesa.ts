import { parseMoney } from "./money";
import type {
  NotificationBatch,
  NotificationCandidate,
} from "./notification-schema";

/**
 * Reads Safaricom M-Pesa confirmation SMS text (pasted or shared) into Transaction
 * Inbox candidates. Nothing is posted: every message still needs approval.
 * Wording varies between message types and over time, so anything unrecognised is
 * skipped rather than guessed.
 */
export const MPESA_SOURCE = "mpesa.sms";
const MAX_MESSAGES = 100;
const start = /\b([A-Z0-9]{10})\s+confirmed\b/gi;
const money = "Ksh\\s?([\\d,]+(?:\\.\\d{1,2})?)";
const when =
  /\bon\s+(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+at\s+(\d{1,2}):(\d{2})\s*([AP]M)/i;

type Kind = NotificationCandidate["kind"];
interface Shape {
  kind: Kind;
  direction: "credit" | "debit";
  pattern: RegExp;
  party?: (m: RegExpMatchArray) => string;
}
const party = (shape: Shape, m: RegExpMatchArray) =>
  clean(shape.party?.(m) ?? "").slice(0, 200);
const clean = (value: string) =>
  value
    .replace(/\s+/g, " ")
    .replace(/[.\s]+$/, "")
    .trim();
// Order matters: "sent to X for account Y" is a paybill, plain "sent to X" a person.
const shapes: Shape[] = [
  {
    kind: "received",
    direction: "credit",
    pattern: new RegExp(`received\\s+${money}\\s+from\\s+(.+?)\\s+on\\s`, "i"),
    party: (m) => m[2],
  },
  {
    kind: "paybill",
    direction: "debit",
    pattern: new RegExp(
      `${money}\\s+sent\\s+to\\s+(.+?)\\s+for\\s+account\\s+(.+?)\\s+on\\s`,
      "i",
    ),
    party: (m) => `${clean(m[2])} (account ${clean(m[3])})`,
  },
  {
    kind: "sent",
    direction: "debit",
    pattern: new RegExp(`${money}\\s+sent\\s+to\\s+(.+?)\\s+on\\s`, "i"),
    party: (m) => m[2],
  },
  {
    kind: "buy_goods",
    direction: "debit",
    pattern: new RegExp(`${money}\\s+paid\\s+to\\s+(.+?)\\s+on\\s`, "i"),
    party: (m) => m[2],
  },
  {
    kind: "withdrawal",
    direction: "debit",
    pattern: new RegExp(
      `withdraw\\s+${money}\\s+from\\s+(.+?)\\s+New\\s+M-?PESA`,
      "i",
    ),
    party: (m) => m[2],
  },
  {
    kind: "deposit",
    direction: "credit",
    pattern: new RegExp(
      `give\\s+${money}\\s+cash\\s+to\\s+(.+?)\\s+New\\s`,
      "i",
    ),
    party: (m) => m[2],
  },
  {
    kind: "merchant",
    direction: "debit",
    pattern: new RegExp(`bought\\s+${money}\\s+of\\s+airtime`, "i"),
    party: () => "Airtime",
  },
];

function occurredAt(text: string) {
  const m = text.match(when);
  if (!m) return undefined;
  const [, d, mo, y, h, mi, ampm] = m;
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  const hour = (Number(h) % 12) + (ampm.toUpperCase() === "PM" ? 12 : 0);
  const pad = (n: number | string) => String(n).padStart(2, "0");
  const iso = `${year}-${pad(mo)}-${pad(d)}T${pad(hour)}:${pad(mi)}:00+03:00`;
  return Number.isNaN(Date.parse(iso)) ? undefined : iso;
}
const amountOf = (pattern: RegExp, text: string) => {
  const m = text.match(pattern);
  return m ? parseMoney(m[1]) : undefined;
};

async function sha256(text: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function parseMpesaCandidate(
  message: string,
  capturedAt = new Date().toISOString(),
): Promise<NotificationCandidate | undefined> {
  const reference = message.match(start)?.[0].slice(0, 10).toUpperCase();
  if (!reference) return undefined;
  const body = message.replace(/\s+/g, " ");
  for (const shape of shapes) {
    const m = body.match(shape.pattern);
    if (!m) continue;
    const date = occurredAt(body);
    const balance = amountOf(
      new RegExp(`(?:New\\s+)?M-?PESA\\s+balance\\s+is\\s+${money}`, "i"),
      body,
    );
    const fee = amountOf(
      new RegExp(`Transaction\\s+cost,?\\s+${money}`, "i"),
      body,
    );
    return {
      id: `mpesa-${reference}`,
      source: MPESA_SOURCE,
      parserId: "M-Pesa SMS",
      parserVersion: "1",
      capturedAt,
      ...(date && { occurredAt: date }),
      reference,
      amount: parseMoney(m[1]),
      currency: "KES",
      direction: shape.direction,
      kind: shape.kind,
      ...(party(shape, m) && { counterparty: party(shape, m) }),
      ...(fee !== undefined && { fee }),
      ...(balance !== undefined && { balance }),
      confidence: date ? 95 : 60,
      missing: date ? [] : ["date"],
      validation: date ? "valid" : "incomplete",
      fingerprint: await sha256(body),
      raw: message.slice(0, 4000),
    };
  }
  return undefined;
}

export const BANK_SOURCE = "bank.sms";
// Bank wording varies; these cover the common "Dear Client" style alerts.
const bankStart =
  /\b(?:Dear\s+(?:Valued\s+)?(?:Client|Customer)|Good\s+day)\b/gi;
const bankMoney = String.raw`(?:KES|KSHS?)?\.?\s?([\d,]+(?:\.\d{1,2})?)`;
const accountEnding =
  /(?:a\/c|acc(?:ount|\.)?)\s*(?:no\.?\s+)?(?:ending\s+(?:with\s+|in\s+)?)?[*xX]*(\d{3,4})\b/i;
// "card ending 3352", "card no. 4123****3352"; not an amount such as "card 1200.00".
const cardEnding =
  /\bcard\s*(?:no\.?|number)?\s*(?:ending\s+(?:with\s+|in\s+)?)?[:-]?\s*(?:[\d ]*[*xX][\d*xX -]*)?(\d{4})(?![.,]?\d)\b/i;
const accountNumber = (text: string) =>
  (text.match(accountEnding) ?? text.match(cardEnding))?.[1];
const bankRef =
  /\bref(?:erence)?(?:\s*(?:no\.?|number))?\s*[:.]?\s*([A-Z0-9]{8,12})\b/i;
const anyDate =
  /\b(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})(?:\s+(?:at\s+)?(\d{1,2}):(\d{2})\s*([AP]M)?)?/i;
const shapesBank: Shape[] = [
  {
    kind: "received",
    direction: "credit",
    pattern: new RegExp(
      String.raw`${bankMoney}\s+(?:has\s+been\s+)?received\s+(?:in|into|to|on)\s+.*?\bfrom\s+(.+?)(?=\.\s|\.$|\s+(?:on|ref|call|for)\b|$)`,
      "i",
    ),
    party: (m) => m[2].replace(/^M-?PESA\s+SENDER\s+/i, ""),
  },
  {
    kind: "deposit",
    direction: "credit",
    pattern: new RegExp(
      String.raw`${bankMoney}\s+has\s+been\s+deposited\s+(?:to|into|in)\b`,
      "i",
    ),
  },
  {
    kind: "sent",
    direction: "debit",
    pattern: new RegExp(
      String.raw`transaction\s+of\s+${bankMoney}\s+to\s+M-?PESA\s+has\s+been\s+(?:successfully\s+)?processed(?:\s+successfully)?(?:.*?\b[A-Z0-9]{8,12}\s+to\s+(.+?)(?=\.\s|\.$|\s+for\s+(?:any\s+)?(?:en|in)quir|\s+for\s+any\b|\s+call\b|$))?`,
      "i",
    ),
    party: (m) => m[2] ?? "",
  },
  {
    kind: "transfer",
    direction: "debit",
    pattern: new RegExp(
      String.raw`(?:good\s+day[,.]?\s*)?(.+?)\s+has\s+transferred\s+${bankMoney}\s+to\s+(?:your\s+)?M-?PESA`,
      "i",
    ),
    party: () => "To M-Pesa",
  },
];
// The transfer shape captures the name first, so its amount is group 2.
const amountGroup = (shape: Shape) => (shape.kind === "transfer" ? 2 : 1);

function bankDate(text: string) {
  const m = text.match(anyDate);
  if (!m) return undefined;
  const [, d, mo, y, h = "12", mi = "00", ampm] = m;
  const year = y.length === 2 ? 2000 + Number(y) : Number(y);
  let hour = Number(h);
  if (ampm) hour = (hour % 12) + (ampm.toUpperCase() === "PM" ? 12 : 0);
  const pad = (n: number | string) => String(n).padStart(2, "0");
  const iso = `${year}-${pad(mo)}-${pad(d)}T${pad(hour)}:${pad(mi)}:00+03:00`;
  return Number(mo) <= 12 && !Number.isNaN(Date.parse(iso)) ? iso : undefined;
}

export async function parseBankCandidate(
  message: string,
  capturedAt = new Date().toISOString(),
): Promise<NotificationCandidate | undefined> {
  const body = message.replace(/\s+/g, " ").trim();
  for (const shape of shapesBank) {
    const m = body.match(shape.pattern);
    if (!m) continue;
    let amount: number;
    try {
      amount = parseMoney(m[amountGroup(shape)]);
    } catch {
      continue;
    }
    if (!amount) continue;
    const date = bankDate(body);
    const reference = body.match(bankRef)?.[1].toUpperCase();
    const fingerprint = await sha256(body);
    const hint = accountNumber(body);
    return {
      id: `bank-${reference ?? fingerprint.slice(0, 24)}`,
      source: BANK_SOURCE,
      parserId: "Bank SMS",
      parserVersion: "1",
      capturedAt,
      // Bank alerts often carry no date; use when it was added and flag it.
      occurredAt: date ?? capturedAt,
      ...(reference && { reference }),
      amount,
      currency: "KES",
      direction: shape.direction,
      kind: shape.kind,
      ...(party(shape, m) && { counterparty: party(shape, m) }),
      ...(hint && { accountHint: hint }),
      confidence: date ? 85 : 70,
      missing: date ? [] : ["date (used the time it was added)"],
      validation: "valid",
      fingerprint,
      raw: message.slice(0, 4000),
    };
  }
  return undefined;
}

/** Splits pasted text into individual messages (several can be pasted at once). */
export function splitMpesaMessages(text: string) {
  const messages: string[] = [];
  for (const block of text.split(/\n\s*\n/)) {
    const starts = [
      ...new Set(
        [...block.matchAll(start), ...block.matchAll(bankStart)].map(
          (m) => m.index!,
        ),
      ),
    ].sort((a, b) => a - b);
    if (!starts.length) {
      if (block.trim()) messages.push(block.trim());
      continue;
    }
    if (block.slice(0, starts[0]).trim()) starts.unshift(0);
    starts.forEach((at, i) => {
      const piece = block.slice(at, starts[i + 1]).trim();
      if (piece) messages.push(piece);
    });
  }
  return messages;
}

export const REVIEW_SOURCE = "sms.review";
const anyAmount = /(?:KES|KSHS?)\.?\s?([\d,]+(?:\.\d{1,2})?)/i;
const creditWords =
  /\b(received|deposited|credited|refunded|reversed to you|paid in)\b/i;
const debitWords =
  /\b(sent|paid to|debited|withdrawn?|processed|transferred|purchased|bought)\b/i;

/**
 * Fallback for wording no parser knows yet: keeps the message for review when it
 * names an amount, with direction guessed from keywords and the type left unknown.
 */
export async function parseReviewCandidate(
  message: string,
  capturedAt = new Date().toISOString(),
): Promise<NotificationCandidate | undefined> {
  const body = message.replace(/\s+/g, " ").trim();
  const found = body.match(anyAmount);
  if (!found) return undefined;
  let amount: number;
  try {
    amount = parseMoney(found[1]);
  } catch {
    return undefined;
  }
  if (!amount) return undefined;
  const credit = creditWords.test(body);
  const debit = debitWords.test(body);
  const reference =
    message.match(start)?.[0].slice(0, 10).toUpperCase() ??
    body.match(bankRef)?.[1].toUpperCase();
  const fingerprint = await sha256(body);
  const date = occurredAt(body) ?? bankDate(body);
  return {
    id: `review-${reference ?? fingerprint.slice(0, 24)}`,
    source: REVIEW_SOURCE,
    parserId: "Needs review",
    parserVersion: "1",
    capturedAt,
    occurredAt: date ?? capturedAt,
    ...(reference && { reference }),
    amount,
    currency: "KES",
    direction: credit === debit ? "unknown" : credit ? "credit" : "debit",
    kind: "unknown",
    // Shown in the inbox so the original wording can be checked.
    counterparty: body.slice(0, 200),
    ...(accountNumber(body) && { accountHint: accountNumber(body) }),
    confidence: 30,
    missing: date ? ["type"] : ["type", "date (used the time it was added)"],
    validation: "incomplete",
    fingerprint,
    raw: message.slice(0, 4000),
  };
}

/** Reads every M-Pesa or bank message in the text: read, needs review or skipped. */
export async function parseMpesaText(text: string) {
  const messages = splitMpesaMessages(text.slice(0, 200_000));
  const capturedAt = new Date().toISOString();
  const candidates: NotificationCandidate[] = [];
  const skippedMessages: string[] = [];
  for (const message of messages) {
    const c =
      (await parseMpesaCandidate(message, capturedAt)) ??
      (await parseBankCandidate(message, capturedAt)) ??
      (await parseReviewCandidate(message, capturedAt));
    if (!c) skippedMessages.push(message);
    else if (!candidates.some((x) => x.id === c.id)) candidates.push(c);
  }
  const kept = candidates.slice(0, MAX_MESSAGES);
  const batch: NotificationBatch | undefined = kept.length
    ? {
        format: "pennywise-notification-batch",
        version: 1,
        batchId: `sms-${(await sha256(kept.map((c) => c.id).join())).slice(0, 16)}`,
        createdAt: capturedAt,
        candidates: kept,
      }
    : undefined;
  return {
    batch,
    found: messages.length,
    read: kept.filter((c) => c.source !== REVIEW_SOURCE).length,
    review: kept.filter((c) => c.source === REVIEW_SOURCE).length,
    skipped: skippedMessages.length,
    skippedMessages,
  };
}
