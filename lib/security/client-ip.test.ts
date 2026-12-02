import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { clientIp, normalizeIp } from "./client-ip.ts";

const headers = (entries: Record<string, string>) => ({
  get: (name: string) => entries[name.toLowerCase()] ?? null,
});

describe("normalizeIp", () => {
  it("keeps an IPv4 address whole and drops a port", () => {
    assert.equal(normalizeIp("203.0.113.9"), "203.0.113.9");
    assert.equal(normalizeIp("  203.0.113.9  "), "203.0.113.9");
    assert.equal(normalizeIp("203.0.113.9:51234"), "203.0.113.9");
  });

  it("reduces IPv6 to its /64 network, whatever the spelling", () => {
    const network = "2001:db8:1:2::/64";
    assert.equal(normalizeIp("2001:db8:1:2:aaaa:bbbb:cccc:dddd"), network);
    assert.equal(normalizeIp("2001:0DB8:0001:0002::1"), network);
    assert.equal(normalizeIp("2001:db8:1:2::"), network);
    assert.equal(normalizeIp("[2001:db8:1:2::5]:443"), network);
    assert.equal(normalizeIp("2001:db8:1:2:3:4:5:6%eth0"), network);
  });

  it("gives two addresses of one /64 the same key, and different networks different keys", () => {
    assert.equal(normalizeIp("2001:db8:1:2::1"), normalizeIp("2001:db8:1:2:ffff::9"));
    assert.notEqual(normalizeIp("2001:db8:1:2::1"), normalizeIp("2001:db8:1:3::1"));
  });

  it("reads an IPv4-mapped IPv6 address as the IPv4 address", () => {
    assert.equal(normalizeIp("::ffff:203.0.113.9"), "203.0.113.9");
  });

  it("handles the loopback and compressed forms", () => {
    assert.equal(normalizeIp("::1"), "0:0:0:0::/64");
    assert.equal(normalizeIp("fe80::1"), "fe80:0:0:0::/64");
  });

  it("refuses anything that is not an address", () => {
    for (const bad of [null, undefined, "", " ", "unknown", "1.2.3", "999.1.1.1", "1.2.3.4, 5.6.7.8", "<script>", "a".repeat(100), "2001:db8::g"]) {
      assert.equal(normalizeIp(bad), null, String(bad));
    }
  });
});

describe("clientIp", () => {
  it("prefers Cloudflare's header, then nginx's", () => {
    assert.equal(clientIp(headers({ "cf-connecting-ip": "198.51.100.7", "x-real-ip": "203.0.113.9" }), {}), "198.51.100.7");
    assert.equal(clientIp(headers({ "x-real-ip": "203.0.113.9" }), {}), "203.0.113.9");
  });

  it("never reads x-forwarded-for, whose start a visitor can write", () => {
    assert.equal(clientIp(headers({ "x-forwarded-for": "198.51.100.7" }), {}), null);
  });

  it("returns null when no trusted header carries an address, so no shared bucket is created", () => {
    assert.equal(clientIp(headers({}), {}), null);
    assert.equal(clientIp(headers({ "x-real-ip": "garbage" }), {}), null);
  });

  it("reads only the header named by CLIENT_IP_HEADER when it is set, with no fallback", () => {
    const env = { CLIENT_IP_HEADER: "X-Edge-Client" };
    assert.equal(clientIp(headers({ "x-edge-client": "192.0.2.4", "cf-connecting-ip": "198.51.100.7" }), env), "192.0.2.4");
    assert.equal(clientIp(headers({ "cf-connecting-ip": "198.51.100.7" }), env), null);
  });
});
