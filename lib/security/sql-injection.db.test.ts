import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { createQuote, getAuthor, getTheme, listAuthors, listQuotes, listThemes, lookup } from "../admin/catalogue.ts";
import { importCsv } from "../admin/csv-import.ts";
import { parseQuoteForm } from "../admin/forms.ts";
import { attemptLogin } from "../admin/login.ts";
import { findAccountByEmail } from "../admin/store.ts";
import { listCollections, listCreations, saveCreation } from "../account/creations.ts";
import { parseDesign, type CreationDesign } from "../account/design.ts";
import { cleanComment, deleteReview, getMyReview, saveReview, setReviewStatus } from "../account/reviews.ts";
import { forgotPassword, login, register, resendVerification, resetPassword, verifyEmail } from "../account/service.ts";
import { createUser, findUserByEmail } from "../account/store.ts";
import { importCatalogue } from "../db/import.ts";
import { createTestSchema, TEST_DATABASE_URL, type TestSchema } from "../db/testing.ts";
import { activitySummary, parsePeriodRequest } from "../visual/activity.ts";

/**
 * Not "the code uses placeholders", which a reader can believe: the classic injections are really sent
 * through every place where a visitor or an administrator can write or search, into a real PostgreSQL,
 * and afterwards the schema, the accounts and the other rows must be exactly as they were, nothing may
 * have run for longer than it should, and what was written must be the text as typed, as data.
 */

const skip = TEST_DATABASE_URL === undefined;
const BS = String.fromCharCode(92);

const PAYLOADS = [
  "'; DROP TABLE users; --",
  "' OR '1'='1",
  '" OR ""="',
  `${BS}'; DELETE FROM quotes; --`,
  "z'); DELETE FROM quotes; --",
  "' UNION SELECT password_hash FROM admin_users --",
  "$$; DROP SCHEMA public CASCADE; $$",
  "$1",
  "%",
  "_",
  BS,
  "100%' OR 1=1 --",
  "'; SELECT pg_sleep(5); --",
  "Robert'); DROP TABLE reviews;--",
  "1; UPDATE admin_users SET password_hash = 'x'",
  "admin'--",
  "x' AND (SELECT count(*) FROM users) > 0 --",
];

const design = (text: string): CreationDesign => ({
  v: 1,
  quoteId: null,
  choice: "original",
  own: { text, author: "Socrates", source: "" },
  elements: { logo: true, quoteMarks: true, author: true, source: true, address: true },
  background: "clay",
  customBackground: "#d61f4b",
  dim: 35,
  customText: false,
  textColour: "#ffffff",
  font: "serif",
  size: 100,
  align: "start",
  format: "square",
});

// Seeds with the two characters a LIKE pattern treats as wildcards, so a search that did not escape them would show it.
const SEEDS = ["100% sure", `snake_case and back${BS}slash`];

describe("SQL injection against PostgreSQL", { skip }, () => {
  let schema: TestSchema;
  let ada = "";
  const db = () => schema.pool;

  const tables = async () => (await db().query("SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() ORDER BY 1")).rows.map((row) => row.table_name as string);
  const count = async (table: string) => Number((await db().query(`SELECT count(*) FROM ${table}`)).rows[0].count);

  before(async () => {
    schema = await createTestSchema(TEST_DATABASE_URL as string);
    await db().query(`INSERT INTO themes (slug, name, description, category) VALUES ('wisdom', '{"en":"Wisdom"}', '{"en":"x"}', 'general')`);
    await db().query(`INSERT INTO authors (slug, name, years, description, category) VALUES ('albert-einstein', '{"en":"Albert Einstein"}', '{"en":"1879 to 1955"}', '{"en":"x"}', 'science')`);
    for (const [index, text] of SEEDS.entries()) {
      await db().query("INSERT INTO quotes (id, original_text, original_language, author_slug, theme_slug, status, content_hash) VALUES ($1, $2, 'en', 'albert-einstein', 'wisdom', 'published', $3)", [
        `q_seed${String(index).padStart(6, "0")}`,
        text,
        String(index).repeat(64),
      ]);
    }
    await db().query("INSERT INTO admin_users (email, password_hash) VALUES ('boss@example.test', 'canary-hash')");
    ada = (await db().query("INSERT INTO users (email, display_name, password_hash, email_verified_at) VALUES ('ada@example.test', 'Ada', 'canary-user-hash', now()) RETURNING id")).rows[0].id;
  });
  after(async () => {
    await schema.drop();
  });

  it("leaves the schema, the accounts and every other row as they were, and stores the payloads as plain text", async () => {
    const tablesBefore = await tables();
    const usersBefore = await count("users");
    const migrationsBefore = await count("schema_migrations");
    const stored = { reviews: [] as string[], titles: [] as string[], collections: [] as string[], users: [] as string[] };
    const slow: string[] = [];

    for (const payload of PAYLOADS) {
      const started = performance.now();
      const trimmed = payload.trim();

      // --- what a visitor writes ---------------------------------------------------------------------------------------
      await saveReview(db(), ada, { rating: 3, comment: trimmed, authorName: trimmed.slice(0, 60), locale: "en" });
      stored.reviews.push((await getMyReview(db(), ada))?.comment ?? "");
      const saved = await saveCreation(db(), ada, { design: design(payload), title: payload, newCollectionName: payload });
      assert.ok(saved.id, payload);
      const collections = await listCollections(db(), ada);
      stored.collections.push(collections.find((collection) => collection.name === trimmed)?.name ?? "");
      stored.titles.push((await db().query("SELECT title FROM creations WHERE id = $1", [saved.id])).rows[0].title);
      // The id of a collection is the one thing a visitor sends as a filter: anything that is not an id is refused before the database.
      assert.deepEqual(await listCreations(db(), ada, { collection: payload, page: 1, pageSize: 10 }), { items: [], total: 0 }, payload);
      assert.equal(await findUserByEmail(db(), payload), null, `signing in with ${payload}`);
      assert.equal(await findAccountByEmail(db(), payload), null, `signing in to the back office with ${payload}`);
      if (trimmed.length >= 3) {
        // An address made of the payload is just an address: it is stored as typed, and found only by itself.
        await createUser(db(), { email: trimmed.toLowerCase(), displayName: trimmed.slice(0, 60), passwordHash: "payload-hash", locale: "en" });
        stored.users.push((await findUserByEmail(db(), trimmed.toLowerCase()))?.email ?? "");
      }

      // --- what an administrator searches and opens -------------------------------------------------------------------
      const found = await listQuotes(db(), { q: payload, page: 1, pageSize: 10 });
      const expected = SEEDS.filter((text) => text.toLowerCase().includes(payload.toLowerCase())).length;
      assert.equal(found.total, expected, `a search for ${payload} finds what contains it, literally: % and _ are not wildcards`);
      assert.deepEqual(await listQuotes(db(), { q: payload, status: payload as never, theme: payload, author: payload, page: 1, pageSize: 10 }), { items: [], total: 0 }, payload);
      assert.deepEqual((await listAuthors(db(), { q: payload, category: payload, page: 1, pageSize: 10 })).total, 0, payload);
      assert.deepEqual((await listThemes(db(), { q: payload, category: payload, page: 1, pageSize: 10 })).total, 0, payload);
      assert.ok(Array.isArray(await lookup(db(), "authors", payload)) && Array.isArray(await lookup(db(), "themes", payload)));
      if (["%", "_", BS].includes(payload)) assert.deepEqual(await lookup(db(), "authors", payload), [], `${payload} is a character, not a wildcard`);
      assert.equal(await getAuthor(db(), payload), null);
      assert.equal(await getTheme(db(), payload), null);
      assert.equal(await setReviewStatus(db(), payload, "published"), "gone");
      assert.equal(await deleteReview(db(), payload), false);
      const summary = await activitySummary(db(), parsePeriodRequest({ period: payload, from: payload, to: payload, by: payload }));
      assert.equal(summary.granularity, "day", "a period nobody can read falls back to the default");

      if (performance.now() - started > 4000) slow.push(payload);
    }

    // --- what a file can carry: the payloads as the text of quotes, through the real CSV import ------------------------
    const csv = ["text,author,theme", ...PAYLOADS.map((payload) => `"${payload.replaceAll('"', '""')}",Albert Einstein,wisdom`)].join("\n");
    const report = await importCsv(db(), csv, { dryRun: false });
    assert.equal(report.written, true, JSON.stringify(report.errors));
    const quotes = (await db().query("SELECT original_text FROM quotes WHERE id NOT LIKE 'q_seed%'")).rows.map((row) => row.original_text as string);
    assert.deepEqual(new Set(quotes), new Set(PAYLOADS.map((payload) => payload.trim())), "every payload was stored, as the text it is");

    // --- and nothing else happened -------------------------------------------------------------------------------------------
    assert.deepEqual(slow, [], "an injected pg_sleep would show here");
    assert.deepEqual(await tables(), tablesBefore, "no table was dropped, added or renamed");
    assert.equal(await count("schema_migrations"), migrationsBefore);
    assert.equal(await count("quotes"), SEEDS.length + PAYLOADS.length, "no quote was deleted, none appeared except the imported ones");
    assert.equal((await db().query("SELECT password_hash FROM admin_users WHERE email = 'boss@example.test'")).rows[0].password_hash, "canary-hash", "the administrator's hash was not read into anything nor changed");
    assert.equal((await db().query("SELECT password_hash FROM users WHERE id = $1", [ada])).rows[0].password_hash, "canary-user-hash");
    assert.equal(await count("admin_users"), 1);
    assert.equal(await count("users"), usersBefore + stored.users.length, "only the accounts that were asked for exist");
    assert.deepEqual(stored.reviews, PAYLOADS.map((payload) => payload.trim()), "each review's comment is the text as typed");
    assert.deepEqual(
      stored.collections.filter(Boolean).length,
      PAYLOADS.filter((payload) => [...payload.trim()].length <= 60).length,
      "each collection name is the text as typed",
    );
    assert.deepEqual(stored.titles, PAYLOADS.map((payload) => payload.replace(/\p{C}/gu, " ").replace(/\s+/g, " ").trim()), "each title is the text as typed");
  });

  it("answers a NUL byte, which no text can hold and PostgreSQL refuses, with a refusal or a clean text on every path, never with an error", async () => {
    const nul = String.fromCharCode(0);
    const text = `a${nul}b`;
    const tablesBefore = await tables();
    const quotesBefore = await count("quotes");
    const deps = { db: db(), send: async () => true };
    const form = (values: Record<string, string>) => ({ get: (name: string) => (name in values ? values[name] : null) });
    const refused = (result: unknown) => (result as { ok?: boolean } | undefined)?.ok !== true;

    // --- people who are not signed in: each entry point answers with its own refusal, none throws ------------------------------
    const address = `a${nul}b@example.test`;
    assert.ok(refused(await login(deps, { email: address, password: "a long enough password", locale: "en" })), "sign-in");
    assert.deepEqual(await register(deps, { email: address, password: "a long enough password!", name: "Ada", locale: "en" }), { ok: false, error: "email" }, "registration");
    await assert.doesNotReject(forgotPassword(deps, { email: address, locale: "en" }), "forgotten password");
    await assert.doesNotReject(resendVerification(deps, { email: address, locale: "en" }), "new code");
    assert.ok(refused(await verifyEmail(deps, { email: address, code: "123456" })), "confirming the address");
    assert.ok(refused(await resetPassword(deps, { email: address, code: "123456", newPassword: "a long enough password!" })), "resetting");
    assert.ok(refused(await attemptLogin(db(), { email: address, password: "a long enough password", code: "" })), "back office sign-in");
    // A name with one in it is a name without it.
    assert.deepEqual(await register(deps, { email: "nul-name@example.test", password: "a long enough password!", name: text, locale: "en" }), { ok: true });
    assert.equal((await db().query("SELECT display_name FROM users WHERE email = 'nul-name@example.test'")).rows[0].display_name, "a b");

    // --- signed-in visitors: what they write is cleaned before it is kept ----------------------------------------------------------
    assert.deepEqual(cleanComment(text), { ok: true, comment: "ab" });
    await saveReview(db(), ada, { rating: 3, comment: "ab", authorName: "Ada", locale: "en" });
    const raw = { ...design("x"), own: { text, author: text, source: text } } as unknown;
    const parsed = parseDesign(raw);
    assert.equal(parsed?.own.text, "ab", "the words of a creation lose it");
    const saved = await saveCreation(db(), ada, { design: raw, title: text, newCollectionName: text });
    assert.equal((await db().query("SELECT design->'own'->>'text' AS text FROM creations WHERE id = $1", [saved.id])).rows[0].text, "ab");
    assert.ok((await listCollections(db(), ada)).some((collection) => collection.name === "a b"));
    assert.deepEqual(await listCreations(db(), ada, { collection: text, page: 1, pageSize: 10 }), { items: [], total: 0 });

    // --- the administrator's forms, searches and filters (the addresses of their pages carry text) -------------------------------
    const input = parseQuoteForm(form({ text, language: "en", author: "albert-einstein", theme: "wisdom", status: "draft", translation_fr: text, source_title_en: text, source_reference: text }));
    assert.equal(input.text, "ab");
    await assert.doesNotReject(createQuote(db(), input), "adding a quote");
    await assert.doesNotReject(listQuotes(db(), { q: text, status: text as never, theme: text, author: text, page: 1, pageSize: 10 }), "quote search and filters");
    await assert.doesNotReject(listAuthors(db(), { q: text, category: text, page: 1, pageSize: 10 }), "author search");
    await assert.doesNotReject(listThemes(db(), { q: text, category: text, page: 1, pageSize: 10 }), "theme search");
    await assert.doesNotReject(lookup(db(), "authors", text), "the pickers");

    // --- files: refused, with words that say what is wrong ---------------------------------------------------------------------------
    const csv = await importCsv(db(), `text,author,theme\n"${text}",Albert Einstein,wisdom\n"Fine one",Albert Einstein,wisdom`, { dryRun: false });
    assert.equal(csv.written, false);
    assert.match(csv.errors[0].message, /caractère de contrôle.*UTF-8/);
    await assert.rejects(importCatalogue(db(), { version: 1, themes: [], authors: [], quotes: [{ text, language: "en", author: "albert-einstein", theme: "wisdom" }] }), /control character/);

    // --- nothing ran: no table changed, and only the one quote that was asked for was added ---------------------------------------
    assert.deepEqual(await tables(), tablesBefore);
    assert.equal(await count("quotes"), quotesBefore + 1);
    assert.equal(await count("admin_users"), 1);
  });
});
