import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { amzDate, EMPTY_PAYLOAD_HASH, encodeKeyPath, sha256Hex, signRequest } from "./sigv4.ts";

describe("AWS Signature Version 4", () => {
  it("reproduces the signature of the GET Object example in the AWS documentation", () => {
    const signed = signRequest({
      method: "GET",
      host: "examplebucket.s3.amazonaws.com",
      path: "/test.txt",
      headers: { Range: "bytes=0-9" },
      payloadHash: EMPTY_PAYLOAD_HASH,
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      now: new Date("2013-05-24T00:00:00Z"),
    });
    assert.equal(signed.signedHeaders, "host;range;x-amz-content-sha256;x-amz-date");
    assert.equal(signed.signature, "f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
    assert.match(signed.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE\/20130524\/us-east-1\/s3\/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb8/);
  });

  it("changes the signature when anything signed changes", () => {
    const base = {
      method: "PUT",
      host: "b.s3.eu-north-1.amazonaws.com",
      path: "/authors/a.jpg",
      payloadHash: sha256Hex("one"),
      region: "eu-north-1",
      accessKeyId: "AKID",
      secretAccessKey: "secret",
      now: new Date("2026-01-02T03:04:05Z"),
    };
    const reference = signRequest(base).signature;
    assert.notEqual(signRequest({ ...base, path: "/authors/b.jpg" }).signature, reference);
    assert.notEqual(signRequest({ ...base, payloadHash: sha256Hex("two") }).signature, reference);
    assert.notEqual(signRequest({ ...base, secretAccessKey: "other" }).signature, reference);
    assert.notEqual(signRequest({ ...base, now: new Date("2026-01-02T03:04:06Z") }).signature, reference);
    assert.equal(signRequest(base).signature, reference);
  });

  it("encodes a key once, keeping the slashes", () => {
    assert.equal(encodeKeyPath("/authors/jean-jacques rousseau.jpg"), "/authors/jean-jacques%20rousseau.jpg");
    assert.equal(encodeKeyPath("/a/test$file(1)*.txt"), "/a/test%24file%281%29%2A.txt");
  });

  it("writes the date the way the signature wants it", () => {
    assert.equal(amzDate(new Date("2013-05-24T00:00:00.000Z")), "20130524T000000Z");
  });
});
