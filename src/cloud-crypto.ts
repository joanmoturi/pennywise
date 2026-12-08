import { z } from "zod";
import {
  APP_VERSION,
  fullBackup,
  inspectBackup,
  type BackupPreview,
} from "./backup";
import type { State } from "./domain";

const wrappedSchema = z
  .object({
    salt: z.string().max(64),
    iv: z.string().max(64),
    data: z.string().max(200),
  })
  .strict();
const metadataSchema = z
  .object({
    format: z.literal("pennywise-cloud-v1"),
    backupId: z.string().uuid(),
    deviceId: z.string().uuid(),
    createdAt: z.string().datetime(),
    appVersion: z.string().max(40),
    schemaVersion: z.number().int().positive(),
    revision: z.number().int().nonnegative(),
    algorithm: z.literal("AES-256-GCM"),
    kdf: z.literal("PBKDF2-SHA-256"),
    iterations: z.literal(600000),
    context: z.string().max(300).optional(),
  })
  .strict();
export const cloudEnvelopeSchema = z
  .object({
    metadata: metadataSchema,
    password: wrappedSchema,
    recovery: wrappedSchema.optional(),
    iv: z.string().max(64),
    data: z.string().max(70_000_000),
  })
  .strict();
type Metadata = z.infer<typeof metadataSchema>;
type Wrapped = z.infer<typeof wrappedSchema>;
const encode = (s: string) => new TextEncoder().encode(s);
function base64(bytes: Uint8Array): string {
  let value = "";
  for (let i = 0; i < bytes.length; i += 8192)
    value += String.fromCharCode(...bytes.slice(i, i + 8192));
  return btoa(value);
}
function decode(s: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
}
function aad(meta: Metadata): Uint8Array<ArrayBuffer> {
  return encode(JSON.stringify(metadataSchema.parse(meta)));
}
/** A passphrase-derived key held on this device so scheduled backups need no re-entry. */
export interface WrappingKey {
  key: CryptoKey;
  salt: string;
}
type Secret = string | WrappingKey;
async function derive(secret: string, salt: Uint8Array<ArrayBuffer>) {
  if (secret.length < 12)
    throw new Error("Use a passphrase of at least 12 characters");
  const raw = await crypto.subtle.importKey(
    "raw",
    encode(secret),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
/**
 * Derives the same key the backup envelope uses, once, as a non-extractable CryptoKey.
 * Every backup made with it shares this salt, so the passphrase alone still restores
 * them on a new device.
 */
export async function deriveWrappingKey(secret: string): Promise<WrappingKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await derive(secret, salt), salt: base64(salt) };
}
async function keyFor(secret: Secret, salt: Uint8Array<ArrayBuffer>) {
  if (typeof secret === "string") return derive(secret, salt);
  if (secret.salt !== base64(salt)) throw new Error("Different passphrase");
  return secret.key;
}
async function wrap(
  raw: Uint8Array<ArrayBuffer>,
  secret: Secret,
  metadata: Metadata,
): Promise<Wrapped> {
  const salt =
    typeof secret === "string"
      ? crypto.getRandomValues(new Uint8Array(16))
      : decode(secret.salt);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad(metadata) },
    await keyFor(secret, salt),
    raw,
  );
  return {
    salt: base64(salt),
    iv: base64(iv),
    data: base64(new Uint8Array(data)),
  };
}
async function unwrap(value: Wrapped, secret: Secret, metadata: Metadata) {
  const salt = decode(value.salt),
    iv = decode(value.iv);
  if (
    salt.length !== 16 ||
    iv.length !== 12 ||
    decode(value.data).length !== 48
  )
    throw new Error("Invalid encrypted key");
  return new Uint8Array(
    await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad(metadata) },
      await keyFor(secret, salt),
      decode(value.data),
    ),
  );
}
export function newRecoveryKey(): string {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
export async function createCloudBackup(
  state: State,
  password: Secret,
  deviceId: string,
  recovery?: Secret,
  context?: string,
): Promise<string> {
  const metadata = metadataSchema.parse({
    format: "pennywise-cloud-v1",
    backupId: crypto.randomUUID(),
    deviceId,
    createdAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    schemaVersion: state.version,
    revision: state.revision,
    algorithm: "AES-256-GCM",
    kdf: "PBKDF2-SHA-256",
    iterations: 600000,
    ...(context ? { context } : {}),
  });
  const raw = crypto.getRandomValues(new Uint8Array(32));
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
    "encrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad(metadata) },
    key,
    encode(await fullBackup(state)),
  );
  return JSON.stringify({
    metadata,
    password: await wrap(raw, password, metadata),
    ...(recovery ? { recovery: await wrap(raw, recovery, metadata) } : {}),
    iv: base64(iv),
    data: base64(new Uint8Array(data)),
  });
}
class WrongSecret extends Error {}
class NoRecoveryKey extends Error {}
export async function inspectCloudBackup(
  text: string,
  secret: Secret,
  useRecovery = false,
  expectedContext?: string,
): Promise<BackupPreview> {
  if (text.length > 50_000_000)
    throw new Error("Backup exceeds the 50 MB limit");
  try {
    const envelope = cloudEnvelopeSchema.parse(JSON.parse(text));
    if (expectedContext && envelope.metadata.context !== expectedContext)
      throw new Error(
        "Encrypted workspace belongs to another account or project",
      );
    const wrapper = useRecovery ? envelope.recovery : envelope.password;
    if (!wrapper) throw new NoRecoveryKey();
    const raw = await unwrap(wrapper, secret, envelope.metadata).catch(() => {
      throw new WrongSecret();
    });
    const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [
      "decrypt",
    ]);
    const iv = decode(envelope.iv);
    if (iv.length !== 12) throw new Error("Invalid IV");
    const data = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv, additionalData: aad(envelope.metadata) },
      key,
      decode(envelope.data),
    );
    const preview = await inspectBackup(new TextDecoder().decode(data));
    if (
      preview.state.version !== envelope.metadata.schemaVersion ||
      preview.state.revision !== envelope.metadata.revision
    )
      throw new Error("Backup metadata does not match");
    return preview;
  } catch (error) {
    throw new Error(
      error instanceof NoRecoveryKey
        ? "This backup was made before you created a recovery key, so only your backup password opens it."
        : error instanceof WrongSecret
          ? useRecovery
            ? "That recovery key doesn't open this backup."
            : "That password doesn't open this backup. Use the password you chose when you first turned on backup."
          : "This backup file couldn't be opened. It may be damaged or from an unsupported version.",
    );
  }
}
export async function rewrapCloudBackup(
  text: string,
  oldSecret: string,
  newPassword: string,
  recovery = false,
): Promise<string> {
  await inspectCloudBackup(text, oldSecret, recovery);
  const envelope = cloudEnvelopeSchema.parse(JSON.parse(text));
  const wrapper = recovery ? envelope.recovery : envelope.password;
  if (!wrapper) throw new Error("No recovery wrapper");
  const raw = await unwrap(wrapper, oldSecret, envelope.metadata);
  envelope.password = await wrap(raw, newPassword, envelope.metadata);
  return JSON.stringify(envelope);
}
