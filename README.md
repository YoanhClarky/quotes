# Quotes

An international quotes platform at https://quotes.codigone.com, part of the Codigone family of sites. Visitors will discover quotes from around the world and turn them into images for social networks.

**This is the foundation, not the product.** What exists today: a home page in 8 languages, two clearly labelled demo quotes, anti-abuse protection, technical SEO and an optional Google Analytics. What does not exist yet, and is never presented as if it did: search, the quote library, the visual creator, the legal pages. The home page says so in plain words.

| | |
| --- | --- |
| Languages | English (reference, default), French, Spanish, Portuguese, German, Italian, Arabic (right to left), Simplified Chinese |
| Stack | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4 |
| Not used | database, authentication, payments, any paid or external service. **No dependency was added** to the `create-next-app` scaffold |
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

An unknown address answers a real 404 (not 200), in the visitor's language, with the site's header and footer.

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

`lib/quotes/types.ts` holds the shape the future library will have: original text, author, topic, original language, translations, source, date added, publication status, and a `demo` flag. Ids are random and opaque (`q_4h8w2nzk6e`), never a counter, so they cannot be enumerated.

There are exactly two quotes, both ancient and well attributed (Seneca, Confucius), flagged `isDemo`. They are shown with a "Demo content" label, kept out of structured data, and marked `data-nosnippet` so search engines do not quote them.

**Moving to PostgreSQL:** all reads go through the two methods of `QuoteRepository` (`lib/quotes/repository.ts`). Write another object with `list` and `findById`, return it from `getQuoteRepository()`, and no page, route or component changes.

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
- `sitemap.xml`: the 8 language homes with their alternates, no `lastmod` (a date that changes on every build tells crawlers nothing). `/` is not listed, it redirects.
- JSON-LD `WebSite`, with no search action (search is not connected) and nothing about the demo quotes.
- The home pages are indexed. Nothing else exists to index, and no thin or demo page is published.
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

- **One notice, not eight labels.** A single line at the very top says what does not exist yet (library, visual creator). It replaced a "Soon" label on every disabled element, which made the page feel unfinished. The planned navigation items are plain muted text, hidden on a phone where they would only take a row; the disabled search box carries one "Soon" badge and is described for screen readers.
- **The product is shown, not explained.** The first screen has the headline, one action ("See the preview") and a large poster: the demo quote set as the image the visual creator will make. The same `QuoteTile` draws the poster and the three styles and formats of the preview.
- **A header you keep.** One row, stuck to the top while scrolling, with a two-letter language code on a phone so it fits from 360 px (it wraps below that rather than overflow).
- **Easier to read.** Nothing below 13 px, larger quotes, and an icon for each planned customization so the list can be scanned.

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

Behind Cloudflare, `cf-connecting-ip` is used first. After a deploy, check: `curl -I https://quotes.codigone.com/` (307 to a language), the CSP header on `/en`, and that `https://quotes.codigone.com/sitemap.xml` lists 8 URLs. Then submit the sitemap in Search Console.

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
lib/i18n/                   Languages, negotiation, typography, dictionaries
lib/quotes/                 Quote shape, demo data, repository (the PostgreSQL seam)
lib/security/               Client address, rate limit, abuse score, log, validation, CSP, Turnstile
lib/{seo,site,analytics,theme}.ts
```

Logic lives in `lib/` as plain TypeScript with unit tests (130), and `proxy.ts` only wires it together.

## Things worth knowing

- **A `notFound()` thrown from a page does not work here.** In this app it makes Next.js fall back to a client-rendered error shell with no HTML in it, which crawlers cannot read. Unknown addresses are therefore routes that do not exist: `proxy.ts` rewrites an unknown top-level address (`/about`) to `/<language>/not-found`, and `app/not-found.tsx` renders the 404. Do not add a catch-all route or `dynamicParams = false` to `app/[lang]`.
- **Next.js refuses a relative `Location`** in a proxy redirect (`Invalid URL`): the redirect from `/` is absolute, built on the request's host.
- **Switching language is a full page load** (a plain link, not `next/link`): a client-side navigation would keep the root layout and its old `lang` and `dir`.
- **Tests run on Node's type stripping**, which only supports erasable syntax: no constructor parameter properties, no `enum`.
- **`next dev` rewrites `AGENTS.md`** from the scaffold (the `agentFeedback` option was removed from `next.config.ts`). Leave the file as committed.

## Before the site opens to the public

- [ ] Have the 8 translations read by native speakers.
- [ ] Write the legal pages the footer lists as "Soon": privacy policy (describing Analytics if it is on), terms, legal notice, contact. No legal entity, address or contact email has been invented: they must come from the owner.
- [ ] Create Quotes' GA4 property and set `NEXT_PUBLIC_GA_MEASUREMENT_ID`; decide on consent.
- [ ] Put real quotes in the library. Until then the site stays a presentation page.
- [ ] Set up the real search, then the visual creator, one at a time.
