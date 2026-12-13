import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { serializeJsonLd } from "./json-ld.ts";

const BACKSLASH = String.fromCharCode(92);

describe("serializing structured data for a script element", () => {
  it("leaves no character that could close the tag or end a script line", () => {
    const hostile = `</script><script>alert(1)</script> and ${String.fromCharCode(0x2028)} and ${String.fromCharCode(0x2029)}`;
    const text = serializeJsonLd({ text: hostile, nested: { list: [hostile] } });
    assert.ok(!text.includes("<"), "no raw less-than sign");
    assert.ok(!text.includes(String.fromCharCode(0x2028)) && !text.includes(String.fromCharCode(0x2029)), "no raw line terminator");
    assert.ok(text.includes(`${BACKSLASH}u003c/script>`), "the sign is written as an escape");
  });

  it("round-trips: parsing the text gives back exactly the value", () => {
    const value = { a: "x < y </script>", b: [1, 2, { c: `${String.fromCharCode(0x2028)}` }], d: "Sénèque 孔子 مرحبا" };
    assert.deepEqual(JSON.parse(serializeJsonLd(value)), value);
  });

  it("uses a real backslash in its escapes, not a lone letter", () => {
    const text = serializeJsonLd({ x: "<" });
    assert.equal(text, `{"x":"${BACKSLASH}u003c"}`);
  });
});
