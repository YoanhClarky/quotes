import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Secrets that must not sit in the database in the clear (today: an administrator's two-factor secret)
 * are sealed with AES-256-GCM under a key that lives in the server's environment, never in the database.
 * A copy of the database alone, or an injection that reads a table, then yields nothing that can be used.
 *
 * - **The key** is `DATA_ENCRYPTION_KEY`: 32 random bytes, written as 64 hexadecimal characters or as base64
 *   (`npm run admin -- key` makes one). A malformed key is an error, not something to ignore quietly.
 * - **Rotation.** The key that seals is the current one; `DATA_ENCRYPTION_KEY_PREVIOUS` (comma separated) lists
 *   keys that may still open what was sealed before. A sealed value says which key sealed it (`kid`, the start
 *   of the key's SHA-256), so the right one is found without trying them all, and `npm run admin -- encrypt-secrets`
 *   reseals everything under the current key.
 * - **Bound to its place.** What is authenticated includes a purpose and the row it belongs to (the account's
 *   address), so a sealed secret copied into another row is refused, not accepted.
 * - **Format:** `enc:v1:<kid>:<iv>:<tag>:<ciphertext>`, the three binary parts in base64url. A value that does not
 *   begin with `enc:v1:` is a secret from before sealing existed: it is still read, so that deploying this does
 *   not lock anybody out, and is sealed by the command above.
 */

export type VaultErrorCode = "no_key" | "unknown_key" | "tampered" | "malformed_key";

export class VaultError extends Error {
  readonly code: VaultErrorCode;
  constructor(code: VaultErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

const PREFIX = "enc:v1:";
const KEY_BYTES = 32;

export interface Key {
  id: string;
  key: Buffer;
}

export interface Keys {
  /** What new secrets are sealed with; null when no key is configured. */
  current: Key | null;
  /** Every key that can open a sealed value, the current one included, by id. */
  byId: ReadonlyMap<string, Key>;
}

/** A key as written in the environment: 64 hexadecimal characters, or base64 (or base64url) of 32 bytes. Anything else gives null. */
export function parseKey(text: string): Buffer | null {
  const value = text.trim();
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, "hex");
  if (/^[A-Za-z0-9+/_-]{43}=?$/.test(value)) {
    const bytes = Buffer.from(value, "base64");
    return bytes.length === KEY_BYTES ? bytes : null;
  }
  return null;
}

export function keyId(key: Buffer): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 8);
}

/** A new random key, written as it goes in the environment. */
export function newKey(): string {
  return randomBytes(KEY_BYTES).toString("base64");
}

function toKey(text: string, name: string): Key {
  const bytes = parseKey(text);
  if (bytes === null) throw new VaultError("malformed_key", `${name} n'est pas une clé valide : 32 octets écrits en 64 caractères hexadécimaux ou en base64. Une clé neuve : npm run admin -- key`);
  return { id: keyId(bytes), key: bytes };
}

/** The keys of an environment. Nothing set is fine (no key); something set that is not a key is not. */
export function loadKeys(env: Record<string, string | undefined> = process.env): Keys {
  const byId = new Map<string, Key>();
  const configured = env.DATA_ENCRYPTION_KEY?.trim();
  const current = configured ? toKey(configured, "DATA_ENCRYPTION_KEY") : null;
  if (current) byId.set(current.id, current);
  for (const part of (env.DATA_ENCRYPTION_KEY_PREVIOUS ?? "").split(",")) {
    if (part.trim() === "") continue;
    const key = toKey(part, "DATA_ENCRYPTION_KEY_PREVIOUS");
    byId.set(key.id, key);
  }
  return { current, byId };
}

export function isSealed(value: string): boolean {
  return value.startsWith(PREFIX);
}

/** The id of the key a sealed value was sealed with, or null for a value that is not sealed. */
export function sealedWith(value: string): string | null {
  return isSealed(value) ? (value.slice(PREFIX.length).split(":")[0] ?? null) : null;
}

const context = (purpose: string, place: string) => Buffer.from(`quotes:${purpose}:${place}`, "utf8");

/** The key new secrets are sealed with. Throws `no_key`, with what to do, when none is configured. */
export function requireKey(keys: Keys): Key {
  if (keys.current === null) throw new VaultError("no_key", "DATA_ENCRYPTION_KEY n'est pas défini : impossible d'enregistrer un secret. Une clé neuve : npm run admin -- key");
  return keys.current;
}

/** Seals a secret for a purpose and a place (the row it belongs to). Throws `no_key` when no key is configured. */
export function seal(plaintext: string, purpose: string, place: string, keys: Keys): string {
  const current = requireKey(keys);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", current.key, iv);
  cipher.setAAD(context(purpose, place));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return `${PREFIX}${current.id}:${iv.toString("base64url")}:${cipher.getAuthTag().toString("base64url")}:${body.toString("base64url")}`;
}

/**
 * The secret behind a stored value: a sealed one is opened (the key is found by its id), one from before sealing
 * is returned as it is. Throws `unknown_key` when no configured key can open it, `tampered` when it was changed,
 * or moved from another place.
 */
export function open(stored: string, purpose: string, place: string, keys: Keys): string {
  if (!isSealed(stored)) return stored;
  const [id, iv, tag, body] = stored.slice(PREFIX.length).split(":");
  if (!id || !iv || !tag || body === undefined) throw new VaultError("tampered", "Un secret chiffré est mal formé.");
  const key = keys.byId.get(id);
  if (key === undefined) {
    throw new VaultError("unknown_key", keys.current === null ? "Un secret est chiffré mais DATA_ENCRYPTION_KEY n'est pas défini." : `Un secret est chiffré avec la clé ${id}, que le serveur n'a pas (DATA_ENCRYPTION_KEY, DATA_ENCRYPTION_KEY_PREVIOUS).`);
  }
  try {
    const decipher = createDecipheriv("aes-256-gcm", key.key, Buffer.from(iv, "base64url"));
    decipher.setAAD(context(purpose, place));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(body, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    throw new VaultError("tampered", "Un secret chiffré a été modifié, ou déplacé d'un autre compte : il est refusé.");
  }
}

/** Whether a stored value should be sealed again: not sealed yet, or sealed under a key that is not the current one. */
export function needsResealing(stored: string, keys: Keys): boolean {
  return keys.current !== null && sealedWith(stored) !== keys.current.id;
}
