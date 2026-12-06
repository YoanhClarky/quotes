import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { base32Decode, base32Encode, generateTotpSecret, otpauthUri, stepAt, totpCode, verifyTotp } from "./totp.ts";

// RFC 6238, appendix B: the SHA-1 secret is the ASCII string "12345678901234567890".
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("base32", () => {
  it("matches the RFC 4648 examples", () => {
    assert.equal(base32Encode(Buffer.from("foobar")), "MZXW6YTBOI");
    assert.equal(base32Decode("MZXW6YTBOI").toString(), "foobar");
    assert.equal(base32Decode("mzxw 6ytb-oi==").toString(), "foobar");
  });

  it("rejects characters outside the alphabet", () => {
    assert.throws(() => base32Decode("MZXW6YT1"));
  });

  it("round-trips a generated secret", () => {
    const secret = generateTotpSecret();
    assert.match(secret, /^[A-Z2-7]{32}$/);
    assert.equal(base32Encode(base32Decode(secret)), secret);
  });
});

describe("totpCode", () => {
  it("reproduces the RFC 6238 test vectors (last six of their eight digits)", () => {
    const vectors: Array<[number, string]> = [
      [59, "287082"],
      [1111111109, "081804"],
      [1111111111, "050471"],
      [1234567890, "005924"],
      [2000000000, "279037"],
      [20000000000, "353130"],
    ];
    for (const [seconds, expected] of vectors) {
      assert.equal(totpCode(RFC_SECRET, stepAt(seconds * 1000)), expected, `T = ${seconds}`);
    }
  });
});

describe("verifyTotp", () => {
  const now = 1_700_000_000_000;
  const step = stepAt(now);

  it("accepts the current code and one step of drift either way", () => {
    for (const offset of [-1, 0, 1]) {
      const result = verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + offset), now, null);
      assert.deepEqual(result, { ok: true, step: step + offset });
    }
  });

  it("refuses codes two steps away and codes that are not six digits", () => {
    assert.equal(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step + 2), now, null).ok, false);
    assert.equal(verifyTotp(RFC_SECRET, totpCode(RFC_SECRET, step - 2), now, null).ok, false);
    assert.equal(verifyTotp(RFC_SECRET, "12345", now, null).ok, false);
    assert.equal(verifyTotp(RFC_SECRET, "abcdef", now, null).ok, false);
    assert.equal(verifyTotp(RFC_SECRET, "", now, null).ok, false);
  });

  it("tolerates spaces typed in the middle of a code", () => {
    const code = totpCode(RFC_SECRET, step);
    assert.equal(verifyTotp(RFC_SECRET, `${code.slice(0, 3)} ${code.slice(3)}`, now, null).ok, true);
  });

  it("never accepts the same step twice, nor an older one", () => {
    const code = totpCode(RFC_SECRET, step);
    assert.equal(verifyTotp(RFC_SECRET, code, now, step).ok, false);
    assert.equal(verifyTotp(RFC_SECRET, code, now, step + 1).ok, false);
    assert.equal(verifyTotp(RFC_SECRET, code, now, step - 1).ok, true);
  });
});

describe("otpauthUri", () => {
  it("gives an authenticator app everything it needs", () => {
    const uri = new URL(otpauthUri({ secret: RFC_SECRET, account: "boss@example.com", issuer: "Quotes" }));
    assert.equal(uri.protocol, "otpauth:");
    assert.equal(uri.host, "totp");
    assert.equal(decodeURIComponent(uri.pathname), "/Quotes:boss@example.com");
    assert.equal(uri.searchParams.get("secret"), RFC_SECRET);
    assert.equal(uri.searchParams.get("issuer"), "Quotes");
    assert.equal(uri.searchParams.get("digits"), "6");
    assert.equal(uri.searchParams.get("period"), "30");
  });
});
