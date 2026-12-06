import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { FormError, parseAuthorForm, parseQuoteForm, parseThemeForm } from "./forms.ts";

function form(values: Record<string, string>) {
  return { get: (name: string) => (name in values ? values[name] : null) };
}

function problems(run: () => unknown): Record<string, string> {
  try {
    run();
  } catch (error) {
    if (error instanceof FormError) return error.fields;
    throw error;
  }
  assert.fail("expected a FormError");
}

const quote = { text: "  Know thyself.  ", language: "en", author: "socrates", theme: "wisdom", status: "draft" };

describe("parseQuoteForm", () => {
  it("reads a quote and trims what was typed", () => {
    const parsed = parseQuoteForm(form({ ...quote, translation_fr: " Connais-toi toi-même. ", source_title_en: "Phaedrus", source_reference: "p. 4", added_at: "2024-12-03" }));
    assert.deepEqual(parsed, {
      text: "Know thyself.",
      language: "en",
      author: "socrates",
      theme: "wisdom",
      translations: { fr: "Connais-toi toi-même." },
      source: { title: { en: "Phaedrus" }, reference: "p. 4" },
      addedAt: "2024-12-03",
      status: "draft",
    });
  });

  it("leaves out empty translations, no source and no date", () => {
    const parsed = parseQuoteForm(form({ ...quote, translation_fr: "  ", source_title_en: "", added_at: "" }));
    assert.deepEqual(parsed.translations, {});
    assert.equal(parsed.source, null);
    assert.equal(parsed.addedAt, null);
  });

  it("accepts a language written as a name", () => {
    assert.equal(parseQuoteForm(form({ ...quote, language: "Français" })).language, "fr");
  });

  it("says what is wrong, field by field", () => {
    const fields = problems(() => parseQuoteForm(form({ text: "", language: "e1", author: "", theme: "", status: "nope", added_at: "2025-02-30" })));
    assert.deepEqual(Object.keys(fields).sort(), ["added_at", "author", "language", "status", "text", "theme"]);
  });

  it("refuses a quote that is too long, and a reference without a title", () => {
    assert.match(problems(() => parseQuoteForm(form({ ...quote, text: "x".repeat(10_001) }))).text, /10000/);
    assert.match(problems(() => parseQuoteForm(form({ ...quote, source_reference: "p. 4" }))).source_title_en, /titre/);
    assert.match(problems(() => parseQuoteForm(form({ ...quote, source_title_fr: "Phèdre" }))).source_title_en, /anglais/);
  });

  it("refuses a text or a translation whose accents were lost, and says how to mend it", () => {
    const fields = problems(() => parseQuoteForm(form({ ...quote, text: "Zum Gl?ck", translation_fr: "C?est la vie", translation_de: "Glück", translation_pt: `n${String.fromCharCode(0xfffd)}o` })));
    assert.deepEqual(Object.keys(fields).sort(), ["text", "translation_fr", "translation_pt"]);
    assert.match(fields.text, /« \?/);
    assert.match(fields.translation_fr, /UTF-8/);
    assert.match(fields.translation_pt, /remplacement/);
  });

  it("does not read fields that are not part of the form", () => {
    const parsed = parseQuoteForm(form({ ...quote, status: "published", is_demo: "true", id: "q_hacked0000" }));
    assert.equal(Object.hasOwn(parsed, "isDemo"), false);
    assert.equal(Object.hasOwn(parsed, "id"), false);
  });
});

const author = {
  name_en: "Marie Curie",
  name_fr: "Marie Curie",
  years_en: "1867 to 1934",
  description_en: "Physicist and chemist.",
  category: "science",
};

describe("parseAuthorForm", () => {
  it("derives the slug from the English name when it is left empty", () => {
    const parsed = parseAuthorForm(form(author));
    assert.equal(parsed.slug, "marie-curie");
    assert.deepEqual(parsed.name, { en: "Marie Curie", fr: "Marie Curie" });
    assert.equal(parsed.allowHomonym, false);
  });

  it("keeps a slug that was typed, and notes the homonym box", () => {
    const parsed = parseAuthorForm(form({ ...author, slug: "curie", allow_homonym: "on" }));
    assert.equal(parsed.slug, "curie");
    assert.equal(parsed.allowHomonym, true);
  });

  it("asks for the English name, dates and description, and a known category", () => {
    const fields = problems(() => parseAuthorForm(form({ name_fr: "Marie", category: "cooking" })));
    assert.deepEqual(Object.keys(fields).sort(), ["category", "description_en", "name_en", "slug", "years_en"]);
  });

  it("refuses a slug with capitals or spaces", () => {
    assert.match(problems(() => parseAuthorForm(form({ ...author, slug: "Marie Curie" }))).slug, /minuscules/);
  });

  it("asks for a slug when the name has no Latin letters to build one from", () => {
    assert.match(problems(() => parseAuthorForm(form({ ...author, name_en: "孔子" }))).slug, /obligatoire/);
  });
});

describe("parseThemeForm", () => {
  it("defaults the category to general", () => {
    const parsed = parseThemeForm(form({ name_en: "Patience", description_en: "Waiting well." }));
    assert.equal(parsed.slug, "patience");
    assert.equal(parsed.category, "general");
  });

  it("refuses an unknown category", () => {
    assert.match(problems(() => parseThemeForm(form({ name_en: "Patience", description_en: "x", category: "cooking" }))).category, /catégorie/i);
  });
});
