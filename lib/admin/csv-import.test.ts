import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  buildReferenceIndex,
  canonicalColumn,
  detectKind,
  editDistance,
  nameKey,
  normalizeHeader,
  resolveReference,
  slugify,
  suggest,
} from "./csv-import.ts";

describe("nameKey", () => {
  it("ignores case, accents, punctuation and spacing", () => {
    assert.equal(nameKey("  Léon   TOLSTOÏ! "), "leon tolstoi");
    assert.equal(nameKey("Jean-Paul Sartre"), "jean paul sartre");
    assert.equal(nameKey("O'Brien"), "o brien");
  });

  it("keeps letters of other scripts", () => {
    assert.equal(nameKey("孔子"), "孔子");
    assert.equal(nameKey("ابن سينا"), "ابن سينا");
  });
});

describe("slugify", () => {
  it("makes a readable slug", () => {
    assert.equal(slugify("Léo Tolstoï"), "leo-tolstoi");
    assert.equal(slugify("  Marcus Aurelius (Emperor) "), "marcus-aurelius-emperor");
  });

  it("is empty when there is nothing Latin to build on", () => {
    assert.equal(slugify("孔子"), "");
  });

  it("stays within 60 characters and does not end on a hyphen", () => {
    const slug = slugify("a".repeat(30) + " " + "b".repeat(30) + " " + "c".repeat(30));
    assert.ok(slug.length <= 60);
    assert.ok(!slug.endsWith("-"));
    // The second word would make 61 characters, so the slug stops at the end of the first.
    assert.equal(slug, "a".repeat(30));
    assert.equal(slugify("a".repeat(30) + " " + "b".repeat(20) + " " + "c".repeat(30)), "a".repeat(30) + "-" + "b".repeat(20));
  });
});

describe("column names", () => {
  it("normalises headers", () => {
    assert.equal(normalizeHeader(" Thème "), "theme");
    assert.equal(normalizeHeader("Translation FR"), "translation_fr");
    assert.equal(normalizeHeader("Titre-Source"), "titre_source");
  });

  it("understands English and French names for the same column", () => {
    for (const name of ["text", "Texte", "Citation", "quote"]) assert.equal(canonicalColumn(name), "text", name);
    for (const name of ["author", "Auteur"]) assert.equal(canonicalColumn(name), "author", name);
    for (const name of ["theme", "Thème", "sujet"]) assert.equal(canonicalColumn(name), "theme", name);
    for (const name of ["language", "Langue"]) assert.equal(canonicalColumn(name), "language", name);
    for (const name of ["status", "Statut"]) assert.equal(canonicalColumn(name), "status", name);
    assert.equal(canonicalColumn("Date"), "added_at");
    assert.equal(canonicalColumn("source"), "source_title_en");
    assert.equal(canonicalColumn("Référence"), "source_reference");
  });

  it("understands one column per site language for translations and localized names", () => {
    assert.equal(canonicalColumn("translation_fr"), "translation_fr");
    assert.equal(canonicalColumn("Traduction ES"), "translation_es");
    assert.equal(canonicalColumn("text_zh"), "translation_zh");
    assert.equal(canonicalColumn("name_ar"), "name_ar");
    assert.equal(canonicalColumn("nom_fr"), "name_fr");
    assert.equal(canonicalColumn("years_de"), "years_de");
    assert.equal(canonicalColumn("description_it"), "description_it");
    assert.equal(canonicalColumn("source_title_pt"), "source_title_pt");
  });

  it("returns null for a column it does not know, and for a language the site does not have", () => {
    assert.equal(canonicalColumn("notes"), null);
    assert.equal(canonicalColumn("translation_xx"), null);
    assert.equal(canonicalColumn("autor"), null);
  });

  it("detects what a file holds from its columns", () => {
    assert.equal(detectKind(new Set(["text", "author", "theme"])), "quotes");
    assert.equal(detectKind(new Set(["name_en", "years_en", "description_en", "category"])), "authors");
    assert.equal(detectKind(new Set(["name_en", "description_en", "category"])), "themes");
    assert.equal(detectKind(new Set(["name_en", "description_en"])), "themes");
    assert.equal(detectKind(new Set(["foo"])), null);
  });
});

describe("resolving authors and themes", () => {
  const index = buildReferenceIndex([
    { slug: "albert-einstein", label: "Albert Einstein", names: ["Albert Einstein", "艾伯特·爱因斯坦"] },
    { slug: "leo-tolstoy", label: "Leo Tolstoy", names: ["Leo Tolstoy", "Léon Tolstoï", "Лев Толстой"] },
    { slug: "john-smith", label: "John Smith", names: ["John Smith"] },
    { slug: "john-smith-poet", label: "John Smith", names: ["John Smith"] },
  ]);

  it("takes a value as a slug first", () => {
    assert.deepEqual(resolveReference("albert-einstein", index), { ok: true, slug: "albert-einstein" });
  });

  it("finds a name in any language, ignoring case and accents", () => {
    assert.deepEqual(resolveReference("ALBERT einstein", index), { ok: true, slug: "albert-einstein" });
    assert.deepEqual(resolveReference("leon tolstoi", index), { ok: true, slug: "leo-tolstoy" });
    assert.deepEqual(resolveReference("Лев Толстой", index), { ok: true, slug: "leo-tolstoy" });
    assert.deepEqual(resolveReference("艾伯特·爱因斯坦", index), { ok: true, slug: "albert-einstein" });
  });

  it("takes the record whose slug is exactly the name's slug when several share a name, and says which others there are", () => {
    assert.deepEqual(resolveReference("John Smith", index), { ok: true, slug: "john-smith", alsoNamed: ["john-smith-poet"] });
    assert.deepEqual(resolveReference("JOHN smith", index), { ok: true, slug: "john-smith", alsoNamed: ["john-smith-poet"] });
    assert.deepEqual(resolveReference("john-smith-poet", index), { ok: true, slug: "john-smith-poet" });
  });

  it("does not guess between records that share a name when none has the name's own slug", () => {
    const shared = buildReferenceIndex([
      { slug: "kim-lee-poet", label: "Kim Lee", names: ["Kim Lee"] },
      { slug: "kim-lee-singer", label: "Kim Lee", names: ["Kim Lee"] },
      { slug: "goku", label: "Son Goku", names: ["孙悟空"] },
      { slug: "sun-wukong", label: "Sun Wukong", names: ["孙悟空"] },
    ]);
    assert.deepEqual(resolveReference("Kim Lee", shared), { ok: false, reason: "ambiguous", slugs: ["kim-lee-poet", "kim-lee-singer"] });
    // A name with no Latin letters has no slug of its own to fall back on.
    assert.deepEqual(resolveReference("孙悟空", shared), { ok: false, reason: "ambiguous", slugs: ["goku", "sun-wukong"] });
  });

  it("reports an unknown name", () => {
    assert.deepEqual(resolveReference("Nobody Atall", index), { ok: false, reason: "unknown" });
  });

  it("suggests close names for a typo or a missing accent", () => {
    assert.deepEqual(suggest("Albert Einstien", index), ["Albert Einstein (albert-einstein)"]);
    assert.deepEqual(suggest("Leo Tolstoi", index), ["Leo Tolstoy (leo-tolstoy)"]);
    assert.deepEqual(suggest("Tolstoy", index), ["Leo Tolstoy (leo-tolstoy)"]);
    assert.deepEqual(suggest("Zzzzzzzz", index), []);
    assert.deepEqual(suggest("ab", index), []);
  });
});

describe("editDistance", () => {
  it("counts insertions, deletions and substitutions", () => {
    assert.equal(editDistance("kitten", "sitting", 5), 3);
    assert.equal(editDistance("same", "same", 3), 0);
    assert.equal(editDistance("", "abc", 5), 3);
  });

  it("gives up early past the limit", () => {
    assert.equal(editDistance("abcdefgh", "zzzzzzzz", 2), 3);
    assert.equal(editDistance("a", "abcdefgh", 2), 3);
  });
});
