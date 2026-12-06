import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import vm from "node:vm";

import { LOCALES } from "./i18n/config.ts";

/** The files that make the site an app (public/): read as text, as a browser would be sent them. */
const file = (name: string) => readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");

/** Runs public/offline.js against a minimal page, and says what it did to it. */
function runOffline({ cookie = "", languages = ["en-US"] }: { cookie?: string; languages?: string[] }) {
  const elements: Record<string, { textContent: string; addEventListener: (type: string, listener: () => void) => void }> = {};
  for (const id of ["title", "text", "retry"]) elements[id] = { textContent: "", addEventListener: () => undefined };
  const documentElement = { lang: "", dir: "" };
  const sandbox = {
    document: { cookie, documentElement, getElementById: (id: string) => elements[id] },
    navigator: { languages, language: languages[0] },
    window: { location: { reload: () => undefined } },
  };
  vm.runInNewContext(file("offline.js"), sandbox);
  return { lang: documentElement.lang, dir: documentElement.dir, title: elements.title.textContent, text: elements.text.textContent, retry: elements.retry.textContent };
}

describe("the service worker", () => {
  const worker = file("sw.js");

  it("keeps, at install, files that all exist", () => {
    const list = /const PRECACHE = \[([^\]]*)\]/.exec(worker)?.[1] ?? "";
    const offlineUrl = /const OFFLINE_URL = "([^"]+)"/.exec(worker)?.[1] ?? "";
    const paths = list
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean)
      .map((item) => (item === "OFFLINE_URL" ? offlineUrl : item.replaceAll('"', "")));
    assert.ok(paths.includes("/offline.html") && paths.length >= 3, list);
    for (const path of paths) assert.ok(existsSync(new URL(`../public${path}`, import.meta.url)), `${path} is kept at install but is not in public/`);
  });

  it("only ever touches a GET from this site, and keeps no page", () => {
    assert.match(worker, /request\.method !== "GET"\) return/);
    assert.match(worker, /url\.origin !== self\.location\.origin\) return/);
    // The only things it stores come from these two functions: the install's files, and the build's static files.
    const stores = [...worker.matchAll(/cache\.put\(/g)].length;
    assert.equal(stores, 1, "one place stores a response");
    assert.match(worker, /startsWith\("\/_next\/static\/"\)/);
    assert.doesNotMatch(worker.replace(/\/\*[\s\S]*?\*\//g, ""), /\/api\//);
  });

  it("drops the caches of an earlier version", () => {
    assert.match(worker, /const VERSION = "v\d+"/);
    assert.match(worker, /caches\.delete\(name\)/);
  });
});

describe("the offline page", () => {
  const page = file("offline.html");

  it("has no inline script or style, which the site's policy would block, and links its own files", () => {
    assert.doesNotMatch(page, /<style|\sstyle=|<script(?![^>]*\ssrc=)/);
    assert.match(page, /href="\/offline\.css"/);
    assert.match(page, /src="\/offline\.js"/);
  });

  it("works without its script: English words are in the HTML", () => {
    assert.match(page, /id="title">You are offline</);
    assert.match(page, /id="retry"/);
  });

  it("speaks every language of the site, and only those", () => {
    const script = file("offline.js");
    const codes = [...script.matchAll(/^\s{4}([a-z]{2}): \{ title:/gm)].map((match) => match[1]);
    assert.deepEqual([...codes].sort(), [...LOCALES].sort());
    for (const code of LOCALES) {
      const said = runOffline({ cookie: `quotes_locale=${code}` });
      assert.equal(said.lang, code);
      assert.ok(said.title && said.text && said.retry, code);
      assert.equal(said.dir, code === "ar" ? "rtl" : "ltr", code);
    }
    const all = new Set(LOCALES.map((code) => runOffline({ cookie: `quotes_locale=${code}` }).title));
    assert.equal(all.size, LOCALES.length, "no two languages share a title");
  });

  it("uses the language the visitor chose on the site first, then the browser's, then English", () => {
    assert.equal(runOffline({ cookie: "other=1; quotes_locale=de; x=2", languages: ["fr-FR"] }).lang, "de", "the cookie wins");
    assert.equal(runOffline({ languages: ["pt-BR", "en"] }).lang, "pt", "then the browser's first known language");
    assert.equal(runOffline({ languages: ["sv-SE", "it-IT"] }).lang, "it", "an unknown one is skipped");
    assert.equal(runOffline({ languages: ["sv-SE"] }).lang, "en", "else English");
    assert.equal(runOffline({ cookie: "quotes_locale=xx", languages: ["es"] }).lang, "es", "a cookie that names no language is ignored");
    assert.equal(runOffline({ cookie: "quotes_locale=constructor", languages: ["fr"] }).lang, "fr", "and so is a name that only the language of objects has");
  });
});
