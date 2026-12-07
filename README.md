# Pennywise

Local-first personal financial command centre. Standalone React/TypeScript PWA in its own public `joanmoturi/pennywise` source repository. Records stay in this browser unless you explicitly export them or enable an optional encrypted cloud feature. Engineering Academy remains unchanged in its original repository.

Production: `https://pennywise-7lz.pages.dev/`. Records remain local unless you explicitly enable encrypted sync or Drive backup. Hosting is not a backup service. Download portable full backups and keep encrypted copies outside the device.

## Optional encrypted cross-device sync

**Live since November 16, 2026.** The owner approved production deployment of
`feature/encrypted-cross-device-sync`, including the earlier daily dashboard and
backup-health changes. Google account-based synchronization uses an
application-owned Firebase Spark project with protected rules and billing
disabled. Production desktop/mobile-emulated checks covered the actual Google
popup, local record preservation, offline use and portable backup recovery.
Completed Google consent, physical two-device delivery and real Drive recovery
remain unconfirmed; the owner explicitly requested release before that acceptance.
Customers use the same Google account and separate
sync passphrase on each device, explicitly review the initial workspace, then
one-sided edits synchronize while the app is open and unlocked. Concurrent edits
stop for review instead of silently merging financial records. Local records,
manual exports and Google Drive backups remain independent and usable.

See [setup](docs/CROSS_DEVICE_SYNC_SETUP.md),
[architecture, privacy and limitations](docs/CROSS_DEVICE_SYNC_ARCHITECTURE.md)
and [actual test evidence](docs/archive/CROSS_DEVICE_SYNC_TEST_REPORT.md).

New workspaces use a midnight-navy and warm-gold theme. Existing saved preferences are preserved; select **Settings > Theme > Dark** for the premium dark palette, or Light for its warm ivory counterpart.

## Daily overview and backup health

The usability update on `feature/backup-health-daily-overview` keeps available
money, the daily allowance, backup health, remaining budget, upcoming unpaid
bills and transaction-review tasks upfront. Existing financial detail and charts
remain under **Financial details & reports**. Backup health shows the last
verified Drive snapshot and a clear next action without connecting to Google
just to display status. Financial calculations and storage formats are unchanged.

See [the feature guide](docs/BACKUP_HEALTH_AND_DAILY_OVERVIEW.md),
[actual usability test results](docs/archive/USABILITY_TEST_REPORT.md) and
[the complete documentation index](docs/README.md).
These changes are included in the November 16 production release on `main`.

## Save reliability and usability update

Pennywise retains its financial modules, ledger rules, Transaction Inbox,
full-backup format and existing production address. Changes include targeted
local record writes, guarded saves with retained inputs on failure, grouped
navigation, direct account access, simpler forms and paginated transactions.
See `docs\docs/archive/KICHELLA_RELEASE_READINESS_REPORT.md` for checks and limitations.

The Kichella-branded version is preserved on the GitHub branch
`kichella/stabilisation`. `main` and the existing deployment use the Pennywise
name with all stabilization improvements retained. This name-only change leaves
database identifiers, financial records and backup formats unchanged.

The original deployed source is preserved on GitHub in
`backup/pennywise-deployed-2026-11-05` at `95e6d83`.
**Download a full backup before updating an existing installation.** Physical
IndexedDB storage upgrades from version 3 to 4; financial schema 4 is unchanged.
Do not roll an upgraded browser back to the old application code, clear site
data, or uninstall to troubleshoot a save. Export from the current application
and test recovery in an independent browser profile first.

## Business expense and inflow history

Each business card under **Businesses** includes **Business transaction history**.
Expenses are shown by default, newest dates first, across all accounts owned by
that business, including pasted expense batches. Use **Yesterday**, date/account
filters or description/category/notes search to find a saved entry. **Entry details**
shows its notes, reference and any receipt or payment-calendar link. History is
paginated without truncating older records.

Switch to **Inflows** for all money entering the business, explicitly labelled
as revenue, capital/funding, borrowed funds, recoveries, refunds or adjustments.
Incoming funds are not automatically profit. Opening balances, reserve earmarks
and transfers between the same business's accounts are not new inflows.
Distributions remain in their existing separate history. The views are read-only;
missing entries may belong to a personal or different business account. Check the
original transaction's account rather than silently reassigning its ownership.

## Pasted expense notes

In **Transactions > Paste expenses**, choose the paying account and date, then
paste one expense per line, for example:

```text
business spending expenses today
materials- 10k
labour 3k
new balace 3k
```

Parsing happens locally, works offline and needs no Google sign-in, SMS access
or AI service. `10k` means 10,000; plain amounts, comma grouping, two decimal
places and optional KES/KSH prefixes are supported. Hyphens separate expense
descriptions from positive amounts; refunds, transfers and income must use their
normal transaction workflows. Use at most 50 expenses and 10,000 characters.
Correct unsupported totals, extra notes or ambiguous multi-amount lines first.

Review and edit descriptions, categories and amounts, or uncheck unwanted rows.
Categories initially repeat the expense descriptions, not an inferred budget
classification. A business header requires a business-owned account. Nothing is
recorded before **Save reviewed expenses**, which saves the included rows together.
The example proposes two expenses totalling 13,000; the reported 3,000 is only a
comparison with the selected account's calculated balance on the chosen date.
Differences need explicit acknowledgement, never an opening-balance edit or
automatic adjustment. Negative reported balances are allowed as checks.

An unchanged repeated batch for the same account and date is blocked using its
saved review marker. This is not general duplicate detection: changing entries,
the account/date, splitting batches or removing their markers can bypass it.
If the account balance or ownership changes during review, start a fresh review.

## Privacy and troubleshooting

**Settings > Privacy & support** explains what stays local, the separate opt-in
Drive/sync services, passphrase recovery limits, and the difference between
signing out, locking sync and deleting data. It does not claim that optional
encrypted cloud features send no network traffic. Do not clear site data,
reset records or uninstall to resolve a connection or save error.

**Prepare technical report** creates a local preview only on request. Its
separate download action exports the app/build identifier, browser capabilities
and allowlisted backup/sync status flags, never financial records, balances,
record counts, account identities, credentials, ciphertext, raw errors or logs.
It does not read the financial database, connect to Google, upload telemetry or
modify optional-feature metadata. Unreadable status is marked unavailable;
neither this report nor a download starting proves successful backup or sync.
Review the preview before sharing through your own trusted support channel.

Known popup, connection, configuration, authorization and sync-quota errors now
give specific next actions without weakening access rules or enabling billing.
These are local guidance fixes, not proof that a real Google account or two
physical devices work end to end. Cloud-sync deletion and physical-device /
real-provider acceptance remain outside this local-only update.

## Optional Android SMS integration

Transaction Inbox imports local companion JSON files, stages offline shares, reviews ambiguous candidates and evaluates explicitly configured deterministic rules. The separate Kotlin application under `android-companion` receives only new SMS broadcasts from explicitly enabled senders, using `RECEIVE_SMS`; it does not request `READ_SMS` or notification access. The PWA does not read SMS. The companion introduces no historical inbox scan or cloud synchronization; optional workspace sync is a separate PWA feature.

Start with `ANDROID_COMPANION_GUIDE.md`, `SMS_INTEGRATION_GUIDE.md` and `APPROVAL_RULES_GUIDE.md`. Parser fixtures are synthetic, not certified real-bank formats. A local debug APK has been built: 27 JVM tests, 13 API-35 emulator instrumentation tests and the explicit native-file/local-PWA/receipt workflow passed. See `docs/archive/ANDROID_BUILD_AND_DEVICE_REPORT.md` for its path, checksum, installation steps and remaining physical-phone/Android Sharesheet limitations, and `SMS_PRIVACY_AND_SECURITY.md` before exporting. Production is updated through the existing Cloudflare Pages Git integration; `docs/archive/DEPLOYMENT_REPORT.md` records the verified web revision. The Android APK is not published.

## Run locally

Requires Node.js 22.12+ (Node 26 was used during implementation) and npm.

```powershell
Set-Location C:\Users\joanmoturi\pennywise
npm ci
npm run dev
```

Open the localhost address Vite prints. No backend, account registration, environment variables, bank credentials, API keys or paid infrastructure are required. Do not expose the development server publicly.

For the **production PWA**, including offline caching:

```powershell
npm run build
npm run preview
```

Open the printed localhost URL once online and wait for the **Offline ready** notice. Development mode intentionally does not cache the app.

## First-time setup with real records

### Optional encrypted backup and official bond lookup

**Backup Centre > Google Drive backup** keeps client-encrypted snapshots in the
user's Drive on an Off/Daily/Weekly/Monthly schedule, run while the app is open.
External OAuth setup is required; see `docs/GOOGLE_DRIVE_SETUP.md`. No
credentials are supplied or committed. Behaviour: `docs/AUTOMATIC_BACKUP_BEHAVIOUR.md`.
This is not live multi-device synchronization.
Existing local/manual backup workflows require neither sign-in nor configuration.

**Bonds > Add/Edit > Find Bond Details** optionally retrieves public CBK issue
terms. Review and explicitly select **Use These Details**, then save separately.
Personal principal, cash, account, notes and receipt history are not supplied by
lookup. Live listing access uses a Vite adapter locally and a stateless Pages
Function when hosted. Neither receives personal holding data. A small reviewed prospectus
catalogue and cached references remain available offline. See
`docs/BOND_DATA_SOURCES.md` for coverage, dates and excluded conflicting rows.

### Recording your workspace

1. Do not load demonstration data into a personal database. If exploring a demo, remove it in Settings first.
2. Choose currency before entering financial records. The default is KES; all accounts share one currency. Locale is en-KE and dates use Africa/Nairobi.
3. In Settings, add bank, mobile-money, cash and savings accounts with their **existing opening balances**. Opening balances are not income. Enter restrictions separately. Savings-account balances are protected from discretionary availability.
4. Add repayable business funds in Obligations, including original principal and deadline. If those funds are already in an opening balance, **do not record another draw**. For a new receipt of borrowed money, record a liability draw against its liability.
5. Record loans already owed to you in Receivables. A new loan also needs a loan-disbursement transaction. Record principal repayments as loan recovery, and actual interest separately as income.
6. Enter each bond's documented principal, issuer, rate, tax assumption, maturity and receiving account. Configure its first expected payment date and schedule explicitly. Do not enter the same holding in an investment account as well. Confirm coupons only when actually received.
7. Add income sources and explicit payment schedules. Reliability labels are your assumptions; even a confirmed future event is not current cash.
8. Add recurring necessities, variable utilities, occasional plans and reserves. Recurring definitions generate unpaid occurrences, not actual expenses. Adjust each variable occurrence before confirming its payment.
9. Select a budget profile and enter your actual category limits. The four initial modes have no assumed amounts. Scheduled recurring costs appear automatically when enabled; same-category manual and scheduled plans use the larger amount rather than double-counting the same allocation.
10. Use Monthly Review or Savings Capture to decide what to do with under-budget allocations. Record account transfers only after actually moving money; reserve/carry decisions are earmarks, not transfers.
11. Download a **Full Backup** in Backup Centre and keep a copy away from this device. Test its restore preview. Keep passphrases separately and securely.

## Modules and workflows

| Area                | Functional workflow                                                                                                                                                                                                                               |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Overview            | Actual assets, cash, restrictions, liabilities, receivables, reserves, budget consumption, recurring dues, under-budget allocations, captured savings, prepaid savings, renewals, charts and spending assessment                                  |
| Accounts            | Create/edit/delete accounts; opening balances and restricted portions; distinct investment and protected savings accounts                                                                                                                         |
| Transactions        | Actual income, expense, owned transfers, liability draw/repayment, loan disbursement/recovery, adjustments, principal recovery and local receipts; search, account/type/date filters, sorting and confirmed deletion                              |
| Income              | Independent active/inactive sources, explicit schedules, reliability, tax references, partial actual receipts and reconciliation                                                                                                                  |
| Bonds               | Independent holdings, integer net coupon calculations, custom or semiannual schedules, overlap/no-payment months, delayed/cancelled events and coupon history                                                                                     |
| Obligations         | Business funds and creditor liabilities, partial repayments, due dates, priorities and necessities-first funding                                                                                                                                  |
| Receivables         | Principal ledger, partial repayments, manual schedules, historical recovery and write-off                                                                                                                                                         |
| Budgets             | Four independent templates; custom categories; weekly/monthly/custom periods; essential and goal allocations; zero-based difference; compare/duplicate/archive profiles; create next periods without overwriting history                          |
| Recurring Expenses  | Fixed/variable definitions, bounded custom intervals, reminder lead time, automatic budget inclusion, generated occurrence history, adjustments/postponement/skip, partial actual payments, pause/cancel and explicit additional payments         |
| Occasional Expenses | Expected month/optional date, estimate, spending cap, priority, pattern notes, optional reserve funding and confirmed actual payments; not mandatory monthly expenses                                                                             |
| Prepaid Expenses    | Actual advance cash payment, coverage periods, exact discounted cost allocation, normal-price comparison, remaining prepaid asset, duplicate-charge protection, renewal/expiry, early termination/refund and corrections                          |
| Reserves            | Account-linked earmarks, targets, dates, planned contributions, contribution/release history and emergency identification                                                                                                                         |
| Savings Capture     | Category-level or whole-budget decisions, up to three split destinations, actual savings transfers, reserve earmarks, available/unallocated decisions and later-period carry-forward                                                              |
| Monthly Review      | Reconstructed starting availability, actual income and cash spending, consumed prepaid cost, recurring paid/unpaid status, occasional plans, under-budget/overspent categories, savings decisions, carry-forward and retained finalized snapshots |
| Forecast            | Custom horizon to 730 days, conservative/expected/optimistic lines, delayed events, spending changes, hypothetical salary/emergency inputs, exact balances and independent saved scenario comparison                                              |
| Windfalls           | Actual receipt selection, ordered fixed/percentage/threshold rules, caps, minimum-cash conditions, preview and explicit commit; complete allocation reversal                                                                                      |
| Reports             | Actual custom-date income, spending, recovery, repayment, coupon, category/month trends, reserve growth, current obligations and supporting ledger; CSV and print-to-PDF                                                                          |
| Backup Centre       | Complete portable JSON/encrypted JSON, integrity verification, schema migration, restore preview, transactional safety snapshot, safety file export, reminder preferences and separate reporting CSV exports                                      |
| Settings            | Currency/theme, allowance horizon, progressive setup, storage persistence request, privacy explanation, local audit history, fictional demo and typed reset                                                                                       |

Bond holdings also appear automatically under **Income > Bond coupon income**,
using the same bond records and payment calendar. Configure dates or confirm
partial/full receipts from either Income or Bonds; both views stay linked.
Coupon cards show the estimated net payout, next unpaid date, total actually
received and five most recent receipts. Expected coupons are not current cash,
and returned principal never becomes coupon income. Do not add a duplicate
ordinary income source for the same bond.

### Recurring expenses

Creation generates occurrences through a two-year horizon. Extend it in Recurring Expenses. Each occurrence has a permanent original scheduled date plus its editable due date; `(definition ID, original date)` is unique. Changing an occurrence's amount or date does not regenerate it. Monthly schedules retain their original day through short months (January 31 -> February 28 -> March 31).

Payments are separate actual transactions. Skipping retains the record. Pausing/cancelling stops generation and skips future unpaid occurrences without removing their history. Resuming a definition does not silently undo previous skips; adjust individual skipped occurrences explicitly. Existing actual payments remain in the ledger.

Reminder preferences are in-app lead times; no OS notifications or unreliable background jobs are claimed. Custom schedules use a day interval. Occasional recurrence patterns are descriptive planning notes, not automatically generated obligations.

### Prepaid accounting

Example: normal cost KES 3,000 per month, actual six-period payment KES 15,000.

- Cash decreases KES 15,000 on the actual payment date.
- The asset starts at KES 15,000; it declines as the service is consumed.
- Each of six periods is allocated KES 2,500. Any indivisible minor units are distributed to the earliest periods.
- Actual cost recognition within each period is prorated by elapsed covered days using cumulative integer division. A complete period recognizes exactly its allocated amount.
- Normal-price comparison is KES 18,000, so the recorded advance-payment saving is KES 3,000.
- Cash reports show the upfront expense once; budget actuals exclude it and show consumption instead.
- Forecasts remove already-paid prepaid recognition from new cash requirements. This is not new income.
- Covered recurring occurrences cannot receive another ordinary payment. The user must explicitly approve an additional payment.
- An early termination records an actual refund as recovery, not earned income. Any unrefunded, unconsumed cost is recognized on termination. Corrections update linked records with an audit trail.

Coverage can use a count or an explicitly shortened final period. The count and coverage dates must agree. For a standalone prepaid expense, create it directly; for recurring-service duplicate protection, link its existing recurring definition.

### Savings and rollover

Under-budget allocation is **not automatically saved**. Capturable money is capped by both uncaptured category surplus and actual available cash. Goal allocations are not treated as expense underspending.

- A savings-account transfer creates an actual owned-account transfer. The destination's entire balance is protected; the movement is neither income nor an expense.
- A reserve decision creates an account-linked earmark only.
- A carry decision references an explicit later budget period and protects the cash until that period starts.
- Available/unallocated decisions create no cash movement. Undo the decision if you want to choose a different destination later.
- Full and partial category rollover use traceable prior-period surplus, less previously captured amounts. Explicit carries are not also automatically rolled over.
- None returns the plan to the general pool; manual/savings rules require a confirmed review decision. Rules never perform unconfirmed transfers.
- Overspending remains a displayed deficit; it is not silently transferred to a new month.

Creating a next budget period retains the profile lineage and its historical period. Duplicating a profile creates a separate lineage. Periods in the same lineage cannot overlap.

## Financial rules

All persisted monetary amounts are integer minor units (KES cents); parsing and arithmetic use `BigInt` intermediates with safe-integer bounds. Percentage and coupon rounding is half-up. Allowances and time prorating use cumulative integer division so no minor units disappear.

```text
Liquid cash = recorded cash/bank/mobile/savings opening balances + actual ledger movements
Protected reserves = reserve earmarks + savings-account balances + not-yet-effective explicit carries
Available = liquid cash - restricted portions - protected reserves - all outstanding liabilities
Net worth = actual account assets + bond principal held + receivables + unconsumed prepaids - liabilities
Liability outstanding = original principal - actual liability/debt repayments
Receivable outstanding = original principal - actual principal recoveries (or zero when written off)
Gross coupon = principal * annual rate / payments per year
Net coupon = gross coupon - rounded configured tax
Category surplus = max(0, effective planned allocation + rollover - recognized actual expense)
Daily allowance = min(available cash after category-specific essential protection, remaining discretionary plan) / planning days
```

Every dashboard total comes from records or labeled assumptions. Forecast cash starts after protecting all existing liabilities, so it does not subtract those same obligations again. Known necessities above a budgeted category are charged as excess, not duplicated with that category. A 30-day planning month is explicit; weekly/custom manual plans are scaled to that horizon. Future income remains projected until receipt. The conservative line includes configured confirmed future events, **not a guarantee**; one-off salary/emergency scenario inputs remain hypothetical on all lines.

There are no automatic investments, real bank transfers, real bond dates/rates, inferred taxes, or external AI calls.

## Architecture and database

- `domain.ts`: strict Zod schemas, domain types and calendar utilities.
- `money.ts`: exact monetary parsing, formatting, bounded aggregation and ratios.
- `engine.ts`: ledger balances, validation, coupons, budgets, necessities, decision support, windfalls and projections.
- `expense-engine.ts`: recurring generation, prepaid recognition, savings decisions, rollover and review snapshots.
- `storage.ts`: IndexedDB physical version 4, financial schema 4 with v1/v2/v3 migrations, targeted record writes, serialized transactions, revisioning and safety snapshots.
- `backup.ts`: versioned full envelopes, canonical SHA-256 integrity, PBKDF2/AES-GCM encryption and validated inspection.
- `import.ts` / `reports.ts`: reviewed CSV import, exact duplicate fingerprints, safe CSV output and actual reporting.
- `context.tsx`, `ui.tsx`, `pages-*.tsx`, `App.tsx`: presentation and form workflows.
- `vite.config.ts`: manifest, precache generation and prompted updates.

Database: `pennywise-private`, object stores `state` and `records`. `state/current`
holds revision, settings and collection order; `records` holds individual
financial records. A complete financial state is validated before changed
records, audit entries and header are committed atomically. The transaction
reads the latest revision before applying its synchronous mutation, avoiding
lost updates across tabs. Audit entries record before/after changes (receipt
binaries omitted from audit, but included in full backups). Optional
BroadcastChannel refreshes other tabs after commit; its failure cannot hide a
successful save. The app does not use localStorage as its financial database.

Before restore/reset, the current state is saved under `safety-before-destructive` in the same transaction. Validation, exceptions and aborts roll back the entire operation. The safety snapshot is available in Backup Centre, but it cannot survive clearing browser storage; use the downloadable safety file too.

Reads, financial validation and diffing still reconstruct or visit full state;
this is not an indexed high-volume multi-user ledger. Limits include 50,000
transactions, 20,000 occurrences, 100,000 audit entries, 2 MB per local receipt,
20,000 CSV rows and a 35 MB plaintext full-backup export limit. Imported
encrypted files are limited to 50 MB.

## Complete backup and restore guide

1. Open **Backup Centre** and select **Download Full Backup**. For encryption, enter a 12+ character passphrase and use **Download Encrypted Backup**. If a mobile browser blocks the automatic download, tap **Save prepared file**; its explicit user-activated link remains available for five minutes.
2. Verify the downloaded `Pennywise-Full-Backup-<timestamp>.json` file exists. Keep a copy off the device. Export reminders record download **initiation**, not a browser guarantee that a file was saved.
3. On a new device/browser, install or open Pennywise on HTTPS, then open Backup Centre.
4. For an encrypted file, enter its passphrase first. Choose **Full backup file**.
5. Review timestamp, app version, integrity status, record counts, currency and demo/personal label.
6. Select **Restore Entire Database**, then explicitly confirm replacement.
7. A full current-state safety file is downloaded first. The old state is also retained atomically in IndexedDB. Verify the restored accounts and transactions.
8. If the file is invalid, corrupted, unsupported, has broken relationships, or the password is wrong, nothing is replaced.

### Portable format

The plaintext JSON envelope contains `format: pennywise-full-backup`, `backupVersion: 1`, financial `schemaVersion`, `appVersion`, UTC `createdAt`, full `data`, and `{ algorithm: SHA-256, digest }`. The digest covers the canonical envelope fields other than `integrity`: object keys sorted lexically, array order retained, compact JSON, UTF-8.

Receipts use validated supported MIME types and Base64 data URLs inside their transactions. They are downloaded as local blobs, not rendered as arbitrary imported HTML. Financial IDs and relationships are preserved.

Encryption envelope: `format: pennywise-encrypted-v1`, `algorithm: AES-GCM`, `iterations: 600000`, Base64 16-byte `salt`, Base64 fresh 12-byte `iv`, and Base64 ciphertext/tag `data`. PBKDF2-SHA-256 derives a non-extractable 256-bit AES key from the UTF-8 passphrase; AES-GCM uses the browser default 128-bit tag. The decrypted plaintext is the full versioned integrity envelope. Passwords never enter IndexedDB.

SHA-256 detects corruption, not deliberate modification by someone who can recompute a digest. AES-GCM also authenticates encrypted content. Legacy raw v1/v2 snapshots can migrate but have no integrity timestamp and are labeled as legacy. Current-schema raw snapshots without an integrity envelope are rejected by the file importer.

## Deployment and Android installation

```powershell
npm ci
npm run build
```

Deploy **the contents of `dist`** to the root of a dedicated HTTPS static-host origin so its root-scoped service worker does not interfere with Engineering Academy. Asset and manifest paths are root-absolute, including when a nested URL is refreshed. Subdirectory hosting requires deliberately changing the build base and PWA scope; do not copy this root deployment under Engineering Academy.

For exact GitHub-connected Cloudflare Pages settings, see `DEPLOYMENT_GUIDE.md`. Current publishing/live-verification status is in `docs/archive/DEPLOYMENT_REPORT.md`. Phone-only installation is covered by `ANDROID_INSTALLATION_GUIDE.md`, with extended backup instructions in `PWA_INSTALLATION_GUIDE.md`; earlier readiness evidence is retained in `docs/archive/DEPLOYMENT_READINESS_REPORT.md`.

Recommended host headers:

```text
Cache-Control for index.html, sw.js and manifest.webmanifest: no-cache
Cache-Control for content-hashed assets: public, max-age=31536000, immutable
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), microphone=(), geolocation=()
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
```

An HTML meta CSP supplies the compatible policies locally; `frame-ancestors` must be an HTTP header. Inline styles are permitted for chart/progress dimensions, not inline scripts. Self-host all assets. Do not add analytics or external fonts.

On Android Chrome:

1. Visit the deployed HTTPS URL online.
2. Wait for **Offline ready**.
3. Open Chrome's menu and choose **Install app** / **Add to Home screen**.
4. Launch the installed app, then test reopening in airplane mode.
5. Back up frequently. Uninstalling or clearing site storage can remove the database.

Manifest includes 192/512 PNG icons, maskable-safe artwork, standalone display, root start URL and optional file share target. The custom Workbox injectManifest worker precaches the built shell/hashed assets and intercepts handoff POSTs locally. Use offline-only Sharesheet delivery or the local Inbox file picker; a missing worker cannot intercept a network POST. New builds present an update prompt rather than silently reloading a form. Back up before an upgrade. Browser-specific install/share UX still needs testing on the user's actual Android device.

## Validation commands

```powershell
npm test
npm run lint
npm run format:check
npm run build
npm run test:e2e
npm audit
npm audit --omit=dev
```

Playwright uses its own production preview port 4179 and closes it when finished. If Chromium is missing, install the matching browser with `npx playwright install chromium`. Never bypass permission or trust controls to run tests.

Tests cover exact arithmetic, financial distinctions, schedules, recurring adjustments, prepaid coverage and recognition, savings/rollover, scenario isolation, CSV import, portable encryption, schema migration, full cross-database restoration, transaction interruption rollback, attachment preservation, actual UI persistence, desktop/mobile workflows and offline reload/write/edit.

See `docs/archive/IMPLEMENTATION_REPORT.md` for executed results and limitations.

## Security and known limitations

The production dependency audit reports zero vulnerabilities. The full development-tool audit still reports 19 advisory entries (2 low, 17 moderate), documented in `docs/archive/IMPLEMENTATION_REPORT.md`; a compatible fix was attempted without unsafe or incompatible forced downgrades.

- No direct bank API integration, server, multi-device synchronization, notification listener, analytics or external AI. The optional native companion receives new SMS from enabled senders; real-provider parsing remains unverified. Android installer/device policy can prevent the restricted SMS permission from being granted.
- IndexedDB is **not app-encrypted at rest**. Device encryption, browser profile protection and private backups remain necessary. Financial records/receipts are not written to application logs.
- Local revision history is not tamper-proof, signed or an automatic undo database.
- No multi-currency accounts, FX conversion, tax advice, security valuation, bond trading or automated interest accrual. Loan-interest rates and income tax fields are references; record actual net receipts/interest explicitly.
- Bond maturity recovery reduces recorded principal only; gains are separately recorded income. Do not double-count bond holdings in investment accounts.
- Occasional recurrence patterns are notes; planned reserve contributions require explicit actual funding. Savings rules never silently move funds.
- In-app reminder lead times do not guarantee OS notifications. Backup reminders run on open/data changes, not in an unattended scheduler.
- Forecasts are transparent planning estimates, not calendar-perfect actuarial models. The user's configured income reliability is not independently verified. Actuals and hypothetical scenarios are always separate.
- Historical starting availability is reconstructed from recorded opening balances/prior transactions, original obligation dates and current write-off status; it is not a bank-certified historical statement. Corrections may change old review calculations; retained finalized snapshots do not disappear.
- CSV import checks exact fingerprints and flags uncertain credits; different descriptions can conceal duplicates. The selected statement balance is shown for manual reconciliation, not falsely claimed as automatic bank reconciliation.
- Reserve funding from a windfall or savings capture must use the receipt/source account. Move money yourself and record an owned-account transfer if needed. An application ledger confirmation does not execute that bank action.
- PDF export uses the browser's Print / Save as PDF dialog.
- Browser eviction, private browsing and clearing site storage may erase records. A downloaded full backup kept elsewhere is the recovery mechanism.

### Troubleshooting

- **Storage unavailable/blocked:** enable site storage and close old Pennywise tabs; retry. No reset occurs automatically.
- **Offline reload fails:** use the production build on HTTPS/localhost and wait for service-worker readiness before going offline.
- **Cannot spend reserved cash:** release the reserve earmark first, then record the actual expense.
- **Import rejected:** inspect the first validation error; correct source/account/date/classification, duplicate or amount issues. Nothing is partially imported.
- **Restore rejected:** do not edit a file to bypass integrity checks. Retrieve a valid backup; verify the passphrase. Current data remains intact.
- **Old update remains:** close other tabs or use the update prompt after saving and backing up. Avoid clearing site data unless you already have a portable backup.
- **Capture seems too small:** budget surplus is capped by actual spendable funds; future income, restricted cash, savings and money owed cannot finance capture.
