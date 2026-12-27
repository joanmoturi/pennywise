import type { State } from "./domain";
import type { NotificationCandidate } from "./notification-schema";

export const MAX_KEYWORDS = 20;
const normalize = (value = "") =>
  value.trim().toLowerCase().replace(/\s+/g, " ");
const isNumber = (keyword: string) => /^\d+$/.test(keyword);

/** Reads "3352, 4701, visa" into a clean list, or explains what is wrong. */
export function parseKeywords(text: string): string[] {
  const words = [
    ...new Set(
      text
        .split(/[,;\n]/)
        .map(normalize)
        .filter(Boolean),
    ),
  ];
  if (words.length > MAX_KEYWORDS)
    throw new Error(`Use up to ${MAX_KEYWORDS} numbers or words per account.`);
  for (const word of words) {
    if (word.length < 3 || word.length > 40)
      throw new Error(`"${word}" must be 3 to 40 characters.`);
    if (/^m-?pesa$/.test(word))
      throw new Error("M-Pesa messages are already matched automatically.");
  }
  return words;
}

/** A number or word may point to one account only, so a match is never a coin toss. */
export function checkKeywordsUnique(
  s: State,
  accountId: string,
  words: string[],
) {
  for (const word of words) {
    const other = s.accounts.find(
      (a) => a.id !== accountId && a.keywords?.includes(word),
    );
    if (other) throw new Error(`"${word}" is already used by ${other.name}.`);
  }
}

function inText(text: string, keyword: string) {
  const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return (
    isNumber(keyword)
      ? // Masked numbers (****3352) count; amounts, dates and phone numbers don't.
        new RegExp(
          `(?<![\\d.,/:-]|(?:kes|kshs?)\\.?\\s?)${escaped}(?![.,/:-]?\\d)`,
        )
      : new RegExp(`(?<![a-z0-9])${escaped}(?![a-z0-9])`)
  ).test(text);
}
const inHint = (hint: string, keyword: string) =>
  inText(hint, keyword) ||
  // A full account number was entered; messages only show its last digits.
  (isNumber(keyword) && /^\d{4,}$/.test(hint) && keyword.endsWith(hint));

/**
 * The account whose number or word appears in a message. The card or account number
 * the message names wins over other text; two different accounts means no answer.
 */
export function keywordMatch(
  s: State,
  c: NotificationCandidate,
  text = c.counterparty ?? "",
) {
  const find = (test: (keyword: string) => boolean) => {
    const found = s.accounts.flatMap((a) => {
      const keyword = a.keywords?.find(test);
      return keyword ? [{ accountId: a.id, keyword }] : [];
    });
    return found.length === 1 ? found[0] : undefined;
  };
  const hint = normalize(c.accountHint);
  return (
    (hint ? find((k) => inHint(hint, k)) : undefined) ??
    find((k) => inText(normalize(text), k))
  );
}

/** Links a card or account number to an account from now on. */
export function rememberKeyword(s: State, accountId: string, word: string) {
  const account = s.accounts.find((a) => a.id === accountId);
  if (!account) throw new Error("Choose an existing account");
  const words = parseKeywords([...(account.keywords ?? []), word].join(","));
  checkKeywordsUnique(s, accountId, words);
  account.keywords = words;
}
