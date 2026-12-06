import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

/**
 * Password hashing with scrypt from Node itself (no dependency): memory-hard, so a stolen hash
 * is expensive to attack on a GPU. Each hash carries its own parameters, so they can be raised
 * later without breaking the accounts that already exist.
 *
 *   scrypt$16$8$1$<salt>$<hash>      (log2 N, r, p, then base64url salt and key)
 */

const KEY_LENGTH = 32;
const SALT_LENGTH = 16;
const DEFAULTS = { log2N: 16, r: 8, p: 1 };
/** Bounds on what a stored hash may ask for, so a corrupted row cannot make a login use gigabytes. */
const MIN_LOG2N = 14;
const MAX_LOG2N = 20;

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 256;

interface Params {
  log2N: number;
  r: number;
  p: number;
}

function derive(password: string, salt: Buffer, { log2N, r, p }: Params): Promise<Buffer> {
  const N = 2 ** log2N;
  return new Promise((resolve, reject) => {
    // maxmem: scrypt needs 128 * N * r bytes; the default cap (32 MiB) is below that for N = 2^16.
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, { N, r, p, maxmem: 128 * N * r * 2 }, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

/**
 * At most two derivations at once, and a short queue. Each one holds 64 MiB: without a cap, a flood
 * of login attempts from many addresses could use up the server's memory. Past the queue, callers
 * get `PasswordBusyError` and the login says "try again" instead of piling up.
 */
const MAX_CONCURRENT = 2;
const MAX_QUEUED = 16;
let running = 0;
const waiting: Array<() => void> = [];

export class PasswordBusyError extends Error {
  constructor() {
    super("Too many password checks are running.");
  }
}

async function slot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) {
    if (waiting.length >= MAX_QUEUED) throw new PasswordBusyError();
    await new Promise<void>((resolve) => waiting.push(resolve));
  } else {
    running++;
  }
  try {
    return await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

export async function hashPassword(password: string, params: Params = DEFAULTS): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await slot(() => derive(password, salt, params));
  return ["scrypt", params.log2N, params.r, params.p, salt.toString("base64url"), key.toString("base64url")].join("$");
}

function parse(stored: string): { params: Params; salt: Buffer; key: Buffer } | null {
  const parts = stored.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return null;
  const [log2N, r, p] = parts.slice(1, 4).map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : Number.NaN));
  if (!Number.isInteger(log2N) || log2N < MIN_LOG2N || log2N > MAX_LOG2N) return null;
  if (!Number.isInteger(r) || r < 1 || r > 16 || !Number.isInteger(p) || p < 1 || p > 4) return null;
  const salt = Buffer.from(parts[4], "base64url");
  const key = Buffer.from(parts[5], "base64url");
  if (salt.length < 8 || key.length !== KEY_LENGTH) return null;
  return { params: { log2N, r, p }, salt, key };
}

let dummy: Promise<string> | undefined;

/**
 * Whether `password` matches the stored hash. With no stored hash (an unknown e-mail, a malformed
 * row) it still does the same amount of work against a throwaway hash and answers false, so the
 * time a login takes does not tell a visitor whether an account exists.
 */
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  const parsed = typeof stored === "string" ? parse(stored) : null;
  if (parsed === null) {
    dummy ??= hashPassword("a password nobody has");
    const fake = parse(await dummy);
    if (fake) await slot(() => derive(password, fake.salt, fake.params));
    return false;
  }
  const key = await slot(() => derive(password, parsed.salt, parsed.params));
  return timingSafeEqual(key, parsed.key);
}

export type PasswordIssue = "short" | "long" | "repetitive" | "email";

/**
 * What is wrong with a new password, as a code, or null when it is acceptable. Codes rather than
 * sentences so each door can say it in its own language: the back office in French
 * (`passwordProblem` below), visitors in the language of the page (lib/account).
 */
export function passwordIssue(password: string, email: string): PasswordIssue | null {
  const length = [...password].length;
  if (length < MIN_PASSWORD_LENGTH) return "short";
  if (length > MAX_PASSWORD_LENGTH) return "long";
  if (new Set(password).size < 5) return "repetitive";
  const lowered = password.toLowerCase();
  const local = email.toLowerCase().split("@")[0];
  if (lowered === email.toLowerCase() || (local.length >= 4 && lowered.includes(local))) return "email";
  return null;
}

/** What a new password must satisfy, as a sentence for the back office. Null when it is acceptable. */
export function passwordProblem(password: string, email: string): string | null {
  switch (passwordIssue(password, email)) {
    case "short":
      return `Le mot de passe doit faire au moins ${MIN_PASSWORD_LENGTH} caractères (une phrase est idéale).`;
    case "long":
      return `Le mot de passe ne doit pas dépasser ${MAX_PASSWORD_LENGTH} caractères.`;
    case "repetitive":
      return "Ce mot de passe est trop répétitif.";
    case "email":
      return "Le mot de passe ne doit pas contenir l'adresse e-mail.";
    default:
      return null;
  }
}
