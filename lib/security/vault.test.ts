import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";

import { isSealed, keyId, loadKeys, needsResealing, newKey, open, parseKey, requireKey, seal, sealedWith, VaultError } from "./vault.ts";

const hexKey = () => randomBytes(32).toString("hex");
const keysOf = (current?: string, previous?: string[]) =>
  loadKeys({ DATA_ENCRYPTION_KEY: current, DATA_ENCRYPTION_KEY_PREVIOUS: previous?.join(",") });

const SECRET = "JBSWY3DPEHPK3PXP";
const code = (fn: () => unknown) => {
  try {
    fn();
  } catch (error) {
    return error instanceof VaultError ? error.code : `not a VaultError: ${String(error)}`;
  }
  return "no error";
};

describe("keys", () => {
  it("reads 32 bytes written as 64 hexadecimal characters, or as base64", () => {
    const bytes = randomBytes(32);
    assert.deepEqual(parseKey(bytes.toString("hex")), bytes);
    assert.deepEqual(parseKey(bytes.toString("hex").toUpperCase()), bytes);
    assert.deepEqual(parseKey(bytes.toString("base64")), bytes);
    assert.deepEqual(parseKey(bytes.toString("base64url")), bytes);
    assert.deepEqual(parseKey(`  ${bytes.toString("hex")}\n`), bytes, "a trailing newline from an .env file is not part of the key");
  });

  it("refuses anything that is not a 256-bit key, instead of weakening it", () => {
    for (const bad of ["", "secret", "too short", "ab".repeat(31), "ab".repeat(33), randomBytes(16).toString("hex"), randomBytes(16).toString("base64"), randomBytes(48).toString("base64"), "g".repeat(64)]) {
      assert.equal(parseKey(bad), null, bad);
    }
  });

  it("makes new keys that parse back, all different", () => {
    const made = new Set(Array.from({ length: 20 }, newKey));
    assert.equal(made.size, 20);
    for (const key of made) assert.equal(parseKey(key)?.length, 32);
  });

  it("is not an error to have no key (a server not yet set up), but it is one to have a wrong key", () => {
    assert.equal(keysOf().current, null);
    assert.equal(keysOf("").current, null);
    assert.equal(keysOf("   ").current, null);
    assert.equal(code(() => keysOf("not a key")), "malformed_key");
    assert.equal(code(() => keysOf(hexKey(), ["also not a key"])), "malformed_key", "a bad previous key is as wrong as a bad current one");
    assert.equal(code(() => requireKey(keysOf())), "no_key");
  });

  it("names a key by the start of its hash, which does not give the key away", () => {
    const bytes = randomBytes(32);
    const id = keyId(bytes);
    assert.match(id, /^[0-9a-f]{8}$/);
    assert.ok(!bytes.toString("hex").includes(id));
    assert.equal(keysOf(bytes.toString("hex")).current?.id, id);
  });
});

describe("sealing a secret", () => {
  it("seals and opens it back for the same purpose and place", () => {
    const keys = keysOf(hexKey());
    const stored = seal(SECRET, "admin-totp", "admin@example.com", keys);
    assert.equal(open(stored, "admin-totp", "admin@example.com", keys), SECRET);
  });

  it("leaves nothing readable in what is stored, and says which key sealed it", () => {
    const keys = keysOf(hexKey());
    const stored = seal(SECRET, "admin-totp", "admin@example.com", keys);
    assert.ok(stored.startsWith("enc:v1:"));
    assert.ok(isSealed(stored));
    assert.ok(!stored.includes(SECRET));
    assert.ok(!stored.toLowerCase().includes(SECRET.toLowerCase()));
    assert.equal(sealedWith(stored), keys.current?.id);
    assert.ok(stored.length < 200, "small enough for the column");
  });

  it("never gives the same value twice for the same secret (a fresh nonce each time)", () => {
    const keys = keysOf(hexKey());
    const values = new Set(Array.from({ length: 20 }, () => seal(SECRET, "admin-totp", "a@example.com", keys)));
    assert.equal(values.size, 20);
  });

  it("handles any text, including accents and an empty string", () => {
    const keys = keysOf(hexKey());
    for (const text of ["", "é à ü", "中文", "emoji 😀", "a:b:c", "enc:v1:looks:like:a:value"]) {
      assert.equal(open(seal(text, "p", "x", keys), "p", "x", keys), text, text);
    }
  });

  it("refuses to seal without a key, and says what to do", () => {
    assert.equal(code(() => seal(SECRET, "admin-totp", "a@example.com", keysOf())), "no_key");
    assert.throws(() => seal(SECRET, "admin-totp", "a@example.com", keysOf()), /npm run admin -- key/);
  });
});

describe("opening what is stored", () => {
  it("refuses a value moved to another account or used for another purpose", () => {
    const keys = keysOf(hexKey());
    const stored = seal(SECRET, "admin-totp", "alice@example.com", keys);
    assert.equal(code(() => open(stored, "admin-totp", "mallory@example.com", keys)), "tampered");
    assert.equal(code(() => open(stored, "something-else", "alice@example.com", keys)), "tampered");
  });

  it("refuses a value that was changed, in any of its parts", () => {
    const keys = keysOf(hexKey());
    const stored = seal(SECRET, "admin-totp", "a@example.com", keys);
    const parts = stored.split(":");
    for (const index of [3, 4, 5]) {
      const copy = [...parts];
      const original = copy[index];
      copy[index] = (original[0] === "A" ? "B" : "A") + original.slice(1);
      assert.equal(code(() => open(copy.join(":"), "admin-totp", "a@example.com", keys)), "tampered", `part ${index}`);
    }
    assert.equal(code(() => open(`${stored}AAAA`, "admin-totp", "a@example.com", keys)), "tampered", "appended bytes");
    assert.equal(code(() => open(parts.slice(0, 5).join(":"), "admin-totp", "a@example.com", keys)), "tampered", "truncated");
  });

  it("refuses a damaged or empty sealed value", () => {
    const keys = keysOf(hexKey());
    const id = keys.current?.id;
    for (const bad of ["enc:v1:", "enc:v1::::", `enc:v1:${id}`, `enc:v1:${id}:x`, `enc:v1:${id}:x:y`, `enc:v1:${id}:::`]) {
      assert.notEqual(code(() => open(bad, "p", "x", keys)), "no error", bad);
      assert.match(code(() => open(bad, "p", "x", keys)), /^(tampered|unknown_key)$/, bad);
    }
  });

  it("does not open a value with another key", () => {
    const stored = seal(SECRET, "p", "x", keysOf(hexKey()));
    assert.equal(code(() => open(stored, "p", "x", keysOf(hexKey()))), "unknown_key");
  });

  it("says that the key is missing when there is none, instead of returning garbage", () => {
    const stored = seal(SECRET, "p", "x", keysOf(hexKey()));
    assert.equal(code(() => open(stored, "p", "x", keysOf())), "unknown_key");
    assert.throws(() => open(stored, "p", "x", keysOf()), /DATA_ENCRYPTION_KEY n'est pas défini/);
  });

  it("returns a secret from before sealing existed as it is, so deploying locks nobody out", () => {
    for (const keys of [keysOf(), keysOf(hexKey())]) assert.equal(open(SECRET, "p", "x", keys), SECRET);
  });

  it("is not fooled by an id that does not exist, nor by a forged id of another key", () => {
    const real = keysOf(hexKey());
    const stored = seal(SECRET, "p", "x", real);
    const parts = stored.split(":");
    parts[2] = "deadbeef";
    assert.equal(code(() => open(parts.join(":"), "p", "x", real)), "unknown_key");
    const other = keysOf(hexKey());
    parts[2] = other.current?.id ?? "";
    assert.equal(code(() => open(parts.join(":"), "p", "x", other)), "tampered", "the id of another key does not make the value open with it");
  });
});

describe("rotating the key", () => {
  it("opens what an earlier key sealed while the earlier key is listed, and seals new things with the current one", () => {
    const oldHex = hexKey();
    const newHex = hexKey();
    const before = seal(SECRET, "p", "x", keysOf(oldHex));
    const rotated = keysOf(newHex, [oldHex]);
    assert.equal(open(before, "p", "x", rotated), SECRET);
    assert.equal(needsResealing(before, rotated), true);

    const after = seal(SECRET, "p", "x", rotated);
    assert.equal(sealedWith(after), rotated.current?.id);
    assert.equal(needsResealing(after, rotated), false);
    assert.equal(code(() => open(after, "p", "x", keysOf(oldHex))), "unknown_key", "the old key alone cannot open what the new one sealed");
  });

  it("stops opening the old values once the old key is no longer listed", () => {
    const oldHex = hexKey();
    const before = seal(SECRET, "p", "x", keysOf(oldHex));
    assert.equal(code(() => open(before, "p", "x", keysOf(hexKey()))), "unknown_key");
  });

  it("accepts several previous keys", () => {
    const first = hexKey();
    const second = hexKey();
    const sealedFirst = seal(SECRET, "p", "x", keysOf(first));
    const sealedSecond = seal(SECRET, "p", "x", keysOf(second));
    const keys = keysOf(hexKey(), [first, second]);
    assert.equal(open(sealedFirst, "p", "x", keys), SECRET);
    assert.equal(open(sealedSecond, "p", "x", keys), SECRET);
  });

  it("wants a value sealed again when it is in the clear or under another key, and only when there is a current key to do it with", () => {
    const keys = keysOf(hexKey());
    assert.equal(needsResealing(SECRET, keys), true);
    assert.equal(needsResealing(seal(SECRET, "p", "x", keys), keys), false);
    assert.equal(needsResealing(SECRET, keysOf()), false);
  });
});
