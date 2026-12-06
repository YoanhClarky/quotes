import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { flashMessage } from "../../app/admin/_components/flash.ts";

describe("flashMessage", () => {
  it("says what happened for a known code, with the count", () => {
    assert.equal(flashMessage("quotes_published", "", "3")?.text, "3 citations publiées.");
    assert.equal(flashMessage("quotes_published", "", "1")?.text, "1 citation publiée.");
    assert.equal(flashMessage("creation_taken_down", "", "")?.tone, "ok");
    for (const code of ["review_published", "review_hidden", "review_pending", "review_deleted"]) assert.equal(flashMessage(code, "", "")?.tone, "ok", code);
    for (const code of ["review_gone", "review_no_comment"]) assert.equal(flashMessage("", code, "")?.tone, "error", code);
    assert.equal(flashMessage("", "creation_gone", "")?.tone, "error");
  });

  it("says nothing for anything else, so a link cannot make the page say words of its own", () => {
    assert.equal(flashMessage("", "", ""), null);
    assert.equal(flashMessage("hello world", "", ""), null);
    assert.equal(flashMessage("", "<script>", ""), null);
  });

  it("is not fooled by the names every object has", () => {
    for (const code of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf"]) {
      assert.equal(flashMessage(code, "", "1"), null, code);
      assert.equal(flashMessage("", code, ""), null, code);
    }
  });
});
