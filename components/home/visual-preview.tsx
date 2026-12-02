import { QuoteTile, type TileFormat, type TileStyle } from "@/components/quote/quote-tile";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import type { QuoteView } from "@/lib/quotes/present";
import { localePath } from "@/lib/site";

/**
 * Same height, three widths: 1 : 0.8 : 0.5625 is exactly 1:1, 4:5 and 9:16 at equal height, so the
 * row reads as three formats of one picture.
 */
const TILES: Array<{ style: TileStyle; format: TileFormat; ratio: string }> = [
  { style: "paper", format: "square", ratio: "1:1" },
  { style: "ink", format: "portrait", ratio: "4:5" },
  { style: "clay", format: "story", ratio: "9:16" },
];

/**
 * A static illustration of what the visual creator makes: one short quote set in three styles and
 * three formats, with a way into the creator itself. The tiles are pictures, not controls.
 */
export function VisualPreview({ view, locale, messages }: { view: QuoteView; locale: Locale; messages: Messages }) {
  const { preview } = messages;

  return (
    <section id="preview" aria-labelledby="preview-title" className="scroll-mt-16 border-t border-line bg-sunken">
      <div className="page-w py-16 sm:py-24">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h2 id="preview-title" className="max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
            {preview.title}
          </h2>
        </div>
        <p className="mt-4 max-w-2xl text-lg text-muted">{preview.lead}</p>

        <div data-nosnippet className="mt-12 grid grid-cols-[1fr_0.8fr_0.5625fr] items-end gap-3 sm:gap-6">
          {TILES.map((tile) => (
            <figure key={tile.style} className="min-w-0">
              <QuoteTile view={view} locale={locale} style={tile.style} format={tile.format} />
              <figcaption className="mt-3 text-sm leading-snug text-muted">
                <span className="font-semibold text-fg">{preview.styles[tile.style]}</span>
                <span className="block sm:inline">
                  <span className="hidden sm:inline">, </span>
                  {preview.formats[tile.format]} {tile.ratio}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <p className="max-w-2xl text-base text-muted">{preview.caption}</p>
          <a
            href={localePath(locale, "/create")}
            className="inline-flex h-12 items-center bg-accent px-7 text-base font-semibold text-on-accent hover:opacity-90"
          >
            {preview.cta}
          </a>
        </div>
      </div>
    </section>
  );
}
