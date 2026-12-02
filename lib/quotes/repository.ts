import { DEMO_QUOTES } from "./data.ts";
import type { Quote, QuoteTheme } from "./types.ts";

export interface QuoteQuery {
  theme?: QuoteTheme;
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
 * PostgreSQL, write another object with these two methods and return it from `getQuoteRepository`:
 * no page, route or component changes. Implementations must return published quotes only.
 */
export interface QuoteRepository {
  list(query: QuoteQuery): Promise<QuotePage>;
  findById(id: string): Promise<Quote | null>;
}

function published(): Quote[] {
  return DEMO_QUOTES.filter((quote) => quote.status === "published");
}

export const localQuoteRepository: QuoteRepository = {
  async list({ theme, limit, page }) {
    const matching = published().filter((quote) => theme === undefined || quote.theme === theme);
    const start = (page - 1) * limit;
    return { items: matching.slice(start, start + limit), hasMore: matching.length > start + limit };
  },
  async findById(id) {
    return published().find((quote) => quote.id === id) ?? null;
  },
};

export function getQuoteRepository(): QuoteRepository {
  return localQuoteRepository;
}
