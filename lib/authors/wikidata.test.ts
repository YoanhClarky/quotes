import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  datesAgree,
  displayCredit,
  isDeceased,
  isSafeCommonsFileName,
  licenseVerdict,
  normalizeName,
  parseOurYears,
  pickCandidate,
  pictureKind,
  pictureSize,
  plainCredit,
  secureLicenceUrl,
  wikidataYear,
  type Candidate,
} from "./wikidata.ts";

function person(overrides: Partial<Candidate> & { id: string }): Candidate {
  return { label: "Someone", description: "", human: true, born: null, died: null, sitelinks: 10, enwiki: null, matchedOn: "label", ...overrides };
}
const date = (year: number, precision = 9) => ({ year, precision });

describe("reading the years the catalogue writes", () => {
  it("reads plain ranges with either kind of dash", () => {
    assert.deepEqual(pick(parseOurYears("1775 to 1817")), { born: 1775, died: 1817, living: false });
    assert.deepEqual(pick(parseOurYears("1912–1987")), { born: 1912, died: 1987, living: false });
    assert.deepEqual(pick(parseOurYears("121–180")), { born: 121, died: 180, living: false });
  });

  it("reads BC and AD, and a BC marker at the end that covers both years", () => {
    assert.deepEqual(pick(parseOurYears("c. 4 BC to AD 65")), { born: -4, died: 65, living: false });
    assert.deepEqual(pick(parseOurYears("c. 1507 to 1458 BC")), { born: -1507, died: -1458, living: false });
    assert.deepEqual(pick(parseOurYears("551 to 479 BC")), { born: -551, died: -479, living: false });
    assert.deepEqual(pick(parseOurYears("428–348 BCE")), { born: -428, died: -348, living: false });
    assert.deepEqual(pick(parseOurYears("4 BCE–30 CE")), { born: -4, died: 30, living: false });
  });

  it("knows who is alive, and what has no usable date", () => {
    assert.equal(parseOurYears("1934 to present").living, true);
    assert.equal(parseOurYears("1934–present").living, true);
    for (const none of ["Dates not recorded", "Fictional character", "Mythological figure", ""]) {
      assert.equal(parseOurYears(none).known, false, none);
    }
  });

  it("reads a century as a span of years", () => {
    assert.deepEqual(parseOurYears("6th century BCE").century, { from: -600, to: -501 });
    assert.deepEqual(parseOurYears("3rd century").century, { from: 201, to: 300 });
  });

  it("marks approximate dates", () => {
    assert.equal(parseOurYears("c. 1818 to 1895").circa, true);
    assert.equal(parseOurYears("1818 to 1895").circa, false);
  });
});

function pick(years: ReturnType<typeof parseOurYears>) {
  return { born: years.born, died: years.died, living: years.living };
}

describe("Wikidata dates", () => {
  it("reads the year, with the sign for BC", () => {
    assert.equal(wikidataYear("+1775-12-16T00:00:00Z"), 1775);
    assert.equal(wikidataYear("-0004-00-00T00:00:00Z"), -4);
    assert.equal(wikidataYear("nonsense"), null);
  });
});

describe("do the years agree", () => {
  const austen = parseOurYears("1775 to 1817");
  it("agrees on the same years and refuses a different person", () => {
    assert.equal(datesAgree(austen, person({ id: "Q1", born: date(1775), died: date(1817) })), "agree");
    assert.equal(datesAgree(austen, person({ id: "Q2", born: date(1775), died: date(1850) })), "disagree");
  });

  it("allows a year of slack, not more, on exact dates", () => {
    assert.equal(datesAgree(austen, person({ id: "Q1", born: date(1776), died: date(1817) })), "agree");
    assert.equal(datesAgree(austen, person({ id: "Q1", born: date(1778), died: date(1817) })), "disagree");
  });

  it("allows more slack for approximate and ancient dates, and vague Wikidata precision", () => {
    assert.equal(datesAgree(parseOurYears("c. 1818 to 1895"), person({ id: "Q1", born: date(1817), died: date(1895) })), "agree");
    assert.equal(datesAgree(parseOurYears("c. 4 BC to AD 65"), person({ id: "Q1", born: date(-1), died: date(65) })), "agree");
    assert.equal(datesAgree(austen, person({ id: "Q1", born: date(1770, 8), died: date(1817) })), "agree");
  });

  it("says unknown when there is nothing to compare, and disagrees about a living person who died", () => {
    assert.equal(datesAgree(austen, person({ id: "Q1" })), "unknown");
    assert.equal(datesAgree(parseOurYears("Dates not recorded"), person({ id: "Q1", born: date(1800) })), "unknown");
    assert.equal(datesAgree(parseOurYears("1934 to present"), person({ id: "Q1", born: date(1934), died: date(2020) })), "disagree");
  });

  it("checks a century against the years of the person", () => {
    const laozi = parseOurYears("6th century BCE");
    assert.equal(datesAgree(laozi, person({ id: "Q1", born: date(-571), died: date(-500) })), "agree");
    assert.equal(datesAgree(laozi, person({ id: "Q2", born: date(1500) })), "disagree");
  });
});

describe("choosing the person", () => {
  it("takes the one whose years agree, not the other person with the same name", () => {
    const younger = person({ id: "Q1", label: "Seneca", born: date(-4), died: date(65), sitelinks: 150 });
    const elder = person({ id: "Q2", label: "Seneca", born: date(-54), died: date(39), sitelinks: 90 });
    const result = pickCandidate(parseOurYears("c. 4 BC to AD 65"), "Seneca", [elder, younger]);
    assert.equal(result.status, "matched");
    assert.equal(result.pick?.id, "Q1");
    assert.deepEqual(result.alternatives.map((other) => other.id), ["Q2"]);
  });

  it("never takes something that is not a human", () => {
    const place = person({ id: "Q1", label: "Jane Austen", human: false, born: date(1775), died: date(1817) });
    assert.equal(pickCandidate(parseOurYears("1775 to 1817"), "Jane Austen", [place]).status, "doubtful");
  });

  it("is doubtful, and picks nobody, when we have years and nobody agrees", () => {
    const other = person({ id: "Q1", label: "John Locke", born: date(1900), died: date(1950) });
    const result = pickCandidate(parseOurYears("1632 to 1704"), "John Locke", [other]);
    assert.equal(result.status, "doubtful");
    assert.equal(result.pick, null);
  });

  it("flags several agreeing people as ambiguous and takes the one named like ours, then the best known", () => {
    const a = person({ id: "Q1", label: "Jon Smith", born: date(1800), died: date(1870), sitelinks: 50 });
    const b = person({ id: "Q2", label: "John Smith", born: date(1800), died: date(1870), sitelinks: 5 });
    const result = pickCandidate(parseOurYears("1800 to 1870"), "John Smith", [a, b]);
    assert.equal(result.status, "ambiguous");
    assert.equal(result.pick?.id, "Q2");
  });

  it("without years of ours, takes the best known person with exactly the name, and says it is unverified", () => {
    const twain = person({ id: "Q1", label: "Mark Twain", sitelinks: 200, born: date(1835), died: date(1910) });
    const other = person({ id: "Q2", label: "Mark Twain (musician)", sitelinks: 3 });
    const result = pickCandidate(parseOurYears("Dates not recorded"), "Mark Twain", [other, twain]);
    assert.equal(result.status, "unverified");
    assert.equal(result.pick?.id, "Q1");
  });

  it("matches names without accents or case", () => {
    assert.equal(normalizeName("Séneca"), normalizeName("seneca"));
    assert.equal(normalizeName("Jean-Jacques  Rousseau"), "jean jacques rousseau");
  });
});

describe("only deceased people", () => {
  it("refuses a person the catalogue says is alive, whatever Wikidata says", () => {
    assert.equal(isDeceased(parseOurYears("1934 to present"), person({ id: "Q1", died: date(2020) })), false);
  });
  it("accepts a death date on Wikidata, or years of ours that end", () => {
    assert.equal(isDeceased(parseOurYears("Dates not recorded"), person({ id: "Q1", died: date(1910) })), true);
    assert.equal(isDeceased(parseOurYears("6th century BCE"), person({ id: "Q1" })), true);
    assert.equal(isDeceased(parseOurYears("551 to 479 BC"), person({ id: "Q1" })), true);
  });
  it("refuses when nothing says the person died", () => {
    assert.equal(isDeceased(parseOurYears("Dates not recorded"), person({ id: "Q1" })), false);
  });
});

describe("which pictures can be shown", () => {
  const meta = (License: string, LicenseShortName = License, extra: Record<string, string> = {}) => ({
    License: { value: License },
    LicenseShortName: { value: LicenseShortName },
    ...Object.fromEntries(Object.entries(extra).map(([key, value]) => [key, { value }])),
  });

  it("accepts public domain and CC0 without an attribution duty", () => {
    for (const code of ["pd", "pd-old-100", "pd-art", "cc0", "cc-zero", "pdm-owner"]) {
      const verdict = licenseVerdict(meta(code, "Public domain"));
      assert.equal(verdict.ok, true, code);
      assert.equal(verdict.kind, "public-domain", code);
      assert.equal(verdict.attribution, false, code);
    }
  });

  it("accepts CC BY and CC BY-SA, which ask for the author to be named", () => {
    const by = licenseVerdict(meta("cc-by-3.0", "CC BY 3.0", { LicenseUrl: "https://creativecommons.org/licenses/by/3.0" }));
    assert.deepEqual([by.ok, by.kind, by.attribution, by.url], [true, "cc-by", true, "https://creativecommons.org/licenses/by/3.0"]);
    const sa = licenseVerdict(meta("cc-by-sa-4.0", "CC BY-SA 4.0"));
    assert.deepEqual([sa.ok, sa.kind, sa.attribution], [true, "cc-by-sa", true]);
    assert.equal(licenseVerdict(meta("cc-by-sa-3.0-migrated", "CC BY-SA 3.0")).ok, true);
  });

  it("links to the https address of a Creative Commons page, whatever Commons wrote", () => {
    assert.equal(licenseVerdict(meta("cc-by-sa-3.0", "CC BY-SA 3.0", { LicenseUrl: "http://creativecommons.org/licenses/by-sa/3.0/" })).url, "https://creativecommons.org/licenses/by-sa/3.0/");
    assert.equal(licenseVerdict(meta("cc0", "CC0", { LicenseUrl: "http://creativecommons.org/publicdomain/zero/1.0/deed.en" })).url, "https://creativecommons.org/publicdomain/zero/1.0/deed.en");
    assert.equal(licenseVerdict(meta("pd", "Public domain")).url, null);
    assert.equal(secureLicenceUrl(""), null);
    assert.equal(secureLicenceUrl("http://creativecommons.org/licenses/by/2.5/"), "https://creativecommons.org/licenses/by/2.5/");
    assert.equal(secureLicenceUrl("http://example.org/licence"), "http://example.org/licence");
  });

  it("refuses non-commercial, no-derivatives, GFDL alone, non-free and unknown licences", () => {
    for (const code of ["cc-by-nc-4.0", "cc-by-nd-3.0", "cc-by-nc-sa-2.0", "gfdl", "fair use", "attribution", "copyrighted"]) {
      assert.equal(licenseVerdict(meta(code)).ok, false, code);
    }
    assert.equal(licenseVerdict(meta("pd", "Public domain", { NonFree: "true" })).ok, false);
    assert.equal(licenseVerdict(undefined).ok, false);
    assert.equal(licenseVerdict({}).ok, false);
    assert.match(licenseVerdict(meta("cc-by-nc-4.0", "CC BY-NC 4.0")).reason ?? "", /not accepted/);
  });
});

describe("the credit of a file", () => {
  it("drops tags, decodes entities and collapses spaces", () => {
    assert.equal(plainCredit('<a href="//x.org/u">Jane  &amp; Co</a><br />(1810) &#169; &#xA9;'), "Jane & Co (1810) © ©");
  });
  it("keeps one copy of a name Commons wrote twice in a row", () => {
    assert.equal(plainCredit("<span>Unknown author</span><span>Unknown author</span>"), "Unknown author");
    assert.equal(plainCredit("Calidius"), "Calidius");
    assert.equal(plainCredit("abab"), "ab");
  });
  it("is null when nothing is left, and is cut when too long", () => {
    assert.equal(plainCredit("<span> </span>"), null);
    assert.equal(plainCredit("x".repeat(400))?.length, 160);
  });
  it("keeps an unknown entity as it is, and ignores an impossible code point", () => {
    assert.equal(plainCredit("a &madeup; b"), "a &madeup; b");
    assert.equal(plainCredit("a &#99999999; b"), "a b");
  });
});

describe("what comes back from Commons", () => {
  it("accepts plain file names and refuses paths and control characters", () => {
    assert.equal(isSafeCommonsFileName("Portrait de Dante.jpg"), true);
    assert.equal(isSafeCommonsFileName("../etc/passwd"), false);
    assert.equal(isSafeCommonsFileName("a\\b.jpg"), false);
    assert.equal(isSafeCommonsFileName("a\nb.jpg"), false);
    assert.equal(isSafeCommonsFileName(""), false);
    assert.equal(isSafeCommonsFileName(".."), false);
  });

  it("recognises JPEG and PNG by their first bytes and nothing else", () => {
    assert.equal(pictureKind(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])), "jpg");
    assert.equal(pictureKind(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "png");
    assert.equal(pictureKind(new TextEncoder().encode("<svg xmlns=...>")), null);
    assert.equal(pictureKind(new TextEncoder().encode("GIF89a")), null);
    assert.equal(pictureKind(new Uint8Array()), null);
  });
  it("reads the size of a PNG from its header", () => {
    const png = new Uint8Array(33);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    new DataView(png.buffer).setUint32(16, 500);
    new DataView(png.buffer).setUint32(20, 645);
    assert.deepEqual(pictureSize(png), { width: 500, height: 645 });
  });

  it("reads the size of a JPEG past other segments, and gives null when there is none", () => {
    const jpeg = Uint8Array.from([
      0xff, 0xd8, // start of image
      0xff, 0xe0, 0x00, 0x05, 1, 2, 3, // a segment to skip (length 5 counts its own 2 bytes)
      0xff, 0xc0, 0x00, 0x0b, 8, 0x02, 0x85, 0x01, 0xf4, 3, 0, // frame header: height 645, width 500
    ]);
    assert.deepEqual(pictureSize(jpeg), { width: 500, height: 645 });
    assert.equal(pictureSize(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 2])), null);
    assert.equal(pictureSize(new TextEncoder().encode("not a picture at all")), null);
    assert.equal(pictureSize(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), null);
  });

  it("shows no credit under a public domain picture unless it is short and clean", () => {
    assert.deepEqual(displayCredit("Cassandra Austen", "public-domain"), { credit: "Cassandra Austen", usable: true });
    assert.deepEqual(displayCredit("Unknown authorUnknown author", "public-domain"), { credit: null, usable: true });
    assert.deepEqual(displayCredit("see https://example.org/x.jpg", "public-domain"), { credit: null, usable: true });
    assert.deepEqual(displayCredit("x".repeat(71), "public-domain"), { credit: null, usable: true });
    assert.deepEqual(displayCredit("a copy of the painting[réf. nécessaire]", "public-domain"), { credit: null, usable: true });
  });

  it("keeps the name a licence asks for, and refuses a credit that cannot be printed", () => {
    assert.deepEqual(displayCredit("Marie-Lan Nguyen (2011)", "cc-by"), { credit: "Marie-Lan Nguyen (2011)", usable: true });
    assert.deepEqual(displayCredit("Bundesarchiv, Bild 183 / UnknownUnknown / CC-BY-SA 3.0", "cc-by-sa"), { credit: "Bundesarchiv, Bild 183", usable: true });
    assert.deepEqual(displayCredit("I, Calidius", "cc-by-sa"), { credit: "Calidius", usable: true });
    assert.deepEqual(displayCredit("Unknown author; Restored by Yann Forget", "public-domain"), { credit: "Restored by Yann Forget", usable: true });
    assert.deepEqual(displayCredit("James E. Purdy / Adam Cuerden", "cc-by"), { credit: "James E. Purdy, Adam Cuerden", usable: true });
    assert.deepEqual(displayCredit("Unknown / CC BY 4.0", "cc-by"), { credit: null, usable: false });
    assert.deepEqual(displayCredit("https://wellcomeimages.org/x Gallery", "cc-by"), { credit: null, usable: false });
    assert.deepEqual(displayCredit(null, "cc-by-sa"), { credit: null, usable: false });
    assert.deepEqual(displayCredit("Unknown", "cc-by"), { credit: null, usable: false });
  });
});
