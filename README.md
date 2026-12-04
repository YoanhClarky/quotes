# Quotes

An international quotes platform at https://quotes.codigone.com, part of the Codigone family of sites. Visitors will discover quotes from around the world and turn them into images for social networks.

**This is the foundation, not the finished product.** What exists today: a home page and a **visual creator** in 8 languages, a PostgreSQL-backed quotes/authors/themes catalogue with import tooling, anti-abuse protection, technical SEO and optional Google Analytics. Search and legal pages are still pending.

| | |
| --- | --- |
| Languages | English (reference, default), French, Spanish, Portuguese, German, Italian, Arabic (right to left), Simplified Chinese |
| Stack | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4 |
| Persistence | PostgreSQL when `DATABASE_URL` is set; otherwise the local demo repository |
| Admin | Local-only JSON import UI at `/admin` in development. It is intentionally unavailable in production until authentication is implemented. |
| Rendering | Every page is rendered on request (a per-request CSP nonce needs it, see below) |

## Getting started

```bash
npm install
npm run dev        # http://localhost:3000, redirects / to the visitor's language
```

| Script | Purpose |
| --- | --- |
| `npm run build` / `npm start` | Production build and server |
| `npm test` | Unit tests (Node's built-in runner, Node 22.18+ or 24) |
| `npm run typecheck` | `next typegen` then `tsc --noEmit` |
| `npm run lint` | ESLint |

Copy `.env.example` to `.env.local` for the optional settings. Nothing is required: the defaults work.

## URLs

Every language has its own prefix, English included: `/en`, `/fr`, `/es`, `/pt`, `/de`, `/it`, `/ar`, `/zh`.

`/` is not a page. It answers a 307 to the visitor's language: the one they chose by hand (cookie `quotes_locale`), else the best match of their browser's `Accept-Language`, else English. A link to `/en` is never redirected, so a visitor can always choose English whatever their browser says. The language links are real `<a href>`, so they work without JavaScript and crawlers follow them; the click only adds the cookie.

An unknown address answers a real 404 (not 200), in the page's language (the visitor's when the address names none), with the site's header and footer.

## Internationalization

- **One dictionary per language** in `lib/i18n/messages/`. `en.ts` is the reference and defines the `Messages` type; every other language is typed `Messages`, so a missing or extra key is a compile error. No interface text lives in a component.
- Dictionaries are loaded on the server only and handed to the few client components as plain strings: no dictionary is ever sent to the browser.
- `lib/i18n/messages.test.ts` also checks that placeholders (`{date}`) match English, that nothing is left in English by accident, that titles and descriptions fit a search result, and that French keeps its typography.
- **Right to left**: `<html dir="rtl">` for Arabic, and layout written with logical properties (`ms-`, `pe-`, `border-s`, `end-0`), so the whole page mirrors. A quote's original text keeps its own direction (`dir="ltr"` for Latin inside the Arabic page).
- **Typography by language**: quotation marks (`“ ”`, `« »`, `„ “`), no-break spaces before `: ; ? !` in French, dates and numerals from `Intl`, no letter-spacing for Arabic and Chinese (it breaks the joins).
- **Language names** (the "Original, Latin" label) come from `Intl.DisplayNames`, falling back to English, never to a bare code.

**Adding a language:** add its code and an entry to `lib/i18n/config.ts`, a `messages/<code>.ts` file, and one line in `lib/i18n/messages.ts`. Add its translation to each quote in `lib/quotes/data.ts`. The tests tell you what is missing.

> **The translations were written for this foundation and have not been reviewed by native speakers.** Have each language read before the site opens to the public. The demo quote translations are not from a published edition either (see `lib/quotes/data.ts`).

## Quotes

`lib/quotes/types.ts` holds the shape the future library will have: original text, author (an `Author`: a readable slug, name, years and one sentence, each in the site's languages), topic, original language, translations, source, date added, publication status, and a `demo` flag. Ids are random and opaque (`q_4h8w2nzk6e`), never a counter, so they cannot be enumerated.

There are exactly two quotes, both ancient and well attributed (Seneca, Confucius), flagged `isDemo`. They are shown with a "Demo content" label, kept out of structured data, and marked `data-nosnippet` so search engines do not quote them.

**PostgreSQL:** set `DATABASE_URL`, then run `npm run db:migrate`. The app uses PostgreSQL automatically when configured and retains the local demo data otherwise. The schema is in `db/migrations/`; it stores themes, categories, authors, translations and quotes with foreign-key relations.

**Import format:** `npm run db:import -- path/to/catalogue.json` imports from the command line. In development, `/admin` offers the same import from a JSON file. The document must have `version: 1` and `themes`, `authors`, `quotes` arrays. Every localized field is an object keyed by supported locale (`en` is required as the fallback). Theme category is optional and defaults to `general`; supported theme categories are listed in `lib/quotes/types.ts`. Quotes refer to authors and themes by slug. Supported author categories are listed in `AUTHOR_CATEGORIES` in `lib/quotes/types.ts`. Quote status defaults to `draft`; only explicitly published quotes appear publicly.

Imports are transactional and non-destructive: existing theme/author slugs are not overwritten, and a normalized author + original-language + quote-text fingerprint prevents duplicate citations even if the same file is imported again. A missing author or theme reference rejects the entire file. Imports are limited to 100,000 rows per array and the browser admin accepts files up to 5 MiB. The unauthenticated UI and endpoint run only outside production; use the local CLI for production database imports until an authenticated admin is added. A complete example is at `public/catalogue-import.example.json`.

The initial catalogue contains 512 themes across 16 categories, localized in all eight site languages in `data/catalogue-themes.v1.json`. Load it with `npm run db:import -- data/catalogue-themes.v1.json`; re-importing skips existing slugs without overwriting them.

The author catalogue contains 2,804 people and fictional characters across 23 categories. The latest batch adds 100 profiles to every category, using public Wikidata records with localized names and available descriptions. Names, years and descriptions are provided in all eight site languages in `data/catalogue-authors.v1.json`. Load it with `npm run db:import -- data/catalogue-authors.v1.json`.

The first quote batch is in `data/catalogue-quotes.v1.json`: 29 sourced, public-domain excerpts from Jane Austen, Edgar Allan Poe, René Descartes, Immanuel Kant, Olympe de Gouges, Seneca, Confucius, William Shakespeare and Benjamin Franklin, translated into all eight site languages. It also adds profiles for Seneca, Confucius, Shakespeare and Franklin. Import it with `npm run db:import -- data/catalogue-quotes.v1.json`; re-imports safely skip duplicates.

The second batch is in `data/catalogue-quotes.v2.json`: 200 excerpts from 18 public-domain works, with Project Gutenberg references and translations in all eight site languages. These quotes are published and appear in the public catalogue; their source references are retained for review. Import the file after the theme and author catalogues with `npm run db:import -- data/catalogue-quotes.v2.json`; re-imports safely skip duplicates.

The third batch is in `data/catalogue-quotes.v3.json`: 100 additional sourced excerpts from Jane Austen and Edgar Allan Poe, translated into all eight site languages. These quotes are published and appear in the public catalogue. Import it with `npm run db:import -- data/catalogue-quotes.v3.json`; re-imports safely skip duplicates.

**SEO:** authors and topics are looked up dynamically by slug; quote and category counts come from SQL aggregates rather than loading the full library. Drafts never appear in public pages, the API or sitemap. Publish only verified citations with reliable sourcing.

## Topics

`/<lang>/topics` lists the topics, `/<lang>/topics/<topic>` (`/en/topics/mind`) shows the quotes of one. The header, the footer, the home page and the topic written on every quote all lead there, and the topic is the same link from a phone.

- **Topics are database records** with a slug, category and localized name/description. A quote references a theme by slug; the topics list and detail pages are read from the repository. The overview supports text search, category filters and pagination. Imported themes use a general icon unless a dedicated icon exists.
- **Every registered topic is displayed**, even before it has quotes. Its detail page shows the localized empty state until a quote is published.
- **Unknown topics are a real 404.** The proxy syntax-checks the slug and the route verifies it against the repository before rendering.
- **Not indexed until it is worth indexing.** The topics pages carry `noindex, follow` and stay out of the sitemap until they contain a real quote (`holdsRealQuotes` in `lib/quotes/topics.ts`), including when a topic has no quotes yet. The first real quote switches indexing on for its topic and for the list. Structured data is a `BreadcrumbList` of names and addresses only.
- **From a quote to an image.** Each quote block has "Create a visual from this quote": `/<lang>/create?quote=<id>` opens the creator on it. The id is checked against the id pattern and against the quotes the creator knows, and anything else is ignored. The canonical address stays `/<lang>/create`.
- **No paging yet.** A topic page shows up to `TOPIC_PAGE_SIZE` (50) quotes. When a topic outgrows it, add `?page=` the way the API does (capped) instead of raising the number.

## Authors

`/<lang>/authors` shows category cards with live author and published-quote counts. Selecting a category lists authors 50 at a time; `/<lang>/authors/<slug>` (`/en/authors/seneca`) shows the author and their quotes.

- **The slug is readable** (`seneca`, `confucius`: lowercase words, hyphens, 60 characters at most, `AUTHOR_SLUG_PATTERN`). Unlike a quote id it is meant to be seen in an address and shared. Quote ids stay random.
- **An author is a registry entry, not a copy.** The quotes of an author point to the same `Author` object (`DEMO_AUTHORS` in `lib/quotes/data.ts`), which holds the name, the years and one sentence in all 8 languages. The years are a phrase written per language ("c. 4 BC to AD 65", "vers 4 av. J.-C. à 65 apr. J.-C."), because eras are written differently everywhere. The facts and their translations were written for the demo: have them checked with the rest of the interface.
- **Unknown authors are a real 404**, like unknown topics: the proxy syntax-checks the slug, then the route looks it up in the configured repository.
- **Not indexed until it is worth indexing**, the same rule as topics (`holdsRealQuotes`): `noindex, follow` and out of the sitemap while every quote is a demo one, on by itself with the first real quote.
- **Links.** The name of the author on every quote leads to their page (not on their own page), the header, the footer and the home page lead to the list, and the creator is one tap from each quote.
- **API.** A quote now carries `author.slug` next to the name (additive). There is no author filter in the API yet.

## Visual creator

`/<lang>/create`: turn a quote, or your own text, into an image to download (PNG). Everything happens in the visitor's browser: the image is drawn in a `<canvas>`, a photo chosen as background is read in place and never uploaded, and the server only sends the page. That is a design choice with three consequences worth knowing:

- **Arabic and Chinese come out right.** The browser's own text engine shapes Arabic, writes it right to left and uses the visitor's fonts for Chinese; a server-side image generator would need every font shipped with it. (The site's share image has no translated text for exactly that reason.)
- **What you see is what you download.** The preview and the file come from the same function (`drawPoster`), at 1080 px or 1920 px, and are only scaled for display.
- **No load, no privacy question.** Nothing to rate limit or store.

**What can be changed:** the quote (a library one in any of its 8 translations or its original, or your own text), five elements (logo, quotation marks, author, source, web address), the background (three ready-made styles, a colour, or your own photo that can be darkened), the typeface (five, the extra three load only when chosen), the size, the alignment, the text colour (automatic: black or white, whichever reads better on the background; or your own) and the format (square, portrait, story, landscape).

**The image is the editor.** Tapping the text on the image opens a text field laid exactly over it, with the same typeface, size, alignment and colour, so the text does not move when you leave it. A library quote becomes an editable copy. Line breaks are kept (a poem stays a poem). Below the image, the settings are in five tabs, so a phone never has to scroll through a long form; on a phone the image stays in view while the tabs scroll, and the Download button is right under it, on the first screen from 320 px wide.

How it is built, for whoever changes it:

- `lib/visual/spec.ts` turns the visitor's choices into what is drawn. It is pure and has its own tests (which text, which language and direction, which colour, which font). `components/create/visual-creator.tsx` only holds the state and the canvas.
- `lib/visual/layout.ts` breaks lines with `Intl.Segmenter`, which knows where words end in every script, and fits the text to its box with a binary search on the font size. `lib/visual/options.ts` holds the limits, the script guess for own text and the black-or-white text colour choice.
- **Limits** (all in `LIMITS`): 600 characters of text, 80 for an author, 120 for a source, an image of 15 MB at most and reduced to 3000 px on its longer side before drawing. A colour that is not `#rrggbb` is refused before it reaches the canvas.
- **Fonts.** The text field is never smaller than 16 px on screen, or a phone zooms the page when it is focused (so a very long text is slightly larger while being typed than on the image). Probes that read the font stacks are `display: none`: an empty element still makes the browser download the first web font of its stack, which once loaded five font files at every visit.
- **Loading a font is never a requirement.** `loadPosterFonts` swallows every failure (a phone that rejects the font list, a slow or offline network, no `document.fonts`), and the image waits at most 2.5 s for its fonts before drawing with what is there, then draws again when they arrive. Before this, a single rejected font request showed "The image could not be created" and left the picture blank (seen on phones). When an image really cannot be made, the message shows the browser's own reason under it, so a problem on one device can be reported and found.
- **Leaving the field** works with Escape and with the Done button, not only on blur: on iOS, touching something that is not a control does not remove the focus.

## Protection against scraping and abuse

`robots.txt` is **not** a protection and is not treated as one: it only keeps `/api/` out of search results. Pages stay open to legitimate crawlers. The protection is in `proxy.ts` and `lib/security/`:

| Layer | What it does |
| --- | --- |
| **Rate limit** | Sliding window per visitor: 120 requests a minute for pages, 30 for the API. Exact (no double burst at a window boundary). Answers 429 with `Retry-After`. |
| **Abuse hold** | Suspicious behaviour adds to a score over 10 minutes: unknown paths (scanners), unknown ids (enumeration), invalid API parameters, ignoring a 429. Past the threshold the visitor is put on hold for 15 minutes, then starts again. A person who mistypes three addresses is never held (tested). Nobody is banned for good. |
| **Enumeration** | Random ids; a malformed id and an unknown id get the identical 404; each one counts toward the hold (about a dozen). |
| **Validation** | `lib/security/validate.ts` refuses rather than corrects: unknown or repeated parameters, `limit` above 10, `page` above 10, non-integers, unknown topics are all 400. Results are capped (at most 100 reachable per query) and the total count is never revealed. |
| **Headers** | CSP with a per-request nonce, HSTS, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP and CORP, no `X-Powered-By`. API answers are `no-store`, `noindex`, with no CORS header. |
| **Logging** | One JSON line per event: time, event, masked visitor, path. No raw address (a keyed hash, 12 characters), no query string, no user agent, no cookie. The same event from the same visitor is written once a minute, so an attack cannot fill the disk. |
| **Bot challenge** | Cloudflare Turnstile, verified on the server, optional: set `TURNSTILE_SECRET_KEY` and the API requires a valid `x-turnstile-token`. The site itself never calls the API. The widget is not built (no form exists yet). |

**Which header holds the visitor's address.** It cannot be guessed, and a wrong guess would either let attackers dodge the limits or put every visitor in one bucket. So: `CLIENT_IP_HEADER` if set, else `cf-connecting-ip`, else `x-real-ip`. `x-forwarded-for` is never read (a visitor can write its start). When no trusted header is present, limiting is **paused**, never shared. IPv6 is counted per /64 network.

**Limits to know about:**
- State is in memory, in one process. It resets on restart and is not shared, which is why `ecosystem.config.js` runs a single instance. To scale out, move it to Redis or to Cloudflare rate limiting rules.
- These layers slow down and expose scrapers; they do not make scraping impossible. Cloudflare's own rules and Bot Fight Mode are a good outer layer. Verified search engines are not special-cased: with 8 pages they never come close to the limits. When the library is large, add a verified-crawler allowlist (reverse DNS) before lowering any limit.
- The headers `cf-connecting-ip` and `x-real-ip` can only be trusted if the server accepts traffic through that proxy alone.

### Content Security Policy

Scripts run only from this origin or with the request's nonce, so an injected script would not run. No `unsafe-inline`, no `unsafe-eval`, no third party. The two inline scripts of our own (the theme script, Analytics) carry the nonce; the page's JSON-LD is data, not script.

Consequences, on purpose: every page is rendered on request, so `cacheComponents` and partial prerendering are **off** (a static shell has no nonce), and HTML cannot be cached by a CDN. For a handful of small pages this costs milliseconds.

There is no `strict-dynamic`, so a same-origin script that Cloudflare adds at the edge (email obfuscation) still runs. The day AdSense or the Turnstile widget is added, open exactly their addresses in `buildCsp` (`lib/security/headers.ts`) and nothing more.

## SEO

- Title and description are specific to each language (a test fails if two languages share one or if one is too long).
- `canonical` points to the page's own language, never to English. `hreflang` lists all 8 languages (`zh-Hans` for Chinese) plus `x-default` (English), in the page and in the sitemap.
- Open Graph (`og:locale` and its alternates) and Twitter cards, with one share image for every language. It carries no translated text on purpose: the image generator only ships a Latin font.
- `sitemap.xml`: the 8 language homes and the 8 creator pages, with their alternates, no `lastmod` (a date that changes on every build tells crawlers nothing). `/` is not listed, it redirects. The topic and author pages join it, and lose their `noindex`, once they hold a real quote (see Topics and Authors).
- JSON-LD `WebSite`, with no search action (search is not connected) and nothing about the demo quotes.
- The home pages and the creator are indexed. The topic and author pages are not until they hold a real quote, and no thin or demo page is published.
- Images: none to optimize. The visuals are SVG and CSS. The fonts are the only sizeable download (see Design).

## Google Analytics

Same approach as the other Codigone sites: gtag.js loaded directly, and **no default id**. Each site has its own GA4 property, and a borrowed id would send Quotes' visits to another site's property. Create Quotes' property, then:

```
NEXT_PUBLIC_GA_MEASUREMENT_ID=G-XXXXXXXXXX     # read at BUILD time: rebuild after changing it
```

`NEXT_PUBLIC_GA_ENABLED=false` switches it off even with an id. The id is validated (`G-` and capitals or digits) because it is written into a script. The two tags go in `<head>`, so they are in the page source, with the request's nonce. The CSP opens Google's addresses **only while Analytics is on**.

**Before switching it on for the public:** write the privacy policy so that it describes Analytics, and decide on consent. Analytics sets cookies; with visitors in France, Germany, Italy, Spain and Portugal, the ePrivacy rules normally call for consent before they are set. The other Codigone sites have no consent banner and neither does this one: that is a decision for the owner, not something to leave to chance.

## Design

Editorial and minimal: white and black with a single coral accent, hairlines instead of cards, square corners, no shadows or gradients. Light and dark follow the system until the visitor chooses (three buttons: system, light, dark); the choice is stored in `localStorage` and applied before the first paint by a small script, so there is no flash.

How the page is organised, and why:

- **One notice, not eight labels.** A single line at the very top says what is not finished yet (the library; the creator is an early version). It replaced a "Soon" label on every disabled element, which made the page feel unfinished. The planned navigation items are plain muted text, hidden on a phone where they would only take a row; the disabled search box carries one "Soon" badge and is described for screen readers.
- **The product is shown, not explained.** The first screen has the headline, one action ("Create a visual") and a large poster: the demo quote set as the image the visual creator makes. The same `QuoteTile` draws the poster and the three styles and formats of the preview.
- **A header you keep.** One row, stuck to the top while scrolling, with a two-letter language code on a phone so it fits from 360 px (it wraps below that rather than overflow).
- **Easier to read.** Nothing below 13 px, larger quotes, and an icon for each customization so the list can be scanned.

- **Contrast**: every text pair meets WCAG AA, and `lib/design.test.ts` reads the colour tokens from `globals.css` and fails if one drops below 4.5:1 (it also checks that the two copies of the dark theme match).
- **Fonts** (self-hosted by `next/font`, nothing fetched by a browser from Google): Newsreader (serif) and Instrument Sans, `latin` subset only, upright only: about 85 KB on a first visit. The Arabic faces (Noto Naskh Arabic, Noto Sans Arabic) are used only on `/ar`; Chinese uses system fonts. Three mistakes were made and fixed on the way, and are worth not repeating: an unused italic, the `latin-ext` subset (preloaded for every visitor) and the Arabic faces being triggered on every page by the word "العربية" in the language list. Together they were 705 KB.
- **Arabic font stack**: on `/ar` the Arabic face comes first, because each Latin face brings a size-adjusted Arial fallback and Arial has Arabic glyphs. See `globals.css`.
- **Accessibility**: skip link, landmarks, one `h1`, `lang` on every foreign-language fragment, visible focus, `prefers-reduced-motion`, the decorative visuals hidden from screen readers, and the disabled search box says why it is disabled.
- **No inline `style` attributes** anywhere: the CSP would block them. Use classes.

## Deploying

```bash
git pull && npm install && npm run build
pm2 start ecosystem.config.js      # or: pm2 restart quotes
```

`ecosystem.config.js` runs `next start -p 3031`, **one instance**. Ports taken by the other sites on the same server: 3014 to 3030 (3016 and 3024 are free).

nginx must pass the visitor's address and the host. The redirect from `/` is built on the address the visitor used, so without `Host` it would point at `localhost`:

```nginx
server {
    server_name quotes.codigone.com;
    # ... TLS ...
    location / {
        proxy_pass http://127.0.0.1:3031;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Behind Cloudflare, `cf-connecting-ip` is used first. After a deploy, check: `curl -I https://quotes.codigone.com/` (307 to a language), the CSP header on `/en`, and that `https://quotes.codigone.com/sitemap.xml` lists 16 URLs (8 homes, 8 creator pages). Then submit the sitemap in Search Console.

## Structure

```
proxy.ts                    Abuse guard, / redirect, 404 rewrite, CSP nonce and language for the page
app/layout.tsx              <html lang dir>, fonts, theme script, optional Analytics
app/[lang]/                 Language layout (header, footer) and the home page
app/not-found.tsx           The only 404 page, in the visitor's language
app/api/quotes/             List and by-id routes, validated and rate limited
app/{robots,sitemap}.ts     SEO files; icon.svg, favicon.ico, apple-icon, opengraph-image
components/site/            Notice banner, header, footer, logo, language menu, theme toggle, Analytics
components/home/            The sections of the home page
components/quote/           A quote as text (QuoteBlock) and as a poster (QuoteTile)
components/create/          The visual creator: state and canvas, tabs and controls
components/topics/          The icon of each topic
app/[lang]/create/          The creator page (server component: texts and quotes)
app/[lang]/topics/          The topics list and one page per topic
app/[lang]/authors/         The authors list and one page per author
lib/i18n/                   Languages, negotiation, typography, dictionaries
lib/quotes/                 Quote and author shape, demo data, repository (the PostgreSQL seam), topics, authors
lib/visual/                 The creator's logic: formats, line breaking, options, the pure image spec, the canvas drawing
lib/security/               Client address, rate limit, abuse score, log, validation, CSP, Turnstile
lib/{seo,site,analytics,theme}.ts
```

Logic lives in `lib/` as plain TypeScript with unit tests (233), and `proxy.ts` only wires it together.

## Things worth knowing

- **A `notFound()` thrown from a page does not work here.** In this app it makes Next.js fall back to a client-rendered error shell with no HTML in it, which crawlers cannot read. Unknown addresses are therefore routes that do not exist: `proxy.ts` rewrites every address the site does not have (`/about`, `/fr/nothing`, `/en/topics/nothing`) to `/<language>/not-found`, and `app/not-found.tsx` renders the 404. Do not add a catch-all route or `dynamicParams = false` to `app/[lang]`.
- **Next.js refuses a relative `Location`** in a proxy redirect (`Invalid URL`): the redirect from `/` is absolute, built on the request's host.
- **Switching language is a full page load** (a plain link, not `next/link`): a client-side navigation would keep the root layout and its old `lang` and `dir`.
- **Tests run on Node's type stripping**, which only supports erasable syntax: no constructor parameter properties, no `enum`.
- **Turbopack's build cache is off** (`turbopackFileSystemCacheForBuild: false` in `next.config.ts`). It once served a stylesheet without the Tailwind classes that a build had just added, which would have shipped a page missing part of its styling; `.next/cache` persists between deploys on the server. The site builds in about ten seconds anyway.
- **An unknown or new page needs three places.** Add it to `PAGE_PATHS` in `lib/site.ts` and the abuse guard, the sitemap, the language menu and the hreflang all follow. Without it, each visit would count as a probe and a visitor would be put on hold after about thirty.
- **The same text must come out on the server and in the browser.** Wherever a client component prints something computed from locale data, the two must agree or React reports a hydration mismatch (#418). ICU is not identical everywhere: Node names "lzh" in French, Chrome answers with the bare code. `languageName` therefore has a written table (`WRITTEN_NAMES` in `lib/i18n/format.ts`) that wins over ICU; add a language there when a quote is added in one that an engine may not know.
- **`next dev` rewrites `AGENTS.md`** from the scaffold (the `agentFeedback` option was removed from `next.config.ts`). Leave the file as committed.

## Before the site opens to the public

- [ ] Have the 8 translations read by native speakers.
- [ ] Write the legal pages the footer lists as "Soon": privacy policy (describing Analytics if it is on), terms, legal notice, contact. No legal entity, address or contact email has been invented: they must come from the owner.
- [ ] Create Quotes' GA4 property and set `NEXT_PUBLIC_GA_MEASUREMENT_ID`; decide on consent.
- [ ] Put real quotes in the library. Until then the site stays a presentation page.
- [ ] Set up the real search. The visual creator is an early version: it works with two demo quotes and any text a visitor writes, and gets the library when it exists.
- [ ] Consider what happens to a visitor's own text: today nothing is kept or sent. If saving or sharing images is added, it needs a privacy policy and a moderation answer first.
