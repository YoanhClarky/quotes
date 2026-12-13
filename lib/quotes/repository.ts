import { DEMO_AUTHORS, DEMO_QUOTES } from "./data.ts";
import { getMessages } from "../i18n/messages.ts";
import { LOCALES, type Locale } from "../i18n/config.ts";
import {
  pickLocalized,
  QUOTE_THEMES,
  type Author,
  type AuthorCategory,
  type Quote,
  type QuoteTheme,
  type Theme,
} from "./types.ts";
import { databaseConfigured } from "../db/pool.ts";
import { postgresQuoteRepository } from "../db/repository.ts";

export interface QuoteQuery {
  theme?: QuoteTheme;
  /** An author's slug. */
  author?: string;
  /** Results per page. Callers validate it first (lib/security/validate.ts caps it). */
  limit: number;
  /** 1-based. */
  page: number;
  /** Randomize the result order instead of sorting newest first. */
  random?: boolean;
}

export interface QuotePage {
  items: Quote[];
  /** Whether a further page exists. The total is deliberately not exposed. */
  hasMore: boolean;
}

export interface AuthorCatalogueEntry {
  author: Author;
  quoteCount: number;
}

export interface ThemeCatalogueEntry extends Theme {
  quoteCount: number;
  hasRealQuotes: boolean;
  hasDemoQuotes: boolean;
}

export interface CatalogueStats {
  authors: number;
  quotes: number;
  realQuotes: number;
  categories: Record<string, { authors: number; quotes: number }>;
}

/** What the sitemap needs, and nothing else: addresses and days, never the text of a quote. */
export interface CatalogueIndex {
  /** Every published, non-demo quote: its id and the day it was added, newest first. */
  quotes: Array<{ id: string; addedAt: string }>;
  /** The authors who hold at least one such quote: how many, and the day the newest was added. */
  authors: Array<{ slug: string; quoteCount: number; lastAdded: string }>;
  /** The same for topics. */
  themes: Array<{ slug: string; quoteCount: number; lastAdded: string }>;
}

/**
 * Everything the app needs from the quote store. Today it reads a local file. To move to
 * PostgreSQL, write another object with these methods and return it from `getQuoteRepository`: no
 * page, route or component changes. Implementations must return published quotes only.
 */
export interface QuoteRepository {
  list(query: QuoteQuery): Promise<QuotePage>;
  findById(id: string): Promise<Quote | null>;
  /** Every published quote, newest first: what search reads. Not for pages, which are paged through `list`. */
  publishedQuotes(): Promise<Quote[]>;
  /** All registered authors, including those without a published quote. */
  registeredAuthors(): Promise<Author[]>;
  authorCatalogue(options: { category: AuthorCategory; locale: Locale; limit: number; page: number }): Promise<{ items: AuthorCatalogueEntry[]; hasMore: boolean }>;
  catalogueStats(): Promise<CatalogueStats>;
  /** The authors who have at least one published quote. */
  authors(): Promise<Author[]>;
  /** Authors who have at least one published, non-demo quote. */
  realAuthors(): Promise<Author[]>;
  /** An author by slug, whether or not they have a published quote yet; null when there is none. */
  findAuthor(slug: string): Promise<Author | null>;
  /** All registered themes, including those without a published quote. */
  registeredThemes(): Promise<Theme[]>;
  /** All themes and their published-quote counts, returned in one catalogue query. */
  themeCatalogue(): Promise<ThemeCatalogueEntry[]>;
  findTheme(slug: string): Promise<Theme | null>;
  /** The real quotes, authors and topics with the day each last changed: the sitemap's whole input. */
  catalogueIndex(): Promise<CatalogueIndex>;
}

function published(): Quote[] {
  return DEMO_QUOTES.filter((quote) => quote.status === "published");
}

function shuffle<T>(items: T[]): T[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled;
}

async function localThemes(): Promise<Theme[]> {
  const dictionaries = await Promise.all(LOCALES.map(async (locale) => [locale, await getMessages(locale)] as const));
  return QUOTE_THEMES.map((slug) => {
    const name: Record<string, string> = {};
    const description: Record<string, string> = {};
    for (const [locale, messages] of dictionaries) {
      name[locale] = messages.themes[slug];
      description[locale] = messages.topics.descriptions[slug];
    }
    return { slug, name: name as Theme["name"], description: description as Theme["description"], category: "philosophy-and-ethics" };
  });
}

export const localQuoteRepository: QuoteRepository = {
  async list({ theme, author, limit, page, random }) {
    const matching = published().filter(
      (quote) => (theme === undefined || quote.theme === theme) && (author === undefined || quote.author.slug === author),
    );
    const ordered = random ? shuffle(matching) : matching;
    const start = (page - 1) * limit;
    return { items: ordered.slice(start, start + limit), hasMore: matching.length > start + limit };
  },
  async findById(id) {
    return published().find((quote) => quote.id === id) ?? null;
  },
  async publishedQuotes() {
    return [...published()].sort((a, b) => (a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : a.id.localeCompare(b.id)));
  },
  async registeredAuthors() {
    return [...DEMO_AUTHORS];
  },
  async authorCatalogue({ category, locale, limit, page }) {
    const authors = DEMO_AUTHORS.filter((author) => author.category === category).sort((a, b) =>
      pickLocalized(a.name, locale).localeCompare(pickLocalized(b.name, locale)),
    );
    const offset = (page - 1) * limit;
    return {
      items: authors.slice(offset, offset + limit).map((author) => ({
        author,
        quoteCount: published().filter((quote) => quote.author.slug === author.slug).length,
      })),
      hasMore: authors.length > offset + limit,
    };
  },
  async catalogueStats() {
    const categories: CatalogueStats["categories"] = {};
    for (const author of DEMO_AUTHORS) {
      categories[author.category] ??= { authors: 0, quotes: 0 };
      categories[author.category].authors++;
    }
    for (const quote of published()) categories[quote.author.category].quotes++;
    return {
      authors: DEMO_AUTHORS.length,
      quotes: published().length,
      realQuotes: published().filter((quote) => !quote.isDemo).length,
      categories,
    };
  },
  async authors() {
    const slugs = new Set(published().map((quote) => quote.author.slug));
    return DEMO_AUTHORS.filter((author) => slugs.has(author.slug));
  },
  async realAuthors() {
    const slugs = new Set(published().filter((quote) => !quote.isDemo).map((quote) => quote.author.slug));
    return DEMO_AUTHORS.filter((author) => slugs.has(author.slug));
  },
  async findAuthor(slug) {
    return DEMO_AUTHORS.find((author) => author.slug === slug) ?? null;
  },
  async registeredThemes() {
    return localThemes();
  },
  async themeCatalogue() {
    const themes = await localThemes();
    return themes.map((theme) => {
      const quotes = published().filter((quote) => quote.theme === theme.slug);
      return {
        ...theme,
        quoteCount: quotes.length,
        hasRealQuotes: quotes.some((quote) => !quote.isDemo),
        hasDemoQuotes: quotes.some((quote) => quote.isDemo),
      };
    });
  },
  async findTheme(slug) {
    return (await localThemes()).find((theme) => theme.slug === slug) ?? null;
  },
  async catalogueIndex() {
    const real = published()
      .filter((quote) => !quote.isDemo)
      .sort((a, b) => (a.addedAt < b.addedAt ? 1 : a.addedAt > b.addedAt ? -1 : a.id.localeCompare(b.id)));
    const group = (key: (quote: Quote) => string) => {
      const groups = new Map<string, { quoteCount: number; lastAdded: string }>();
      for (const quote of real) {
        const found = groups.get(key(quote));
        if (found === undefined) groups.set(key(quote), { quoteCount: 1, lastAdded: quote.addedAt });
        else {
          found.quoteCount++;
          if (quote.addedAt > found.lastAdded) found.lastAdded = quote.addedAt;
        }
      }
      return [...groups].map(([slug, value]) => ({ slug, ...value }));
    };
    return {
      quotes: real.map((quote) => ({ id: quote.id, addedAt: quote.addedAt })),
      authors: group((quote) => quote.author.slug),
      themes: group((quote) => quote.theme),
    };
  },
};

export function getQuoteRepository(): QuoteRepository {
  return databaseConfigured() ? postgresQuoteRepository : localQuoteRepository;
}
