import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeBackup } from "../src/backup";
import { inspectCloudBackup } from "../src/cloud-crypto";

// Backups produced by the released 1.3.0 app (commit 249eb7b), one per format.
// Every later version must keep restoring them exactly.
const dir = join(__dirname, "fixtures", "backups-1.3");
const PASSPHRASE = "synthetic compatibility passphrase";
const read = (name: string) => readFileSync(join(dir, name), "utf8");
const plain = (value: unknown) => JSON.parse(JSON.stringify(value));

describe.each(["demo", "connected"])(
  "backups from release 1.3.0 (%s data)",
  (set) => {
    const expected = JSON.parse(read(`${set}-state.json`));
    it("restores a downloaded copy", async () => {
      expect(plain(await decodeBackup(read(`${set}-full.json`), ""))).toEqual(
        expected,
      );
    });
    it("restores a password-protected download", async () => {
      expect(
        plain(await decodeBackup(read(`${set}-encrypted.json`), PASSPHRASE)),
      ).toEqual(expected);
    });
    it("restores a Google Drive backup", async () => {
      const preview = await inspectCloudBackup(
        read(`${set}-cloud-passphrase.json`),
        PASSPHRASE,
      );
      expect(plain(preview.state)).toEqual(expected);
    });
  },
);
