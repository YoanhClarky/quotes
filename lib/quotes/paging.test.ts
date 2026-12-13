import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEMO_QUOTES } from "./data.ts";
import { MIN_QUOTES_TO_INDEX, pageWorthIndexing, worthIndexing } from "./indexing.ts";
import { LIST_PAGE_SIZE, MAX_LIST_PAGE, listPagePath, parsePageParam } from "./paging.ts";
import type { Quote } from "./types.ts";

describe("the page of a list that a query string asks for", () => {
  it("reads a plain whole number from 1 to the cap", () => {
    assert.equal(parsePageParam("1"), 1);
    assert.equal(parsePageParam("2"), 2);
    assert.equal(parsePageParam("40"), 40);
    assert.equal(parsePageParam(String(MAX_LIST_PAGE)), MAX_LIST_PAGE);
  });

  it("takes anything else for the first page, so a made-up address is served as the list itself", () => {
    for (const bad of [undefined, "", "0", "-1", "abc", "2.5", "1e3", " 2", "2 ", "+2", "00", "02", "٣", "999", "201", String(MAX_LIST_PAGE + 1), "99999999999999999999"]) {
      assert.equal(parsePageParam(bad), 1, JSON.stringify(bad));
    }
    assert.equal(parsePageParam(["2", "3"]), 1, "a repeated parameter is not a page number");
  });

  it("writes page 1 as the list's own address and later pages with ?page=", () => {
    assert.equal(listPagePath("en", "/quotes", 1), "/en/quotes");
    assert.equal(listPagePath("en", "/quotes", 0), "/en/quotes");
    assert.equal(listPagePath("fr", "/authors/jane-austen", 2), "/fr/authors/jane-austen?page=2");
    assert.equal(listPagePath("zh", "/topics/love", 12), "/zh/topics/love?page=12");
  });

  it("shows a page's worth of quotes at a time", () => {
    assert.ok(LIST_PAGE_SIZE >= 10 && LIST_PAGE_SIZE <= 100);
    assert.ok(MAX_LIST_PAGE * LIST_PAGE_SIZE >= 10_000);
  });
});

describe("which collection pages are worth indexing", () => {
  const real = (id: string): Quote => ({ ...DEMO_QUOTES[0], id: `q_${id.padEnd(10, "0")}`, isDemo: false });
  const demo = (id: string): Quote => ({ ...DEMO_QUOTES[0], id: `q_${id.padEnd(10, "0")}`, isDemo: true });

  it("needs a minimum number of real quotes, and says so in one place", () => {
    assert.equal(MIN_QUOTES_TO_INDEX, 2);
    assert.equal(worthIndexing(0), false);
    assert.equal(worthIndexing(1), false, "one quote only repeats that quote's own page");
    assert.equal(worthIndexing(2), true);
    assert.equal(worthIndexing(500), true);
  });

  it("does not count demo quotes", () => {
    assert.equal(pageWorthIndexing([], 1), false);
    assert.equal(pageWorthIndexing([real("a")], 1), false);
    assert.equal(pageWorthIndexing([real("a"), demo("b"), demo("c")], 1), false);
    assert.equal(pageWorthIndexing([real("a"), real("b")], 1), true);
  });

  it("always indexes the later pages of a list: they exist because the list is large", () => {
    assert.equal(pageWorthIndexing([real("a")], 2), true);
  });
});
