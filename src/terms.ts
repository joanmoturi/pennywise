/**
 * Terms of use. Agreement is remembered per device (localStorage), not inside the
 * financial records, so backups and restores are unaffected. Changing the text
 * means bumping TERMS_VERSION, which asks everyone to agree again.
 */
export const TERMS_VERSION = "2026-12-06";
export const TERMS_STORAGE_KEY = "pennywise-terms-accepted";

export interface TermsSection {
  title: string;
  body: string[];
}
export const TERMS_SUMMARY = [
  "Your financial data stays on your device. We don't see it.",
  "Pennywise is a tracking tool, not financial advice.",
  "You're responsible for keeping backups and your backup password.",
];
export const TERMS: TermsSection[] = [
  {
    title: "What Pennywise is",
    body: [
      "Pennywise is a free personal-finance tracker that runs in your web browser. By using it you agree to these terms.",
    ],
  },
  {
    title: "Your data",
    body: [
      "Your records are stored only on your device, in this browser. They are not sent to the people who run Pennywise.",
      "If you turn on Google Drive backup, an encrypted copy is saved in your own Google Drive. Only your backup password can open it, and we can't read it or reset that password.",
      "Pennywise is hosted on Cloudflare, which sees ordinary website traffic such as your IP address. Google sees your sign-in when you use Drive backup. Pennywise has no ads or trackers.",
    ],
  },
  {
    title: "Not financial advice",
    body: [
      "Balances, budgets, forecasts and bond figures are calculated from what you enter and may be wrong or out of date. Check important figures yourself before making decisions.",
    ],
  },
  {
    title: "Your responsibilities",
    body: [
      "Keep your device secure and keep a backup. Clearing browser data, losing your device or forgetting your backup password can mean losing your records for good.",
    ],
  },
  {
    title: "No warranty",
    body: [
      "Pennywise is provided as it is, without any guarantee that it is error-free or always available. As far as the law allows, the people who run Pennywise are not responsible for losses that come from using it.",
    ],
  },
  {
    title: "Changes and stopping",
    body: [
      "If these terms change, you'll be asked to agree again. You can stop at any time by clearing Pennywise's data from your browser and deleting any backups you made.",
      "These terms are governed by the laws of Kenya.",
    ],
  },
];

export function termsAccepted(): boolean {
  try {
    const saved = JSON.parse(
      localStorage.getItem(TERMS_STORAGE_KEY) ?? "null",
    ) as {
      version?: string;
    } | null;
    return saved?.version === TERMS_VERSION;
  } catch {
    return false;
  }
}
export function acceptTerms() {
  localStorage.setItem(
    TERMS_STORAGE_KEY,
    JSON.stringify({ version: TERMS_VERSION, at: new Date().toISOString() }),
  );
}
