import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_LIMIT, MAX_LIMIT, MAX_PAGE, isValidQuoteId, parseListQuery } from "./validate.ts";

const parse = (query: string) => parseListQuery(new URLSearchParams(query));

describe("parseListQuery", () => {
  it("applies the defaults when there is no parameter", () => {
    assert.deepEqual(parse(""), { ok: true, value: { limit: DEFAULT_LIMIT, page: 1 } });
  });

  it("accepts the documented parameters", () => {
    assert.deepEqual(parse("limit=5&page=2&theme=mind"), { ok: true, value: { limit: 5, page: 2, theme: "mind" } });
    assert.deepEqual(parse(`limit=${MAX_LIMIT}&page=${MAX_PAGE}`), { ok: true, value: { limit: MAX_LIMIT, page: MAX_PAGE } });
  });

  it("refuses a limit or a page out of range instead of correcting it", () => {
    for (const query of [`limit=${MAX_LIMIT + 1}`, "limit=0", "limit=-1", "limit=1000", `page=${MAX_PAGE + 1}`, "page=0", "page=99999"]) {
      const result = parse(query);
      assert.equal(result.ok, false, query);
      if (!result.ok) assert.equal(result.code, "invalid_parameter");
    }
  });

  it("accepts only plain whole numbers: no sign, padding, decimals, exponent, hex or text", () => {
    for (const value of ["+5", "05", "1.5", "1e1", "0x5", "five", "", " 5", "5 ", "٥", "５", "1,5", "5;6"]) {
      assert.equal(parse(`limit=${encodeURIComponent(value)}`).ok, false, JSON.stringify(value));
    }
  });

  it("accepts valid database theme slugs and refuses invalid syntax", () => {
    assert.equal(parse("theme=stoicism").ok, true);
    for (const theme of ["", "MIND", "mind,ethics", "__proto__", "constructor", "bad slug", "two--words"]) {
      assert.equal(parse(`theme=${encodeURIComponent(theme)}`).ok, false, theme);
    }
  });

  it("refuses unknown parameters, so nothing hidden ever reaches the data layer", () => {
    for (const query of ["sort=id", "offset=5", "q=x", "limit=5&debug=1", "__proto__=x", "id[]=1"]) {
      const result = parse(query);
      assert.equal(result.ok, false, query);
      if (!result.ok) assert.equal(result.code, "unknown_parameter");
    }
  });

  it("refuses a repeated parameter, which different layers read differently", () => {
    const result = parse("limit=1&limit=2");
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "duplicate_parameter");
  });

  it("does not echo a long hostile parameter name back in full", () => {
    const result = parse(`${"a".repeat(500)}=1`);
    assert.equal(result.ok, false);
    if (!result.ok) assert.ok(result.message.length < 100);
  });

  it("caps what one query can ever reach", () => {
    assert.ok(MAX_LIMIT * MAX_PAGE <= 100);
  });
});

describe("isValidQuoteId", () => {
  it("accepts the id shape and nothing else", () => {
    assert.ok(isValidQuoteId("q_4h8w2nzk6e"));
    for (const id of ["", "q_", "q_4H8W2NZK6E", "q_4h8w2nzk6", "q_4h8w2nzk6ee", "4h8w2nzk6e", "q_4h8w2nzk6!", "../etc/passwd", "q_4h8w2nzk6e\n", "1"]) {
      assert.equal(isValidQuoteId(id), false, JSON.stringify(id));
    }
  });
});
