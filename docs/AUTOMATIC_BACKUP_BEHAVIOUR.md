# Automatic backup behaviour

Updated December 2026: scheduled Google Drive backup with a remembered passphrase.
The previous behaviour (on/off switch, passphrase re-entered every session) is in
git history.

## What the user sees

Backup Centre shows **Last backup**, **Account**, **Back up now** and
**Back up automatically** (Off / Daily / Weekly / Monthly). Restoring from Drive
and less-used options (recovery key, disconnect) are folded away.

## Schedule

A PWA can't run while closed. A backup runs while Pennywise is open and one is
due: the interval has passed since the last verified backup and the data has
changed. Unchanged data isn't uploaded again. A failed upload is kept and retried
(30 s doubling, capped at 1 h, 8 attempts).

## Google sign-in

Browser access tokens from Google last about an hour and can't be renewed without
a tap, so after Pennywise is reopened the user is normally signed out. That's
silent unless a backup is due; then the banner and Overview card show
**Back up now**, which signs in (skipping the account chooser for the linked
account) and backs up in one tap. A different Google account is refused.

## Passphrase

Set once per device. The device stores a non-extractable key derived from it
(PBKDF2-SHA-256, 600,000 iterations), never the passphrase. Every backup on that
device shares the key's salt, so the passphrase alone still restores them
elsewhere. If Drive already has backups, the passphrase must open the newest one.
Disconnecting removes the stored key. An optional recovery key can be added.

## Safety

Each snapshot is encrypted (AES-256-GCM), uploaded, downloaded again, compared
byte-for-byte and decrypted before it's marked verified. Retention keeps the 10
newest verified backups, one per older month, and older manual backups. Clean-up
runs only after a new verified backup; failures leave extra copies, never fewer.
Restore downloads a safety copy of current data first and replaces atomically.

## Upgrading from the on/off version

The linked Google account and backup history are kept. "On" becomes Daily, "off"
becomes Off. Each device asks for the passphrase once.
