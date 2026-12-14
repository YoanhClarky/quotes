# Quotes

An international quotes platform at https://quotes.codigone.com, part of the Codigone family of sites. Visitors will discover quotes from around the world and turn them into images for social networks.

**This is the foundation, not the finished product.** What exists today: a home page and a **visual creator** in 8 languages, a PostgreSQL-backed quotes/authors/themes catalogue with import tooling, anti-abuse protection, technical SEO and optional Google Analytics. Search and legal pages are still pending.

| | |
| --- | --- |
| Languages | English (reference, default), French, Spanish, Portuguese, German, Italian, Arabic (right to left), Simplified Chinese |
| Stack | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS 4 |
| Persistence | PostgreSQL when `DATABASE_URL` is set; otherwise the local demo repository |
| Admin | Back office at `/admin` (French), behind a password and an optional authenticator code: add and edit quotes, authors and themes, review drafts, import CSV. See Back office. |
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

**JSON import format:** `npm run db:import -- path/to/catalogue.json` (or a `.json` file in the back office, see Back office). The document must have `version: 1` and `themes`, `authors`, `quotes` arrays. Every localized field is an object keyed by supported locale (`en` is required as the fallback). Theme category is optional and defaults to `general`; supported theme categories are listed in `lib/quotes/types.ts`. Quotes refer to authors and themes by slug. Supported author categories are listed in `AUTHOR_CATEGORIES` in `lib/quotes/types.ts`. Quote status defaults to `draft`; only explicitly published quotes appear publicly. A complete example is at `public/catalogue-import.example.json`.

Imports are transactional and non-destructive: existing theme/author slugs are not overwritten, and a normalized author + original-language + quote-text fingerprint prevents duplicate citations even if the same file is imported again. A missing author or theme reference rejects the entire file. A JSON document is limited to 100,000 rows per array. `--dry-run` does everything and rolls back. For anything written by hand, the **CSV** import (see Back office) is easier: it takes names instead of slugs.

The initial catalogue contains 512 themes across 16 categories, localized in all eight site languages in `data/catalogue-themes.v1.json`. Load it with `npm run db:import -- data/catalogue-themes.v1.json`; re-importing skips existing slugs without overwriting them.

The author catalogue contains 2,804 people and fictional characters across 23 categories. The latest batch adds 100 profiles to every category, using public Wikidata records with localized names and available descriptions. Names, years and descriptions are provided in all eight site languages in `data/catalogue-authors.v1.json`. Load it with `npm run db:import -- data/catalogue-authors.v1.json`.

The first quote batch is in `data/catalogue-quotes.v1.json`: 29 sourced, public-domain excerpts from Jane Austen, Edgar Allan Poe, René Descartes, Immanuel Kant, Olympe de Gouges, Seneca, Confucius, William Shakespeare and Benjamin Franklin, translated into all eight site languages. It also adds profiles for Seneca, Confucius, Shakespeare and Franklin. Import it with `npm run db:import -- data/catalogue-quotes.v1.json`; re-imports safely skip duplicates.

The second batch is in `data/catalogue-quotes.v2.json`: 200 excerpts from 18 public-domain works, with Project Gutenberg references and translations in all eight site languages. These quotes are published and appear in the public catalogue; their source references are retained for review. Import the file after the theme and author catalogues with `npm run db:import -- data/catalogue-quotes.v2.json`; re-imports safely skip duplicates.

The third batch is in `data/catalogue-quotes.v3.json`: 100 additional sourced excerpts from Jane Austen and Edgar Allan Poe, translated into all eight site languages. These quotes are published and appear in the public catalogue. Import it with `npm run db:import -- data/catalogue-quotes.v3.json`; re-imports safely skip duplicates.

The fourth batch is in `data/catalogue-quotes.v4.json`: 20 published excerpts from the Second Treatise of Government, Plato, Aristotle, Newton, Darwin, Tolstoy, Dostoevsky, Hugo, Lincoln, Goethe, Voltaire, Adam Smith, Jefferson, Cicero, Bacon, Hobbes, Mill, Paine and others. Import it with `npm run db:import -- data/catalogue-quotes.v4.json`.

The fifth batch is in `data/catalogue-quotes.v5.json`: **156 published quotes from 132 authors who had none**, spread over 19 of the 23 author categories (philosophy, religion, psychology, education, fiction, mythology, literature, history, exploration, activism, leadership, art, science, technology, architecture, business, music, culinary, journalism), each translated into the eight site languages. Every quote was found word for word in a Project Gutenberg plain text and carries a reference of the form "Paragraph N in the Project Gutenberg plain text, ebook #ID. Book page: ...; plain text: ..." (nine are quoted in their original French, Spanish or German, with the English in `translations.en`; a translator is named in the source title when the ebook is a translation). A line spoken by a fictional or mythological character is attributed to that character (Sherlock Holmes, Achilles, Dracula...), never to the novelist. Sports and comics have none: their authors are living people and characters whose texts are still protected, and no quote was added where no public-domain text could be checked. Manga characters got their lines in the seventh batch, on another rule (below). Import it with `npm run db:import -- data/catalogue-quotes.v5.json`; `lib/db/catalogue-v5.test.ts` checks its shape.

The sixth batch is in `data/catalogue-quotes.v6.json`: **111 published quotes, one more for each of 111 authors who had exactly one**, so that their author page reaches the two quotes it needs to be indexed (see SEO). Same method as the fifth: each text is a contiguous slice of one paragraph of the Project Gutenberg ebook already cited for that author (108 in English, 3 in French), the reference names the paragraph, every quote has the eight translations, a line spoken by a character stays attributed to the character, and a dash printed as two hyphens in the ebook is written as a dash. Six agents wrote it in parallel from a list of the authors, the themes and a paragraph finder, and each checked its file with `quotes:verify`; it was then checked again as one file (111 checked, 0 failed, import dry run: 111 to insert, 0 skipped). The translations are written by Claude and have not been read by native speakers. A few passages start in the middle of a sentence or in lower case (Alice's "it's no use going back to yesterday", Proudhon's capitals) because that is how the ebook prints them. Import it with `npm run db:import -- data/catalogue-quotes.v6.json`; `lib/db/catalogue-v6.test.ts` checks its shape.

The seventh batch is in `data/catalogue-quotes.v7.json`: **68 published quotes, two or more for each of 34 manga and anime characters** (Luffy, Zoro, Nami, Naruto, Sasuke, Kakashi, Goku, Light Yagami, L, Ryuk, Sailor Moon and her guardians, Shinji, Rei, Asuka, Kaworu, Kenshin, Dio Brando...), from One Piece, Naruto, Dragon Ball, Bleach, Death Note, Sailor Moon, Neon Genesis Evangelion, InuYasha, Rurouni Kenshin, JoJo's Bizarre Adventure and Cardcaptor Sakura. These lines are still protected, so the rule is not the one of the public-domain batches: a line is published only when it could be **read on a public page**, the English Wikiquote page of the work, where each line is attributed to the character. Each text is a contiguous part of one line of that page (the English wording that Wikiquote holds), short enough to be a quotation and not a transcript (about 40 to 180 characters). The reference continues the work's title on the page ("One Piece anime, English dub, season 1, episode 4 (numbering of the Wikiquote page). Checked on https://en.wikiquote.org/wiki/One_Piece.") and says where the line is: the season and episode of the page's numbering, or for the four Death Note lines of the manga section the chapter (the page numbers its manga quotes by chapter and its anime quotes by episode), or the section of the page when it gives neither. "English dub" is written only for the works whose page names the dub (One Piece, Naruto, Sailor Moon, Cardcaptor Sakura, Death Note). Lines the page did not confirm were dropped, which is why there are 68 and not the hundred first planned; the Japanese original is not quoted. The eight translations are written by Claude and have not been read by native speakers; Kenshin's "this one" and the Sailor Moon transformation speeches use the established formulas of each language. Import it with `npm run db:import -- data/catalogue-quotes.v7.json`; `lib/db/catalogue-v7.test.ts` checks its shape (published, a manga character of the catalogue, an existing theme, eight translations, no long dash, a Wikiquote reference). `npm run quotes:verify` does not check these: it reads Project Gutenberg, and a Wikiquote line is checked by reading the page.

The eighth batch is in `data/catalogue-quotes.v8.json`: **87 published quotes** (the same rule as the seventh: contiguous parts of one line of the English Wikiquote page of the work, attributed there to the character, about 40 to 180 characters, the Japanese original not quoted) and **30 manga and anime characters registered as authors** (category `manga`, "Fictional character" like the others): Spike Spiegel and Faye Valentine (Cowboy Bebop), Guts and Griffith (Berserk), Lelouch vi Britannia, Suzaku Kururugi and C.C. (Code Geass), Gintoki Sakata (Gintama), Lupin III, Jigen and Zenigata (Lupin III), Mugen and Jin (Samurai Champloo), Wolfwood (Trigun), Kikyo, Sesshomaru, Kagome, Miroku, Sango and Naraku (InuYasha), Jonathan Joestar, Jotaro Kujo, William Zeppeli and Diavolo (JoJo's Bizarre Adventure), Near (Death Note), Saito, Sanosuke and Hiko (Rurouni Kenshin), Tomoyo Daidouji (Cardcaptor Sakura) and Sailor Galaxia. Each of them has two or more lines, so that its page can be indexed. The batch also adds lines to 15 characters that were already there (Misa, Mello, Light, Sailor Uranus, Neptune, Pluto and Venus, Chibiusa, Usagi, Mamoru, Eren, Asuka, Rei, Sasuke, Goku). The reference says "English dub" only where the Wikiquote page does (Naruto, Sailor Moon, Cardcaptor Sakura, One Piece, the dub section of Death Note); elsewhere it says "anime, season 2, episode 3 (numbering of the Wikiquote page)", gives the title of the episode as the page does, the chapter of a manga line, or the section of the page when it gives nothing else. Twenty pages were read for this batch; the ones whose lines are fan paraphrases rather than quotations (Dragon Ball Super, Soul Eater, Black Butler, Fruits Basket, Ranma, Fairy Tail, Hellsing) were not used, and some works have no Wikiquote page at all (One-Punch Man, Jujutsu Kaisen, Demon Slayer, Sword Art Online, Naruto Shippuden, Fullmetal Alchemist Brotherhood, My Hero Academia, Chainsaw Man, Tokyo Ghoul), so they have no new lines. The translations and the 30 names and descriptions are written by Claude and have not been read by native speakers. Import it with `npm run db:import -- data/catalogue-quotes.v8.json` (the characters first, then their lines, in the same run); `lib/db/catalogue-v8.test.ts` checks its shape and that every new character is fully described in the eight languages. The AniList thumbnails of the 30 characters are in `data/character-images.json` (see "Pictures of manga characters"). **Correction of v7:** its first version wrote "English dub" in the references of 14 lines of JoJo's Bizarre Adventure, Neon Genesis Evangelion and Dragon Ball, whose pages do not say that the lines come from the dub; the file now says "anime, season ...", and migration `011_repair_dub_wording.sql` corrects the rows of a database that had imported the first version (it touches only a source that is still exactly the first wording, so it is safe to run anywhere and again).

**Checking a quote against its source:** `npm run quotes:verify` (or `-- data/catalogue-quotes.v5.json`) downloads each cited Project Gutenberg text and checks that paragraph N holds the words of the quote (`lib/db/gutenberg.ts`; paragraphs are counted from the "*** START OF ..." line, which is paragraph 1; line wrapping, curly quotes, dash styles and `_emphasis_` marks are ignored, nothing else). It needs the network and no database. All 587 quotes of the batches v2 to v6 that carry a Gutenberg reference are found in the cited text. The numbers of the third batch (100 quotes) and of 22 in the second are one paragraph lower than the convention above (the words are in the paragraph that follows): the script reports them as "one paragraph away" and does not count them as failures. v1 uses another kind of reference (a work and a passage) and is not checked.

**SEO:** authors and topics are looked up dynamically by slug; quote and category counts come from SQL aggregates rather than loading the full library. Drafts never appear in public pages, the API or sitemap. Publish only verified citations with reliable sourcing.

## Topics

`/<lang>/topics` lists the topics, `/<lang>/topics/<topic>` (`/en/topics/mind`) shows the quotes of one. The header, the footer, the home page and the topic written on every quote all lead there, and the topic is the same link from a phone.

- **Topics are database records** with a slug, category and localized name/description. A quote references a theme by slug; the topics list and detail pages are read from the repository. The overview supports text search, category filters and pagination. Imported themes use a general icon unless a dedicated icon exists.
- **Every registered topic is displayed**, even before it has quotes. Its detail page shows the localized empty state until a quote is published.
- **Unknown topics are a real 404.** The proxy syntax-checks the slug and the route verifies it against the repository before rendering.
- **Not indexed until it is worth indexing.** A topic page carries `noindex, follow` and stays out of the sitemap until it holds `MIN_QUOTES_TO_INDEX` real quotes (2, `lib/quotes/indexing.ts`): a topic with a single quote only repeats that quote's own page. It switches on by itself with the second quote, and is always reachable and followed in the meantime. See "SEO" for the structured data.
- **From a quote to an image.** Each quote block has "Create a visual from this quote": `/<lang>/create?quote=<id>` opens the creator on it. The id is checked against the id pattern and against the quotes the creator knows, and anything else is ignored. The canonical address stays `/<lang>/create`.
- **Paging.** A topic page shows 50 quotes (`LIST_PAGE_SIZE`, `lib/quotes/paging.ts`); the next ones are at `?page=2` and after, each page with its own canonical address, title and hreflang set, and a plain "Previous page / Next page" link with `rel="prev"`/`rel="next"`. Anything that is not a whole number from 1 to 200 is page 1; a page past the end is a 404.

## Topic pictures

Every topic has a picture of its own, drawn by the site (`lib/topics/art.ts`, `components/topics/topic-art.tsx`): a composition of colour and shape (sun and hills, waves, rings, mountains, mosaic, arches) worked out from the topic's slug and its category. The **category sets the colour** (the 17 categories are spread round the colour wheel) and the **topic sets the drawing**, so the same topic always looks the same and the grid reads as a family. It is inline SVG: no file, no request, no other host, **nothing to license or credit**, sharp at every size, and the same on a light and a dark page. It is on the topic cards, beside the title of a topic page and on topic results in the search. The slug never reaches the SVG as text, only the numbers and path commands worked out from it (tested). If photos are wanted later, free sources exist (Wikimedia Commons, Pexels, Unsplash, Pixabay), but each of the 500+ topics would need a picture chosen by hand to fit, hosted and credited: the drawing is the choice that scales.

## Authors

`/<lang>/authors` shows category cards with live author and published-quote counts. Selecting a category lists authors 50 at a time; `/<lang>/authors/<slug>` (`/en/authors/seneca`) shows the author and their quotes.

- **The slug is readable** (`seneca`, `confucius`: lowercase words, hyphens, 60 characters at most, `AUTHOR_SLUG_PATTERN`). Unlike a quote id it is meant to be seen in an address and shared. Quote ids stay random.
- **An author is a registry entry, not a copy.** The quotes of an author point to the same `Author` object (`DEMO_AUTHORS` in `lib/quotes/data.ts`), which holds the name, the years and one sentence in all 8 languages. The years are a phrase written per language ("c. 4 BC to AD 65", "vers 4 av. J.-C. à 65 apr. J.-C."), because eras are written differently everywhere. The facts and their translations were written for the demo: have them checked with the rest of the interface.
- **Unknown authors are a real 404**, like unknown topics: the proxy syntax-checks the slug, then the route looks it up in the configured repository.
- **Not indexed until it is worth indexing**, the same rule as topics (`MIN_QUOTES_TO_INDEX`, 2 real quotes): `noindex, follow` and out of the sitemap below that, on by itself with the second real quote. Paging works as for topics (an author with more than 50 quotes, such as Jane Austen, has `?page=2`).
- **Links.** The name of the author on every quote leads to their page (not on their own page), the header, the footer and the home page lead to the list, and the creator is one tap from each quote.
- **API.** A quote now carries `author.slug` next to the name (additive). There is no author filter in the API yet.

### Search

`/<lang>/search?q=...` (`app/[lang]/search/page.tsx`) searches the quotes, the authors and the topics. The box is a plain GET form (`components/search/search-form.tsx`), on the home page and on the search page, and there is a search icon in the header of every page, so it works without JavaScript and a search has an address that can be shared. The engine is `lib/quotes/search.ts`, pure and tested:

- **What is compared is folded**: lower case, no accents or other marks, ligatures spelled out (`œ`, `ß`), Arabic alef forms unified. "Sénèque", "seneque" and "SENEQUE" are the same word. Chinese, Japanese and Korean are searched as text without spaces; one character is enough for them, two letters for the rest.
- **Every word must be found**, each in any of: the text the visitor reads, the original wording, the author's name (in any language), the topic's name, the title of the source. "seneca anger" finds the quotes by Seneca that speak of anger. At most 6 words and 80 characters count.
- **Order**: the words side by side in the order typed first, then whole words before parts of words, the text before the rest, then the newest quote, so the order is the same on every visit. Authors and topics are found by name (topics also by description), only those that hold a published quote, at most 8 of each, first page only. The quotes are paged like every list (50 a page, `?q=...&page=2`, a page past the end is a 404).
- **Where the library comes from.** `repository.publishedQuotes()` is read once and kept for 30 seconds (`loadSearchCorpus`), so a burst of searches reads the store once; a quote published or taken down shows in search within 30 seconds (its own page is always current). The matching itself is in memory (20,000 quotes in about half a second, tested). **Beyond roughly 50,000 quotes**, replace it with PostgreSQL full text search (`tsvector`, a GIN index, a text search configuration per language) behind the same `searchCorpus` result shape.
- **Never indexed.** `searchMetadata` gives `noindex, follow`, the page is not in the sitemap, and the page only links to other pages of the same search, so there is no crawl trap. The abuse guard counts a search like any page. A search text is only ever read as text: it is escaped by React and never reaches the database.
- **Not done:** suggestions while typing, and the search of the topics page (`/topics?q=`, name and category) is separate from this one.

### Portraits of authors

A person's page can show a picture of them, with the credit its licence asks for, and tells search engines which person it is (`image` and `sameAs` to Wikipedia and Wikidata in the `Person` JSON-LD, on the author page and on each quote page). The record of each picture is in `data/author-portraits.json` (read by `lib/authors/portraits.ts`, written by the script below); the files are small thumbnails kept in the public folder `authors/` of the S3 bucket `quotes-codigone-storage-2026` (eu-north-1), addressed with a hash in the name so that a changed picture is a new address and the cache can be a year.

```
npm run s3:check                                         # one round trip on the bucket: write, read back, read without keys, delete
npm run authors:images -- --all                          # look up every author that has a quote: Wikidata, then Wikimedia Commons
npm run authors:images -- --authors seneca,jane-austen   # or just some
                                                         #   -> author-images-out/index.html (contact sheet to check), report.json, thumbnails
npm run authors:images -- --publish                      # upload the checked ones and write data/author-portraits.json
npm run authors:images -- --publish --approve-unverified [--reject slug,slug]
```

- **Rules, enforced in code** (`lib/authors/wikidata.ts`, tested): people only (never a fictional, manga, comics or mythological character), deceased only (the catalogue and Wikidata must not say the person is alive), and the person on Wikidata must have birth and death years that agree with the catalogue's. Only public domain, CC0, CC BY and CC BY-SA pictures pass; non-commercial, no-derivatives, GFDL alone, non-free or unknown licences are refused, and so is a licence that asks for a credit when Commons gives none.
- **Not every match can be checked.** When the catalogue has no years for an author ("Dates not recorded", about two thirds of them), the best known human with exactly that name is taken and marked `unverified`. `--publish` leaves those out until you have looked at `index.html` and run it with `--approve-unverified` (and `--reject` for the wrong ones) or `--approve slug,slug`.
- **Wikimedia limits an anonymous client that goes fast** (HTTP 429): the script waits 1.5 s between requests, so the 164 authors take about 25 minutes.
- **The bucket.** Credentials of an IAM user (`quotes-storage-user`) allowed `s3:PutObject`, `GetObject`, `DeleteObject` on `arn:aws:s3:::quotes-codigone-storage-2026/authors/*` and `s3:ListBucket` on the bucket; a bucket policy that lets everyone `s3:GetObject` on `authors/*` only; "Block public access" off for the two bucket-policy settings and on for the two ACL ones. Everything else in the bucket stays private. The four variables `AWS_REGION`, `AWS_S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` are needed **only on the machine that runs these scripts**: the site never calls S3 (the page only needs the picture's address), so leave them out of the server's `.env`.
- **Code.** `lib/storage/sigv4.ts` signs the requests (AWS Signature V4, checked against the example in the AWS documentation) and `lib/storage/s3.ts` does put/get/head/delete over HTTPS, so the project has no AWS SDK. The security policy allows images from that one origin (`lib/authors/portrait-origin.ts`, `buildCsp`).
- **Small pictures for lists.** The thumbnails are 250 to 500 px wide and tens of kilobytes; a page of fifty authors would load fifty of them. `npm run authors:avatars` cuts a 160 px square of every portrait (a few kilobytes, from a fifth of the way down the picture, where faces are), uploads it as `authors/<slug>-avatar-<hash>.jpg` and records it in the portrait's `avatar` (with the sha256 of the picture it was cut from: a replaced picture is known to need a new one). It needs `sharp` (a dev dependency) and the AWS keys, and only does what is missing; `-- --all` does everything again. A test refuses a data file where a portrait has no avatar.
- **Faces in lists** (`components/author/avatar.tsx`): the authors list, every quote whose author is a link (the list of quotes, a topic, the search) and the search results show the avatar, or a **monogram** of the initials (`lib/authors/initials.ts`) for an author with no portrait (or the thumbnail of a manga character, see below), so a list has no holes. The avatar is decoration (`alt=""`, `aria-hidden`) next to the name, and it links to the author's page, where the credit and the licence are: a link to the credit satisfies CC BY and CC BY-SA (a reasonable way for the medium), and a public domain picture asks for nothing. Most of the 2,800 registered authors have no quote, so no portrait has been looked up for them: their rows show the monogram.
- **Not done:** the portrait is not the share image of the page (it is small and not 1.91:1; the site's own share image stays).

### Pictures of manga characters

A manga or anime character has no portrait in the sense above (no Wikimedia lookup is ever made for a character), so its page and its rows in lists show the **thumbnail AniList holds for it**, the way Manga Homeland does. This is a decision of the owner, who accepts the risk: the artwork is protected and belongs to its rights holders.

- **Nothing is copied.** The browser loads the picture straight from AniList's image server (`https://s4.anilist.co`, the one origin added to `img-src` by `lib/authors/character-origin.ts` and `buildCsp`, with its test), with `referrerpolicy="no-referrer"`. The site's S3 bucket holds none of them, so taking one down never needs a file to be deleted.
- **The record** is `data/character-images.json` (read by `lib/authors/characters.ts`): for each character, its AniList id, the name and work AniList gives, and the address and size of a small thumbnail (100 px wide, for lists) and a larger one (230 px wide, for the character's page). The addresses are validated (only AniList's character folder, https, an image extension, never the `default.jpg` placeholder) before they reach an `img`.
- **Where it shows.** On the character's page, beside its name, with the credit under it: `Image: AniList` (a link to `https://anilist.co/character/<id>`) and the line "the artwork belongs to its rights holders" in the eight languages (`components/author/character-picture.tsx`). In lists (authors, quotes, topics, search) the same thumbnail is the avatar instead of the monogram (`components/author/avatar.tsx`). A character never gets `image` or `sameAs` in its JSON-LD, and no share image comes from it.
- **Taking one down.** A rights holder who asks is obeyed by adding the AniList id of the character to `removed` in the data file: the picture disappears at the next build and the script never fetches it again. To drop it from the file as well, delete the entry.
- **Finding them.** `npm run characters:images` looks up, on AniList's public GraphQL API (no key, about 1 request a second, it waits when told to), every manga character that has no picture yet. A character is taken only when its name fits and the work AniList lists for it is one the catalogue's description names (`lib/authors/anilist.ts`, tested); the others are printed with what AniList found, to be set by eye with `-- --id=slug=anilistId` or `-- --ids-file=file.json`. `-- --refresh` looks everything up again. The pictures that were found were checked on a contact sheet before being kept: 134 characters have one (104 for the seventh batch, 30 for the eighth; for the 30 the search matched 21 correctly, took Sesshomaru for his mother and found nothing for eight more (Lelouch, Lupin, Jigen, Zenigata, Kikyo, Zeppeli, Saito, Hiko), so those nine were set by hand), and the ones that are video-game, toy or webcomic characters registered under the manga category (Mario, Wario, Waluigi, Optimus Prime, Tails, Ada Wong, Kazuya Mishima, Sora, Ryu, Wikipe-tan, Kasane Teto, Kaa) have none on purpose (they are listed in `skipped` in the data file, which the script never looks up), as has Shinichi Kudo, whose AniList entry shows no usable picture.
- **Not done:** the thumbnails are small (230 px wide at most), so they are not used as share images, and the Quotes visual creator does not offer them as a background.

## Back office

An administrator signs in at `/admin` to add and edit quotes, authors and themes, to review and publish drafts in bulk, and to import files. It is written in French. There is no sign-up: an account can only be created by a command run on the server.

**First time (once per database):**

```bash
npm run db:migrate                          # applies the migrations the database has not recorded yet (here: 005 the admin tables, 006 the visitor accounts, 007 the image guards, 008 the accents repair, 009 the reviews, 010 the visual events, 011 the dub wording of the seventh batch)
npm run admin -- key                        # prints an encryption key: put it in DATA_ENCRYPTION_KEY (the server's environment), then restart
npm run admin -- create you@example.com     # asks for a password, then shows a key for your authenticator app
```

The password is typed at the prompt (never as an argument, so never in the shell history), 12 characters at least. By default the account gets a **second factor**: add the key shown to an authenticator app (Google Authenticator, Aegis, 1Password...), type the code it shows to confirm, and the account is created. `--no-2fa` skips it (not advised). Creating a second factor needs `DATA_ENCRYPTION_KEY` (the secret is stored encrypted, see "Encrypted secrets" below); the command says so before asking anything. Other commands: `password`, `2fa`, `disable`, `enable`, `revoke`, `list` (which says whether each second factor is encrypted), `key` and `encrypt-secrets` (`npm run admin` alone prints them).

**Pages:** the dashboard (counts, drafts waiting, recent activity), quotes (search, filters by status, author and topic, bulk publish, archive or delete), authors and themes (search, add, edit, delete when unused), import, and **Liens publics** (the images that visitors made public, which can be withdrawn; see Visitor accounts). The dashboard also counts registered visitors, saved creations and public links.

**How it is protected**

- Passwords are hashed with scrypt (memory-hard, 64 MiB, a salt each); only the hash is stored. At most two checks run at once, so a flood of attempts cannot exhaust the server's memory.
- A session is a random 256-bit token in a cookie that is `HttpOnly`, `Secure`, `SameSite=Strict` and named `__Host-quotes_admin` (the browser then refuses it for any other host or path). Only its SHA-256 is stored, so a copy of the database cannot be used to sign in. A session ends after 12 hours, or 2 hours without a request, and signing out ends it on the server. A new password or second factor ends every session of the account.
- Signing in is limited to 8 attempts in 15 minutes per address, and 10 wrong attempts in a row lock the account for 15 minutes. Every refusal says the same thing ("Identifiants invalides"), and an unknown e-mail takes as long as a wrong password.
- The second factor is a standard time-based code (RFC 6238, checked against its test vectors); a code that was used cannot be used again. Its secret is encrypted in the database (AES-256-GCM, a key that stays on the server), and a secret the server cannot read refuses the sign-in: it never falls back to the password alone.
- Every page, Server Action and endpoint asks who is calling itself (`requireAdmin` in `lib/admin/auth.ts`); nothing relies on the layout or the proxy for that. Server Actions are refused by Next.js when the request does not come from this site's own pages, and the JSON endpoints do the same check (`Origin` and `Sec-Fetch-Site`, `lib/admin/origin.ts`).
- The back office is never cached or indexed, loads no Analytics, and has its own rate-limit bucket in the abuse guard (300 requests a minute). Any other address under `/admin` is a plain 404 and counts as a probe.
- Who did what is kept in `admin_audit_log` (sign-ins, refusals, every change, every import) and shown on the dashboard.

Needs from the server: HTTPS (a `__Host-` cookie is refused over plain HTTP), `proxy_set_header Host $host;` in nginx (Next.js compares it with the page's origin, see Deploying), and `DATABASE_URL`. Without the admin tables the sign-in page says to run `npm run db:migrate`.

### Importing a file

`/admin/import` (or `npm run db:import -- file.csv` on the server) reads a **CSV** and does **Verify** first: the same import, rolled back at the end, so what it reports is exactly what the real one would do. Nothing is written until the file is fully good, unless "ignore lines in error" is ticked. A line the database refuses writes none.

The first row names the columns. Commas, semicolons (Excel in French) and tabs are recognised; save as "CSV UTF-8". English or French names work (`text` or `citation`, `author` or `auteur`...), in any case and with or without accents.

| Quotes | |
| --- | --- |
| `text`, `author`, `theme` | required. The author and the theme are written as a slug (`seneca`) **or** a name in any language, without regard to case or accents ("Sénèque", "Amitié"). |
| `language` | the language of the text (`en`, `fr`... or a name such as "français"); defaults to the form's setting |
| `status` | `draft` or `published` (`brouillon`, `publié`); defaults to the form's setting, draft |
| `added_at` | `YYYY-MM-DD` or `DD/MM/YYYY`; defaults to today |
| `translation_fr`, `translation_es`... | one column per site language |
| `source`, `source_reference`, `source_title_fr`... | the work, the place in it, the work's title in other languages |

Authors: `name_en`, `years_en`, `description_en`, `category` required; `slug` (derived from the name), and `name_fr`, `years_fr`, `description_fr`... optional. Themes: `name_en`, `description_en` required; `slug`, `category` (default `general`) and the per-language columns optional. A file of authors or themes is told apart from quotes by its columns. Sample files can be downloaded from the import page.

What it does for you:

- An unknown author or theme is listed once with its number of lines and **"did you mean"** suggestions (a missing accent, a swapped letter: the right one is proposed for 58 of 60 typos on the real catalogue).
- A name shared by several authors is read as the one whose slug is that name's slug ("Voltaire" is `voltaire`, not `aurelio-voltaire`), with a warning naming the others. If none qualifies, the line asks for the slug.
- A line with too many columns (an unquoted comma in a quote) says so, with its number.
- **Text that lost its accents is refused**, by the CSV import, the JSON import and the forms alike (`encodingProblem` in `lib/db/fields.ts`): a `?` stuck right before a letter (`Gl?ck`, `C?est`, `n?o`: what a tool that cannot write accents leaves) or the replacement character (a file saved in Excel's ANSI "CSV" and read as UTF-8). The message says to save the file as UTF-8. A damaged word that ends in the question mark (`caf? `) cannot be told from a real question and is not caught, so a file is still worth reading once.
- The same quote (author, language and text, ignoring case and spacing) is never added twice, in the file or against the database, so a file can be imported again safely. Nothing is ever overwritten or deleted. A new author that has the name or slug of an existing one is refused.
- **Variants are caught too.** Two lines of one author that differ only by punctuation, accents or capitals ("Know thyself." and "know thyself") are the same quote, and so is a line whose text already exists as the *translation* of another quote of that author (the French text of an English quote, imported as a quote of its own). They are skipped and listed under "Variantes ignorées", each with a link to the quote it matches, so that a mistake can be corrected by hand. Tick "allow variants" (`--allow-variants` on the command line) to add them anyway. The check reads at most 300,000 quotes of the authors in the file.

Speed: the file is read as a stream and written in batches with `unnest`. About 10,000 quotes verify in 1.6 seconds and verify-and-import in 3.5; 60,000 lines (12 MB) take 10 seconds from the command line. The web upload stops at 10 MiB (about 40,000 quotes); the command line has no size limit and takes up to 100,000 lines per file (`--dry-run`, `--kind`, `--language`, `--status` and `--skip-invalid` are explained by `npm run db:import -- --help`).

The JSON format below is still accepted, in the web form (a `.json` file) and on the command line.

## Visual creator

`/<lang>/create`: turn a quote, or your own text, into an image to download (PNG). Everything happens in the visitor's browser: the image is drawn in a `<canvas>`, a photo chosen as background is read in place and never uploaded, and the server only sends the page. That is a design choice with three consequences worth knowing:

- **Arabic and Chinese come out right.** The browser's own text engine shapes Arabic, writes it right to left and uses the visitor's fonts for Chinese; a server-side image generator would need every font shipped with it. (The site's share image has no translated text for exactly that reason.)
- **What you see is what you download.** The preview and the file come from the same function (`drawPoster`), at 1080 px or 1920 px, and are only scaled for display.
- **Nothing to rate limit or store for an anonymous visitor.** Saving is optional and needs an account (next section).

The creator opens on **"Write my own text"** (with its author and source fields), not on a library quote. It opens on a quote only when the visitor comes from one ("Create a visual from this quote": `?quote=<id>`), and a reopened creation opens on what it was made from.

**What can be changed:** the quote (a library one in any of its 8 translations or its original, or your own text), five elements (logo, quotation marks, author, source, web address), the background (three ready-made styles, a colour, or your own photo that can be darkened), the typeface (five, the extra three load only when chosen), the size, the alignment, the text colour (automatic: black or white, whichever reads better on the background; or your own) and the format (square, portrait, story, landscape).

**The image is the editor.** Tapping the text on the image opens a text field laid exactly over it, with the same typeface, size, alignment and colour, so the text does not move when you leave it. A library quote becomes an editable copy. Line breaks are kept (a poem stays a poem). Below the image, the settings are in five tabs, so a phone never has to scroll through a long form; on a phone the image stays in view while the tabs scroll, and the Download button is right under it, on the first screen from 320 px wide.

How it is built, for whoever changes it:

- `lib/visual/spec.ts` turns the visitor's choices into what is drawn. It is pure and has its own tests (which text, which language and direction, which colour, which font). `components/create/visual-creator.tsx` only holds the state and the canvas.
- `lib/visual/layout.ts` breaks lines with `Intl.Segmenter`, which knows where words end in every script, and fits the text to its box with a binary search on the font size. `lib/visual/options.ts` holds the limits, the script guess for own text and the black-or-white text colour choice.
- **Limits** (all in `LIMITS`): 600 characters of text, 80 for an author, 120 for a source, an image of 15 MB at most and reduced to 3000 px on its longer side before drawing. A colour that is not `#rrggbb` is refused before it reaches the canvas.
- **Small text never leaves the image.** The author, the source and the web address are fitted to the width by `fitSmallText` (`lib/visual/layout.ts`): first the same line a little smaller (down to 75 %), then over two lines at the full size and a little smaller, and only then cut with an ellipsis; one very long word, or Chinese with no spaces, is cut between characters. The quote's box is computed after them, so a long credit takes room from the quote instead of running over it or off the picture. Before this the line shrank to 60 % and was then drawn at that width however long it was, so a long source ran out of the image on the square, portrait and story formats.
- **Fonts.** The text field is never smaller than 16 px on screen, or a phone zooms the page when it is focused (so a very long text is slightly larger while being typed than on the image). Probes that read the font stacks are `display: none`: an empty element still makes the browser download the first web font of its stack, which once loaded five font files at every visit.
- **Loading a font is never a requirement.** `loadPosterFonts` swallows every failure (a phone that rejects the font list, a slow or offline network, no `document.fonts`), and the image waits at most 2.5 s for its fonts before drawing with what is there, then draws again when they arrive. Before this, a single rejected font request showed "The image could not be created" and left the picture blank (seen on phones). When an image really cannot be made, the message shows the browser's own reason under it, so a problem on one device can be reported and found.
- **Leaving the field** works with Escape and with the Done button, not only on blur: on iOS, touching something that is not a control does not remove the focus.

## Visitor accounts, saved creations and sharing

A visitor does not import anything: they make images with the creator, and an account lets them **keep** them. Everything is modelled on DocDoc (same cookies and e-mail variables, same one-time codes, same answers that never say whether an address exists). The pages exist in the 8 languages: `/<lang>/register`, `login`, `verify`, `forgot-password`, `reset-password`, `account` (the gallery) and `account/settings`. Without an account the creator works exactly as before; pressing Save sends the person to register or sign in and brings them back to the same image, restored from the browser's `sessionStorage`.

**What a creation is.** The *settings* that draw the image (quote or own text, colours, font, format, elements), as versioned JSON (`lib/account/design.ts`, `parseDesign` refuses anything unknown), plus a small JPEG thumbnail (360 px, at most 80 KB). It is not a picture: opening a creation redraws it, in any language, at any size. A **photo background is never uploaded**; it is saved as "a photo was used" and the creation opens with the clay background and says so. Each person has up to 500 creations and 50 **collections** (their own categories: create, rename, delete, move a creation into one; deleting a collection keeps its creations).

**Signing up and in** (`lib/account/service.ts`)

- Registration asks for a name, an e-mail address and a password, then a **6-digit code sent by e-mail** (10 minutes, 5 attempts, one new code a minute and 5 an hour). Nobody can sign in before verifying. The code is stored only as an HMAC with `AUTH_SECRET`.
- The password is hashed with scrypt (the admin's setting, 64 MiB; at most two hashes at once). Same rule as the admin's: 12 characters at least, 256 at most, refused when too repetitive or when it contains the e-mail address (the messages come in the visitor's language).
- A visitor's session is a random token in `__Host-quotes_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, so a link from an e-mail still opens signed in); only its SHA-256 is stored. 30 days at most, 14 without a visit. **Changing or resetting the password ends every other session**, on every device (tested with a second browser profile). Settings also has "sign out everywhere", and deleting the account needs the password and removes every creation, collection and session.
- After 5 wrong passwords an account waits 60 seconds, then twice as long each time up to 30 minutes; an unknown address is slowed the same way, in memory. Per address and per hour: 5 registrations, 5 reset requests, 20 code checks, 5 resends, 10 sign-ins per 15 minutes, 240 writes, 20 publications.
- **Nothing says whether an address is registered.** Registering with an existing address and asking to reset an unknown one give the same page; the real owner gets an e-mail that explains (the unknown address gets nothing). The hash is computed in every case, and the mail is queued, not awaited, so the response time does not tell either.
- `SIGNUPS=closed` stops new registrations without redeploying; people with an account still sign in.

**Sharing** (`components/create/share-panel.tsx`). The default text is English in every language: `Made with quotes.codigone.com` (the host is the site's own, `SITE.url`, from `NEXT_PUBLIC_SITE_URL`), editable before sharing. What each network allows is not the same, and the page says so rather than pretend:

| Button | What happens |
| --- | --- |
| Share (phones and some browsers) | The system share sheet with the **image file** and the text, when the browser can share files. Hidden otherwise. |
| Facebook | Opens Facebook's sharer with the creation's **public link** if it has one (Facebook shows the image from the link's Open Graph tags), else with the site's address. A picture cannot be posted to Facebook from a web page. |
| TikTok, YouTube | Neither accepts a post from another site. The button **copies the text, opens the network's upload page and downloads the image**, ready to attach. The text is copied *before* the tab opens: once the new tab has focus the browser refuses the clipboard. |
| Download, copy text | As before. |

**Public link.** A signed-in person can publish a creation: it gets an address of 10 random characters, `/<lang>/c/<slug>`, and a PNG (at most 1.5 MB, drawn without any photo) stored with it, at most 50 public links at once per person. The page shows the image, the text and "Create your own"; it is `noindex`, so search engines do not list it, and the image has its own cache address (`?v=<publication time>`, immutable) so "update the image" is seen at once by Facebook and browsers. **Stop sharing** turns the address into a plain "no longer available" page; the creation stays in the gallery. Only verified accounts can publish, and every public image is listed in the back office at `/admin/creations` with the owner's e-mail and a **Retirer** button.

**What happens to an image a visitor sends.** The creator sends two files, a thumbnail (JPEG) and, for a public link, a PNG. The browser is the visitor's, so the server treats both as anything at all: not the file name, not the type the browser claims, not even the first bytes decide. `lib/account/image-safety.ts` does not *check* the file, it **rebuilds** it, and stores only the rebuilt one:

- **A PNG** is read chunk by chunk with every checksum verified; the pixels are unpacked with a hard ceiling (exactly what the header says the picture is, so a 100 KB file that unpacks to 100 MB is refused without being unpacked); then a new PNG is written: one header, one compressed stream made here, one end. Text, EXIF, profiles, animation, private chunks and anything after the end are gone. Only what a canvas makes is accepted (8-bit RGB or RGBA, not interlaced, at most 2560 px on a side and 4.2 million pixels; the creator draws 1920 at most).
- **A JPEG** thumbnail is read segment by segment and rewritten with the tables, the frame and the scans only (baseline or progressive, Huffman, 8 bits, at most 1024 px). EXIF with a position, comments, profiles, vendor segments and anything after the end are dropped. The compressed scan itself cannot be checked without decoding it, which only the browser that shows it does.
- Anything else is refused whatever it looks like: HTML or PHP behind a PNG signature, an SVG, a damaged checksum, a file cut short, a picture that announces 65535 by 65535 pixels, a 16-bit or palette PNG, arithmetic or lossless JPEG. The visitor sees "the image could not be used"; the log has a line with the reason (`image_refused`) and nothing from the file.
- At most two images are worked on at once (unpacking runs on the thread pool that also hashes passwords) and eight wait; the rest are told the server is busy.
- Served as an image and nothing else: a fixed `Content-Type` that never comes from the file, `nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, an `inline` download name. Under that, **migration 007** makes the database refuse anything in `thumbnail` that is not a JPEG of at most 80 KB, and in `public_image` anything that is not a PNG of at most 2 MB, whichever code writes there in future.
- **The photo a visitor chooses as a background** is never sent anywhere, but a hostile file can still crash their tab: a 1 MB PNG can announce 40,000 by 40,000 pixels. `lib/visual/image-header.ts` reads the size from the file's header before anything is decoded and refuses a photo of more than 80 million pixels, an SVG, and anything that is not a PNG, JPEG, GIF or WebP.

What this does **not** do: it cannot say whether a picture is one that should be public (that is what `/admin/creations` is for), and it cannot see data hidden in the pixels themselves. It keeps a file from being anything other than a picture.

Those are images made by strangers, served from codigone.com. Before opening registration to the public: the legal pages (terms, privacy, a contact for reports) must say so, someone must look at `/admin/creations` now and then, and the mail account in the variables below must be able to take a few hundred codes a day.

**Variables** (`.env.example` lists the names): `AUTH_SECRET` (at least 32 characters, required in production; without it codes cannot be issued), `MAIL_HOST`, `MAIL_PORT`, `MAIL_SECURE`, `MAIL_USER`, `MAIL_PASSWORD`, `MAIL_FROM`, `EMAIL_FROM` (the sender's name), the same names as DocDoc, so one mailbox serves both. In development with no mail variables the codes are printed in the server's console; in production without them the pages say accounts are unavailable instead of failing later. `npm run db:migrate` applies 006 (users, user_sessions, user_codes, collections, creations) and 007 (the image constraints below); until then the account pages say the same and the rest of the site is untouched.

**What is tested.** `lib/account/*.test.ts` (design validation, redirects, and the image rebuilding against crafted files: bombs, polyglots, hidden chunks, damaged checksums) and `*.db.test.ts` (the whole service and the creations against PostgreSQL: lock-out, code reuse, cross-account access, publication). The browser path was run in Chrome with a small SMTP server standing in for the mailbox, so nodemailer, the cookies and the headers were real: registration in two languages, verification, the lock, reset, settings, two devices, saving, collections, reopening, each share button, the public page and its image, withdrawal from the back office, hostile files sent through the real form (a PNG hiding a script, a position and an archive; a web page behind a PNG signature; a decompression bomb; an SVG; a web page sent as a thumbnail), deleting the account, and no sideways scrolling at 375 px (also in Arabic).

## Phones and the app

The site is built phone first, and can be installed on a home screen and opened like an app (a PWA).

**Reaching things on a phone.** Below 768 px the header's own navigation is hidden (it would need a row), and `components/site/mobile-nav.tsx` puts five places along the bottom edge, where a thumb reaches: Quotes, Authors, Topics, Create, Account. The bar sits above a phone's home indicator (`env(safe-area-inset-bottom)`), the end of every page leaves room for it, and while a text field is being typed in it is hidden (`globals.css`), so on a phone it never rides up on the keyboard. From 768 px it does not exist. Every control is at least 44 px high there. The header on a phone is the logo, the account button, the language (two letters) and one theme button that goes round system, light and dark, and it stays on one row down to 320 px.

**Profile and signing out.** A signed-in visitor has, in the header on every page, a button with their initial that opens a menu: who they are, their creations, their profile, installing the app where the browser can, and **Sign out**. On a phone the panel spans the screen under the header; from `sm` up it hangs from the button. Both account pages begin with the same two tabs (My creations, Profile) and a Sign out button (`components/account/account-nav.tsx`), so none of this is hidden. The profile page (`/account/settings`) shows the person's initial, name and e-mail, then the name and password forms, "sign out everywhere", the app block and, last, deleting the account.

**The app.** `app/manifest.ts` is the manifest (`/manifest.webmanifest`): its own window (`standalone`), the name, the colours, a 192 and a 512 px icon and a maskable one (`public/icons/`, drawn from the logo mark of `lib/brand.ts`). It opens `/`, which sends the visitor to the language they chose last, so installing does not freeze a language. The pages set `viewport-fit=cover`, the theme colours, the Apple home-screen title and `app/apple-icon.tsx`. Chrome's own check finds nothing in the way of installing it (`Page.getInstallabilityErrors` in the end-to-end test).

- **Installing.** Where the browser offers it (Chrome and Edge, Android and desktop) the menu and the profile page have an "Install the app" button; on an iPhone or iPad, where Safari has none, they say what to do (Share, then Add to Home Screen); once installed they say so, and a browser that cannot install the site shows nothing. `components/site/pwa.tsx`.
- **The service worker** (`public/sw.js`, registered in production only) does three things. It gives the site a page for when there is no network (`public/offline.html`, `offline.css`, `offline.js`: in the language the visitor chose, else the browser's, else English, and styled, because the worker serves those files from what the install kept), instead of the browser's error page. It keeps the build's static files (`/_next/static/`, named by their content) and the icons. And it leaves everything else alone: **a page is never kept**. Accounts, creations and the back office are private, and a page kept on a shared phone would still be there after somebody signed out. Nothing that is not a GET, nothing from another site, nothing under `/api/` goes through it, and a "no" from the server (a 404, a 429) is shown as it is, not mistaken for being offline. Change `VERSION` in it when old caches must not survive.
- **The proxy skips these files** (`matcher` in `proxy.ts`): the worker, the manifest, the icons and the offline page are the same for everybody, and the worker's own requests would otherwise count as page views toward the rate limit. They still get the static security headers; `/sw.js` is sent `no-cache` so a browser always asks for a new worker.
- The offline page has no inline script or style, because the Content Security Policy forbids them.

**Tested** (`lib/pwa.test.ts`, and a Chrome run against a production build): the manifest and its icons, Chrome's installability check, the worker registering and controlling the page, what its caches hold (and that no page, account page or API answer is among it), the offline page in three languages, styled, with the network cut for the page and for the worker, a 404 and a back-online page shown normally, the menu (initial, details, Escape, a tap outside, tap targets, inside the screen), the profile, signing out from the page and from the menu (session gone on the server and the cookie in the browser), the bar of a phone (five places, marked, tap size, clearing the footer, hidden while typing, absent from 768 px), no sideways scroll at 320, 360, 390, 414, 600, 768, 1024 and 1280 px in English, Arabic, Chinese and German, the bar mirrored in Arabic, all eight languages' labels fitting at 320 px, the iPhone instruction, and the installed state.

## Reviews of the site

A signed-in visitor can rate Quotes, with stars and an optional comment, at `/<lang>/account/review` (reached from the account menu and the profile page). **It is private**: the review reaches the back office first and is shown nowhere until an administrator publishes it, and then only on the home page.

- **One review per person**, which they can change or delete. Changing a published review (its stars, its words or the name it shows) puts it **back to "to read"**, so a review cannot be swapped for other words after it was approved; sending the same thing again changes nothing. The person is told "we have your review" whether it is waiting or was not published: they cannot tell the two apart. Deleting the account deletes the review.
- **Back office, `/admin/reviews`** (menu item "Avis"): the reviews by status (to read, published, hidden, all) with the stars, the words as plain text, the name, the address and the language of the page, and the actions *Publier sur l'accueil*, *Ne pas publier*, *Retirer de l'accueil*, *Remettre à traiter*, *Supprimer* (each change is in the audit log). Stars alone cannot be published: there is nothing to show. The dashboard counts the reviews waiting and gives the real average of all of them.
- **Home page**: a section of the published reviews (six at most, in the visitor's language first), each with its stars read out to screen readers, the words as text only (never markup, any language, any direction, a 600-letter word cannot widen a phone) and the name. The section is left out entirely while there is nothing to show, and never takes the page down (no database, migration not run, database not answering: the page is shown without it).
- **No average and no count are shown to the public, and no rating markup for search engines.** The administrators choose which reviews to show, so a score made of the chosen ones would say more than the truth, and search engines do not accept rating markup for a site's own reviews of itself. The real figure (of all reviews) is in the back office.
- Comments are cleaned of control characters and of the marks that hide or reverse writing, at most 600 characters (counted as characters, an emoji is one). Migration `009_reviews.sql`; the database also refuses a rating outside 1 to 5 and a published review without words.

## Activity of the visual creator

Each time a visual is **downloaded** (the Download button, and the TikTok and YouTube buttons, which download the image) or **saved to an account for the first time** (changing a visual already saved is not a new visual), the back office counts it and tells the administrator. Migration `010_visual_events.sql`, `lib/visual/activity.ts`.

- **What is kept, and what is not.** One anonymous row: when, the kind, and the settings of the visual (format, background, typeface, a library quote or the person's own words, the language of the page, whether they had an account). **Nothing says who**: no user id, no address, no browser, no text, no image. That is why it is a count and not a record of a person. A download is reported by the creator with a Server Action (`app/track-actions.ts`): the action takes five checked settings and nothing else, a value the creator cannot produce is not counted (replayed requests with a format, a font, a language or a source that does not exist were tested), one address can report 120 an hour, a refusal is silent, and it never delays or fails the download. A save is counted on the server from the design it was sent. The creator's page still says "nothing is uploaded": that is true of the image, the text and the photo; the privacy policy must mention these anonymous counts.
- **Notification.** "Activité" in the back office menu shows how many are new since that administrator last looked (each administrator has their own place, `admin_users.events_seen_id`). It asks the server when the page opens, at every change of page, and every 45 seconds while the tab is in view, so an open back office tells of new visuals without a reload; opening the activity page marks them seen. The dashboard shows today's downloads and saves and what is new.
- **`/admin/activity`**: the filters are one row above everything they scope. The period: today, 7, 30 (the default), 90 days, 12 months, all, or two days of your choice; the size of the columns (day, week starting Monday, month; left to itself it follows the length, and a choice that would make an unreadable chart is made coarser); and what the breakdowns count (both, downloads, saves). Then three figures (downloaded, saved, total) each **compared with the period of the same length just before** with a signed percentage (not offered for "all"), a **stacked column chart** with a legend, the peak named and a **table with the same values** under it, six **ranked bars** saying how the visuals are made (format, background, typeface, library quote or own words, account or not, language of the page), and the 30 latest visuals with the new ones marked. Days start at midnight in `STATS_TIME_ZONE` (default Europe/Paris), daylight saving included; a hand-made address with nonsense falls back to the last 30 days.
- **The chart** (`app/admin/activity/activity-chart.tsx`) follows the method of the dataviz guide: two series whose colours were validated (coral `#d61f4b` and blue `#2563eb` on white, `#f43f5e` and `#3b82f6` on the dark surface: lightness band, chroma, colour-blind and normal-vision separation, contrast), columns at most 24 px with a 4 px rounded top and a square foot, a 2 px gap of the surface between the two segments, hairline grid, one axis, a tooltip with every series at the column under the pointer, the same by keyboard (arrow keys, Home, End, Escape, announced to screen readers), and the table. It is drawn in SVG at the real width of its box with the geometry in attributes and the colours in classes, because the site's policy allows no inline style.

## Data and the database

**How it is done.** There is no ORM and no query builder: PostgreSQL through the `pg` driver, with the SQL written by hand (about 150 queries in `lib/db`, `lib/admin`, `lib/account` and `lib/visual/activity.ts`). The code stays small and explicit, every query can be read, and each is run against a real PostgreSQL by the tests (`npm run test:db`, each file in a throw-away schema).

**The rule: every value is a parameter** (`$1`, `$2`...), never text pasted into the SQL. What a visitor or an administrator types, a CSV cell, an address of a page, a JSON field: all of it reaches the database as a parameter, so it is data and cannot become SQL. The few places where SQL text is assembled hold nothing but constants of the code or names checked against a list:

- the `WHERE` of a list is made of fixed fragments with `$n` placeholders (`lib/admin/catalogue.ts`, `lib/account/creations.ts`, `lib/account/reviews.ts`); `LIMIT` and `OFFSET` are parameters too;
- the table name in `lookup`, `homonym` (`catalogue.ts`) and `insertBatches` (`lib/db/import.ts`), which a parameter cannot stand for: each of the three checks it itself (a list of two names, or `[a-z_]+`), not only its callers;
- the boundaries of a period in `lib/visual/activity.ts`: SQL fragments chosen by a `switch` over a fixed list; the days of a custom period are parameters, and are first read as real calendar days;
- `ORDER BY` is one of two constants chosen by a boolean; the migration helper's `LIKE` holds two constants.

A search text has `\`, `%` and `_` made literal before it goes into a `LIKE` (`likePattern`), so a search for `%` finds a percent sign and not everything.

**Who can read what.** Every query a visitor can trigger carries that person's id (`WHERE user_id = $1`): somebody else's creation, collection or review is "not found", never "forbidden", so it cannot be told apart from one that does not exist. The functions only the back office may use (reviews, activity, public links, visitor figures) are imported only by pages and Server Actions of `app/admin`, and each starts with `requireAdmin()`. Public pages read only published rows. The public API takes three parameters (`theme`, `page`, `limit`), each strictly validated: an unknown or repeated one is refused.

**The database is a second lock.** The code checks what it is given, and the schema refuses what should never be stored, whatever code writes there in future: `CHECK` constraints (ratings 1 to 5, the lists of values, the first bytes and the size of an image, slugs, a review needs words to be published), unique keys (one review per person, one account per address, one quote per content hash), and `ON DELETE CASCADE` for personal data (deleting an account deletes its creations, collections, sessions and review).

**What is stored.** Passwords are hashed with scrypt; session tokens are kept as a SHA-256 and one-time codes as an HMAC, so a copy of the database signs nobody in. The administrator's two-factor secret is encrypted with a key that is not in the database (see "Encrypted secrets" below), so a copy of the database together with a leaked password hash is not enough to sign in as an administrator either.

**Text is cleaned before it reaches the database.** PostgreSQL refuses a NUL byte in text with an error, and an unauthenticated person can send one (an address in the sign-in form, say). Control characters are therefore removed or refused where text enters: names, titles, reviews, the words of a creation, the back office's forms and searches (`withoutControls`, `lib/db/fields.ts`), an address with one is no address (`looksLikeEmail`, and the account lookups themselves), and a CSV or JSON file that holds one is refused with a message that says the file is probably not UTF-8 (an Excel "Unicode" or UTF-16 CSV, typically).

**The connection.** `DATABASE_SSL=true` turns on TLS with the certificate checked. At most 10 connections; a statement that runs for more than 30 seconds is stopped by the database, and a connection left in the middle of a transaction is closed after a minute (`lib/db/pool.ts`), so a slow or hostile query cannot hold the pool.

**Tested, not only said** (`lib/security/sql-injection.db.test.ts`): 17 classic payloads (`'; DROP TABLE users; --`, `' OR '1'='1`, `' UNION SELECT password_hash FROM admin_users --`, a `pg_sleep`, `$$` quoting, `%`, `_`, a backslash...) are sent through every place where a visitor or an administrator writes or searches (reviews, creation titles and words, collection names, accounts, sign-in lookups, the back office's searches and filters, the CSV import, the period of the statistics). Afterwards no table has changed, the administrator's and the visitor's hash are unchanged, no quote was deleted, nothing ran longer than it should, each payload was stored as the text it is, and a search for `%` or `_` finds only what contains it. A second test sends a NUL byte through the sign-in, registration, forgotten-password, confirmation and reset steps, the back office sign-in, the forms, the searches and both imports. `lib/source-hygiene.test.ts` refuses invisible characters (NUL, zero-width spaces, text-direction overrides, byte order marks) in the code, which would make a file say one thing to a reader and another to the machine.

### Two database roles

The site and the commands that change the database use two different PostgreSQL roles, so that a flaw in the site (an injection, a wrong statement) can damage rows at worst, never the structure, and cannot cover its tracks.

- **The owner** creates and changes tables. Only `npm run db:migrate` and `npm run db:roles` use it, through `MIGRATION_DATABASE_URL`, which the running site never reads.
- **The application role** (`quotes_app`, or `APP_DB_ROLE`) is `DATABASE_URL`. It can `SELECT`, `INSERT`, `UPDATE` and `DELETE` rows and use the sequences. It cannot create, alter, drop or truncate a table, create an index, a function, a schema or a role, or touch `schema_migrations` at all. It can only read and add to `admin_audit_log` and `visual_events`: nothing the site runs can edit or erase the trail of what the administrators did or the statistics.

**Setting it up (once, on the server):**

1. Put the current `DATABASE_URL` (the owner's) in `.env.migration` as `MIGRATION_DATABASE_URL=...`. Not in `.env`: Next loads `.env` into the running site, which would then hold the very credentials this exists to keep from it. `.env.migration` is read only by the two commands, and ignored by git (`.env*`).
2. `npm run db:roles -- setup` creates the role with a random password, gives it exactly the rights above, connects as it to prove that it works and what it can do, and prints the new `DATABASE_URL` once. It needs the owner to be allowed to create roles; otherwise run it with an administrator's URL (`postgres`) in `MIGRATION_DATABASE_URL` for that one command.
3. Put that line in `DATABASE_URL` and restart the site.
4. `npm run db:roles -- check` connects with `DATABASE_URL` and lists anything it can do that it should not (super-user, owning tables, creating objects, editing the audit trail). The dashboard of the back office shows the same warning, from the database's own answer, until the connection is the limited one.

After that, `npm run db:migrate` uses the owner and ends by giving the role its rights again, so a table created by a migration is reachable and a rule that changed still applies (a table is closed to the role until then: a new table is never exposed by accident). Also: `db:roles -- rotate` for a new password, `db:roles -- grants` to give the rights again without changing it. The password is sent to PostgreSQL as a SCRAM-SHA-256 verifier made by the command, so a server that logs its statements never sees it. The setup works without any of this (with a single role everything still runs), which is why the dashboard asks instead of the site refusing to start.

On PostgreSQL 14 and earlier, everybody could create objects in the `public` schema; the grants step withdraws that from `PUBLIC` when it finds the role could still create (PostgreSQL 15 and later do not give it).

`lib/db/roles.db.test.ts` proves it on a real PostgreSQL, inside a transaction that is rolled back (nothing is left in the cluster): the role connects and does the site's real work (reviews, statistics, the audit trail, administrator sign-in), and is refused with `42501` on creating, altering, dropping and truncating tables, on the record of migrations, on editing or erasing the audit trail, on creating roles or schemas; a table made later is closed until the grants are applied again; and extra rights given by hand are taken back. A second test checks that the password verifier is byte for byte what PostgreSQL itself makes from the same password and salt.

### Encrypted secrets

An administrator's two-factor secret is the one secret the database has to be able to give back, so it cannot be hashed. It is encrypted instead (`lib/security/vault.ts`): AES-256-GCM with `DATA_ENCRYPTION_KEY`, a key that lives in the server's environment and not in the database. A copy of the database, or an injection that reads the table, gives `enc:v1:...`, which is useless without the key.

- **Bound to its row.** The account's address is authenticated with the secret: a sealed secret copied into another account (by someone who can write to the table, say) is refused, not accepted.
- **A secret the server cannot open is a refusal**, never "no second factor": signing in is refused after the right password with a message that says why (and the server logs it), and it is not counted as a failed attempt, so a missing key cannot lock the administrator out.
- **The key**: `npm run admin -- key` makes one (32 random bytes). Keep a copy in a password manager: without it, encrypted secrets cannot be read and each second factor has to be set up again (`npm run admin -- 2fa <email>`). A key that is not a valid key is an error, never ignored.
- **Turning it on**: set `DATA_ENCRYPTION_KEY`, restart, run `npm run admin -- encrypt-secrets`. Secrets already stored in the clear keep working until then (so deploying locks nobody out); the command encrypts them, and running it again does nothing. `npm run admin -- list` says which accounts are encrypted, and the dashboard warns while one is not.
- **Changing the key**: put the new one in `DATA_ENCRYPTION_KEY` and the old one in `DATA_ENCRYPTION_KEY_PREVIOUS` (several, comma separated, are allowed), restart, run `npm run admin -- encrypt-secrets` (it encrypts again what the old key sealed, and reports any secret no listed key can open, leaving it untouched), then drop the old key.
- Without a key, creating or changing a second factor is refused with the instruction to make one; removing one needs none.

**Still not done, and worth doing on the server:**

- No expiry yet for `admin_audit_log` and `visual_events`, which only grow (slowly). The sessions and codes are cleared when somebody signs in.
- The database's own protections are the server's: TLS between the application and the database when they are not on one machine, encrypted backups, `npm audit` now and then for the four runtime dependencies (`next`, `react`, `pg`, `nodemailer`).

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

Scripts run only from this origin or with the request's nonce, so an injected script would not run. No `unsafe-inline`, no `unsafe-eval`, no third party (the only other origin is the public `authors/` folder of the project's own S3 bucket, for images). The two inline scripts of our own (the theme script, Analytics) carry the nonce; the page's JSON-LD is data, not script.

Consequences, on purpose: every page is rendered on request, so `cacheComponents` and partial prerendering are **off** (a static shell has no nonce), and HTML cannot be cached by a CDN. For a handful of small pages this costs milliseconds.

There is no `strict-dynamic`, so a same-origin script that Cloudflare adds at the edge (email obfuscation) still runs. The day AdSense or the Turnstile widget is added, open exactly their addresses in `buildCsp` (`lib/security/headers.ts`) and nothing more.

## SEO

- Title and description are specific to each language (a test fails if two languages share one or if one is too long).
- `canonical` points to the page's own language, never to English. `hreflang` lists all 8 languages (`zh-Hans` for Chinese) plus `x-default` (English), in the page and in the sitemap.
- Open Graph (`og:locale` and its alternates) and Twitter cards, with one share image for every language. It carries no translated text on purpose: the image generator only ships a Latin font.
- **One page per quote**, `/<lang>/quotes/<id>` (`app/[lang]/quotes/[id]/page.tsx`): the address a search for the quote's words, or a shared link, lands on. Title `Author: "start of the quote"` (60 characters at most, cut at a word), description the quote as far as it fits in 160, canonical to itself, hreflang for the 8 languages. It shows the quote, its source and original wording, and up to 3 more quotes of the same author and 3 of the same topic (links in both directions). The id stays opaque (`q_` and 10 letters or digits); an id that is well formed but unknown is a 404, a malformed one is a probe for the abuse guard.
- **Descriptions are made from the data.** An author or topic page's description ends on a quote of that page, in the page's language, cut to the room left (`describeWithQuote` in `lib/seo.ts`). The author's own one-line description is no longer used there: for many authors it is a generic sentence ("... is a notable figure in ..."), the same on dozens of pages.
- **Structured data** (`lib/seo.ts`, rendered by `components/seo/json-ld.tsx`; `lib/json-ld.ts` escapes `<` and the two JSON line terminators, tested): a quote page has a `BreadcrumbList` (Quotes, author, quote) and a schema.org `Quotation` (`text` as the visitor reads it, `inLanguage`, `creator` as a `Person`, or `spokenByCharacter` for a line spoken by a character of fiction or myth, `isBasedOn` the work, `about` the topic, `datePublished` the day it was added). The quotes list, each author and each topic have a `CollectionPage` whose `ItemList` points at the page of every quote shown. Nothing is described about a demo quote. There is deliberately no rating markup and no search action.
- **Search results can show a quote.** `data-nosnippet` is only on demo quotes (before, it was on every quote, which told search engines never to show a real one).
- **Lists are stable and complete.** `/quotes` lists every quote, newest first, 50 a page (`?page=N`), in the same order on every visit (it used to be a new random 50 each time, so a crawler saw a different page on each visit and most quotes were unreachable from it). Author and topic pages page the same way (before they stopped at 50 quotes: 16 of Jane Austen's and 12 of the "love" topic were on no page).
- **Thin pages stay out.** An author or topic page is offered to search engines only with `MIN_QUOTES_TO_INDEX` real quotes or more (see Topics and Authors); quote pages always are, unless the quote is a demo one.
- `sitemap.xml` (`sitemapPages` in `lib/seo.ts`, read through `catalogueIndex()` in the repository): the 8 language homes and creator pages, every real quote, the authors and topics that qualify and the lists. `lastmod` is the day the data says (a quote's day of addition, an author's or a topic's newest quote) and absent for the home page and the creator, because a date that changes on every build tells crawlers nothing. `/` is not listed, it redirects. One file holds 50,000 URLs at most: with 8 languages that is about 6,000 pages, and `sitemapPages` keeps the newest quotes when it is exceeded. Past that, split the sitemap (`generateSitemaps`).
- The home pages, the creator, the lists, the quote pages and the authors and topics that qualify are indexed. The home, quotes, authors and topics descriptions no longer say the library is being prepared or holds demo quotes.
- Images: none to optimize. The visuals are SVG and CSS. The fonts are the only sizeable download (see Design). There is no share image per quote yet (the image generator only ships a Latin font).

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

- **One notice, not eight labels.** A single line at the very top says what is not finished yet (the library; the creator is an early version). It replaced a "Soon" label on every disabled element, which made the page feel unfinished. The planned navigation items are plain muted text, hidden on a phone where they would only take a row; the search box on the home page opens the search page (see Search).
- **The product is shown, not explained.** The first screen has the headline, one action ("Create a visual") and a large poster: the demo quote set as the image the visual creator makes. The same `QuoteTile` draws the poster and the three styles and formats of the preview.
- **A header you keep.** One row, stuck to the top while scrolling, with a two-letter language code on a phone so it fits from 360 px (it wraps below that rather than overflow).
- **Easier to read.** Nothing below 13 px, larger quotes, and an icon for each customization so the list can be scanned.

- **Contrast**: every text pair meets WCAG AA, and `lib/design.test.ts` reads the colour tokens from `globals.css` and fails if one drops below 4.5:1 (it also checks that the two copies of the dark theme match).
- **Fonts** (self-hosted by `next/font`, nothing fetched by a browser from Google): Newsreader (serif) and Instrument Sans, `latin` subset only, upright only: about 85 KB on a first visit. The Arabic faces (Noto Naskh Arabic, Noto Sans Arabic) are used only on `/ar`; Chinese uses system fonts. Three mistakes were made and fixed on the way, and are worth not repeating: an unused italic, the `latin-ext` subset (preloaded for every visitor) and the Arabic faces being triggered on every page by the word "العربية" in the language list. Together they were 705 KB.
- **Arabic font stack**: on `/ar` the Arabic face comes first, because each Latin face brings a size-adjusted Arial fallback and Arial has Arabic glyphs. See `globals.css`.
- **Accessibility**: skip link, landmarks, one `h1`, `lang` on every foreign-language fragment, visible focus, `prefers-reduced-motion`, the decorative visuals hidden from screen readers (avatars and topic pictures are decoration: the name is always beside them), and the search box is a real `<form role="search">` with a label.
- **No inline `style` attributes** anywhere: the CSP would block them. Use classes.

## Deploying

```bash
git pull && npm install && npm run db:migrate && npm run build
pm2 start ecosystem.config.js      # or: pm2 restart quotes
```

`db:migrate` runs as the owner (`MIGRATION_DATABASE_URL` in the shell or in `.env.migration`, see "Two database roles"); the site runs as the limited role in `DATABASE_URL`. With a single role, `DATABASE_URL` serves both and nothing else changes.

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

Behind Cloudflare, `cf-connecting-ip` is used first. After a deploy, check: `curl -I https://quotes.codigone.com/` (307 to a language), the CSP header on `/en`, and that `https://quotes.codigone.com/sitemap.xml` lists 16 URLs (8 homes, 8 creator pages). Then submit the sitemap in Search Console. Once the site reads a database, the sitemap also lists every topic and author that holds a published quote, so it is much longer than 16 URLs.

### First deploy with a database (once)

A site without `DATABASE_URL` shows the bundled demo data. To move to PostgreSQL, run these on the server, as the user that owns the site (not root, or the files it writes belong to root):

1. Create an empty database and an owner role for it (`sudo -u postgres psql`, then `CREATE ROLE quotes_owner LOGIN PASSWORD '...'; CREATE DATABASE quotes OWNER quotes_owner;`), and put the owner's URL in `.env.migration` as `MIGRATION_DATABASE_URL` (edit the file, do not type the password in a command: it would stay in the shell history).
2. `git pull && npm install && npm run db:migrate` creates the tables.
3. `npm run db:roles -- setup` makes the limited role and prints its URL once: put it in `DATABASE_URL` (`.env`). The owner above cannot create roles, so give it that power for this one step and take it back after, whatever the result: `sudo -u postgres psql -c "ALTER ROLE quotes_owner CREATEROLE;"`, then the command, then `sudo -u postgres psql -c "ALTER ROLE quotes_owner NOCREATEROLE;"`. (`db:roles -- rotate` needs the same two lines around it.)
4. In `.env` also: `AUTH_SECRET` (at least 32 random characters, or the visitor accounts stay off), the `MAIL_*` variables (without them the accounts are off in production), and a new `DATA_ENCRYPTION_KEY` (`npm run admin -- key`). Never copy a key or a password from one machine to another through the repository.
5. **The catalogue comes from the repository**, no file to transfer: the files in `data/` are the catalogue, and the importer is idempotent.

   ```bash
   npm run db:import -- data/catalogue-themes.v1.json
   npm run db:import -- data/catalogue-authors.v1.json
   npm run db:import -- data/catalogue-quotes.v1.json
   npm run db:import -- data/catalogue-quotes.v2.json
   npm run db:import -- data/catalogue-quotes.v3.json
   npm run db:import -- data/catalogue-quotes.v4.json   # 20 more quotes
   npm run db:import -- data/catalogue-quotes.v5.json   # 156 quotes for authors who had none
   npm run db:import -- data/catalogue-quotes.v6.json   # 111 second quotes
   npm run db:import -- data/catalogue-quotes.v7.json   # 68 lines of manga characters
   npm run db:import -- data/catalogue-quotes.v8.json   # 87 more lines and 30 new manga characters
   ```

   That gives 512 themes, 2,838 authors and 751 quotes (664 without the last file, 596 without the last two), all published. Loading the first five files into an empty database gives exactly the catalogue that was built from them on the development machine (same themes, authors and quotes, content for content; only the `added_at` day differs). Add `--dry-run` to any of them to see what would happen.
6. `npm run admin -- create you@example.com` makes the administrator on the server, with its own password and its own second factor.
7. `npm run build && pm2 restart quotes`, then `npm run db:roles -- check`.

The visitors' accounts, their creations and the audit trail of a test database are not carried over: they belong to that database. If the catalogue was **edited in the back office** and the changes are not in `data/`, copy it with `pg_dump --data-only --no-owner --no-privileges --no-comments --table=public.themes --table=public.authors --table=public.quotes` and load the file with `psql -v ON_ERROR_STOP=1 --single-transaction -f file.sql` into the empty tables instead of step 5 (remove the `SET transaction_timeout`, `\restrict` and `\unrestrict` lines a recent `pg_dump` writes if the server's PostgreSQL or `psql` is older).

## Structure

```
proxy.ts                    Abuse guard, / redirect, 404 rewrite, CSP nonce and language for the page; back office headers
app/layout.tsx              <html lang dir>, fonts, theme script, optional Analytics
app/[lang]/                 Language layout (header, footer) and the home page
app/not-found.tsx           The only 404 page, in the visitor's language
app/api/quotes/             List and by-id routes, validated and rate limited
app/admin/                  The back office: sign-in, dashboard, quotes, authors, themes, import, public links, reviews, activity (Server Actions in actions.ts)
app/api/admin/              Import, author/theme lookup and sample files, for the back office only
app/api/account/thumb/      A creation's thumbnail, only to its owner
app/c/[slug]/image/         The public image of a published creation (cached, never indexed)
app/[lang]/{login,register,verify,forgot-password,reset-password,account,c}/   The visitor pages; Server Actions in app/account-actions.ts
components/account/         Forms, shell and settings for those pages, and the two-tab navigation with Sign out
public/                     sw.js, offline.html/css/js, icons/ (the app); catalogue-import.example.json
app/{robots,sitemap}.ts     SEO files; icon.svg, favicon.ico, apple-icon, opengraph-image
components/site/            Notice banner, header, footer, logo, language menu, theme toggle, account menu, phone bar, install/PWA, Analytics
components/home/            The sections of the home page
components/quote/           A quote as text (QuoteBlock) and as a poster (QuoteTile)
components/create/          The visual creator: state and canvas, tabs and controls
components/topics/          The icon and the drawn picture of each topic
components/search/          The search box (home page and search page)
app/[lang]/search/          The search page
lib/topics/                 The picture of a topic: colour and shapes from its slug and category
app/[lang]/create/          The creator page (server component: texts and quotes)
app/[lang]/topics/          The topics list and one page per topic
app/[lang]/authors/         The authors list and one page per author
lib/i18n/                   Languages, negotiation, typography, dictionaries
lib/authors/                Wikidata matching and the picture licence rules (wikidata.ts), the portrait records the site reads (portraits.ts), the AniList thumbnails of manga characters (characters.ts, anilist.ts)
lib/storage/                AWS Signature V4 and the few S3 calls the scripts need (no SDK)
components/author/          The portrait of an author with its credit, and the small avatar (or monogram) for lists
data/author-portraits.json  Which picture each author has, where it is, whose it is (written by authors:images --publish)
data/character-images.json  The AniList thumbnail of each manga character and the AniList ids taken down (written by characters:images)
lib/quotes/                 Quote and author shape, demo data, repository (the PostgreSQL seam), topics, authors, search (search.ts)
lib/visual/                 The creator's logic: formats, line breaking, options, the pure image spec, the canvas drawing, the size of a photo read from its header, the activity figures (activity.ts) and the chart arithmetic (chart.ts)
lib/security/               Client address, rate limit, abuse score, log, validation, CSP, Turnstile, the vault that encrypts secrets (vault.ts)
lib/admin/                  Passwords, second factor, sessions, sign-in, the catalogue queries, forms, CSV reader and import (and the variant index), what the dashboard says about the setup (security.ts)
lib/account/                Visitors: sign-up, codes, sessions, e-mail, creations, collections, public links (service.ts and creations.ts are plain functions over a pool), image-safety.ts (rebuilds every image sent)
lib/db/                     Pool (and the owner's), migrations list, repository, JSON import, field checks shared by every way of writing, the two roles (roles.ts), checking a quote against its Project Gutenberg text (gutenberg.ts)
scripts/                    authors:images (portraits from Wikidata and Commons to S3), authors:avatars (the small squares for lists), characters:images (AniList thumbnails of manga characters), s3:check, db:migrate, db:roles (the application's role), db:import, quotes:verify (checks quotes against Project Gutenberg), admin (accounts and the encryption key), test-db (tests that need PostgreSQL)
db/migrations/              The schema, one file per step; applied once each and recorded in `schema_migrations` (lib/db/migrate.ts)
lib/{seo,site,analytics,theme}.ts
```

Logic lives in `lib/` as plain TypeScript with unit tests (645, `npm test`), and `proxy.ts` only wires it together. A further 192 tests need a PostgreSQL server (`npm run test:db`): each file creates a schema of its own (`qtest_...`), runs the migrations in it and drops it, so real rows are never read or written. Creating a schema is what the application's role cannot do, so these tests connect as the owner: `TEST_DATABASE_URL`, else `MIGRATION_DATABASE_URL` (the shell or `.env.migration`), else `DATABASE_URL`.

## Things worth knowing

- **A `notFound()` thrown from a page does not work here.** In this app it makes Next.js fall back to a client-rendered error shell with no HTML in it, which crawlers cannot read. Unknown addresses are therefore routes that do not exist: `proxy.ts` rewrites every address the site does not have (`/about`, `/fr/nothing`, `/en/topics/nothing`) to `/<language>/not-found`, and `app/not-found.tsx` renders the 404. Do not add a catch-all route or `dynamicParams = false` to `app/[lang]`.
- **Next.js refuses a relative `Location`** in a proxy redirect (`Invalid URL`): the redirect from `/` is absolute, built on the request's host.
- **Switching language is a full page load** (a plain link, not `next/link`): a client-side navigation would keep the root layout and its old `lang` and `dir`.
- **Tests run on Node's type stripping**, which only supports erasable syntax: no constructor parameter properties, no `enum`.
- **Turbopack's build cache is off** (`turbopackFileSystemCacheForBuild: false` in `next.config.ts`). It once served a stylesheet without the Tailwind classes that a build had just added, which would have shipped a page missing part of its styling; `.next/cache` persists between deploys on the server. The site builds in about ten seconds anyway.
- **An unknown or new page needs three places.** Add it to `PAGE_PATHS` in `lib/site.ts` and the abuse guard, the sitemap, the language menu and the hreflang all follow. Without it, each visit would count as a probe and a visitor would be put on hold after about thirty.
- **Migrations are recorded, not replayed.** `npm run db:migrate` used to run every file each time. That fails on a database with data: 003 narrows the category check of `authors` to eleven values, and an author in one of the twelve that 004 added then breaks it. `lib/db/migrate.ts` keeps the names it has run in `schema_migrations`, runs each file and its record in one transaction, and takes an advisory lock so two deploys cannot overlap. A database from before the table existed is recognised by what its schema really has (the column added by 002, the words `manga` and `mythology` in the check) and those files are recorded, not run. Never edit a migration that has been applied somewhere: add the next one.
- **A `date` column is read as text.** The driver would build a JavaScript `Date` at local midnight, and `toISOString()` (UTC) then gives the day before on any server east of Greenwich: every quote showed one day early. `lib/db/pool.ts` keeps dates as `YYYY-MM-DD`.
- **A `__Host-` cookie can only be removed with its attributes.** `cookies().delete()` sends no `Secure`, and the browser ignores a change to such a cookie that lacks it, so the cookie survived sign-out. `endSession` sets it again, empty and expired, with the same attributes.
- **The proxy keeps a copy of each request body, silently cut at `proxyClientMaxBodySize`** (10 MB by default): a longer upload would arrive truncated. It is set to 12 MB and the import endpoint refuses anything over 10 MiB, so a file is read whole or refused.
- **`ON DELETE RESTRICT` is error 23001, not 23503** (foreign-key violation, which `NO ACTION` gives). Deleting an author who still has quotes is caught on both.
- **The same text must come out on the server and in the browser.** Wherever a client component prints something computed from locale data, the two must agree or React reports a hydration mismatch (#418). ICU is not identical everywhere: Node names "lzh" in French, Chrome answers with the bare code. `languageName` therefore has a written table (`WRITTEN_NAMES` in `lib/i18n/format.ts`) that wins over ICU; add a language there when a quote is added in one that an engine may not know.
- **Copy to the clipboard before opening a tab.** After `window.open` the page no longer has focus and `navigator.clipboard.writeText` is refused, so the TikTok and YouTube buttons copy first, with `document.execCommand("copy")` (synchronous, inside the click) and the async API as a second try.
- **React 19 resets a form after its action, even when the server refused it.** The visitor forms therefore get the non-secret values back from the action (`state.values`: name, e-mail) and use them as `defaultValue`, so a mistyped password does not empty the name and address. Passwords are always retyped.
- **A Server Action body is limited to 1 MB by default.** Publishing sends a PNG, so `serverActions.bodySizeLimit` is 3 MB (`next.config.ts`); the route that serves a public image replaces nothing of the proxy's headers (an early return in `proxy.ts`), or its own cache headers would be overwritten.
- **A `next` address after sign-in is checked twice** (`safeNext`): it must start with a language and, after the URL is normalised, still start with it. `/en/../../evil` is `/evil` once normalised.
- **Accents that became `?` in the third catalogue file.** `data/catalogue-quotes.v3.json` was written through a channel that replaced every non-ASCII letter of its French, Spanish, German, Italian and Portuguese translations by `?` (`Gl?ck`, `n?o`, `C?est`; Arabic and Chinese were fine), and the rows imported from it carried the damage into the library and onto every image made from them: 303 translations in 75 quotes. The file is repaired (word by word from a written table, each `?` replaced by exactly one character of that language, and the result read through), and **migration 008** repairs the rows already imported: a translation is replaced only while it is still exactly the damaged text of that quote, so nothing edited since is touched, a database that never had the file is left alone, and running it again does nothing. Rehearsed on an exact copy of the real catalogue: 303 strings changed, no other column. Never edit a migration that has been applied: this one carries the damaged texts on purpose, they are what it looks for.
- **`next dev` rewrites `AGENTS.md`** from the scaffold (the `agentFeedback` option was removed from `next.config.ts`). Leave the file as committed.

## Before the site opens to the public

- [ ] Have the 8 translations read by native speakers.
- [ ] Write the legal pages the footer lists as "Soon": privacy policy (describing Analytics if it is on), terms, legal notice, contact. No legal entity, address or contact email has been invented: they must come from the owner.
- [ ] Create Quotes' GA4 property and set `NEXT_PUBLIC_GA_MEASUREMENT_ID`; decide on consent.
- [ ] Put real quotes in the library. Until then the site stays a presentation page.
- [ ] Set up the real search. The visual creator is an early version: it works with two demo quotes and any text a visitor writes, and gets the library when it exists.
- [ ] The privacy policy must also say that the creator counts, anonymously, each download and each first save (their settings, never the text, the image or who: no cookie, no address), and that a visitor's review is private until published and shown with the name they gave. Set `STATS_TIME_ZONE` to the time zone the figures should use.
- [ ] Visitor accounts hold e-mail addresses, names and what people create; public links publish images made by strangers. The privacy policy and terms must say so, with a contact for reports (the back office can withdraw a link, but someone has to be reading `/admin/creations`).
- [ ] Set `AUTH_SECRET` and the `MAIL_*` variables on the server, run `npm run db:migrate` (006 and 007), and check a real registration end to end with a real mailbox (the tests used a stand-in SMTP server).
- [ ] On the server: `npm run admin -- key` and put the result in `DATA_ENCRYPTION_KEY` (keep a copy in a password manager), then `npm run admin -- encrypt-secrets`; and `npm run db:roles -- setup` with the owner's URL in `.env.migration`, then the printed URL in `DATABASE_URL`. The dashboard of the back office keeps warning until both are done. Neither has been run against the real database yet: the tests prove the behaviour on a throw-away copy, not on the server.
- [ ] Have the account pages' translations read too: they were written for this feature and checked only by the dictionary tests (same keys, placeholders, punctuation rules).
