import { DEMO_AUTHORS, DEMO_QUOTES } from "./data.ts";
import type { Author, Quote, QuoteTheme } from "./types.ts";

export interface QuoteQuery {
  theme?: QuoteTheme;
  /** An author's slug. */
  author?: string;
  /** Results per page. Callers validate it first (lib/security/validate.ts caps it). */
  limit: number;
  /** 1-based. */
  page: number;
}

export interface QuotePage {
  items: Quote[];
  /** Whether a further page exists. The total is deliberately not exposed. */
  hasMore: boolean;
}

/**
 * Everything the app needs from the quote store. Today it reads a local file. To move to
 * PostgreSQL, write another object with these methods and return it from `getQuoteRepository`: no
 * page, route or component changes. Implementations must return published quotes only.
 */
export interface QuoteRepository {
  list(query: QuoteQuery): Promise<QuotePage>;
  findById(id: string): Promise<Quote | null>;
  /** The authors who have at least one published quote. */
  authors(): Promise<Author[]>;
  /** An author by slug, whether or not they have a published quote yet; null when there is none. */
  findAuthor(slug: string): Promise<Author | null>;
}

function published(): Quote[] {
  return DEMO_QUOTES.filter((quote) => quote.status === "published");
}

export const localQuoteRepository: QuoteRepository = {
  async list({ theme, author, limit, page }) {
    const matching = published().filter(
      (quote) => (theme === undefined || quote.theme === theme) && (author === undefined || quote.author.slug === author),
    );
    const start = (page - 1) * limit;
    return { items: matching.slice(start, start + limit), hasMore: matching.length > start + limit };
  },
  async findById(id) {
    return published().find((quote) => quote.id === id) ?? null;
  },
  async authors() {
    const slugs = new Set(published().map((quote) => quote.author.slug));
    return DEMO_AUTHORS.filter((author) => slugs.has(author.slug));
  },
  async findAuthor(slug) {
    return DEMO_AUTHORS.find((author) => author.slug === slug) ?? null;
  },
};

export function getQuoteRepository(): QuoteRepository {
  return localQuoteRepository;
}
