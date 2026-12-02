import { LogoMark } from "@/components/site/logo";
import type { Locale } from "@/lib/i18n/config";
import { wrapQuote } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import type { QuoteView } from "@/lib/quotes/present";

type TileStyle = "paper" | "ink" | "clay";
type TileFormat = "square" | "portrait" | "story";

interface Tile {
  style: TileStyle;
  format: TileFormat;
  ratio: string;
  /** Column width and quote size are tuned per format: the narrow story needs larger type for its width. */
  size: string;
  quoteSize: string;
  frame: string;
}

/**
 * Same height, three widths: 1 : 0.8 : 0.5625 is exactly 1:1, 4:5 and 9:16 at equal height, so the
 * row reads as three formats of one picture. Classes are written out in full so Tailwind finds them.
 */
const TILES: Tile[] = [
  {
    style: "paper",
    format: "square",
    ratio: "1:1",
    size: "aspect-square",
    quoteSize: "text-[8.4cqw]",
    frame: "bg-[var(--tile-paper-bg)] text-[var(--tile-paper-fg)]",
  },
  {
    style: "ink",
    format: "portrait",
    ratio: "4:5",
    size: "aspect-[4/5]",
    quoteSize: "text-[9.6cqw]",
    frame: "bg-[var(--tile-ink-bg)] text-[var(--tile-ink-fg)]",
  },
  {
    style: "clay",
    format: "story",
    ratio: "9:16",
    size: "aspect-[9/16]",
    quoteSize: "text-[13cqw]",
    frame: "bg-[var(--tile-clay-bg)] text-[var(--tile-clay-fg)]",
  },
];

/**
 * A static illustration of the planned visual creator: one short quote set in three styles and
 * three formats. Nothing here is interactive, the tiles are hidden from screen readers (they
 * repeat a quote already on the page) and the text says plainly that the tool does not exist yet.
 */
export function VisualPreview({ view, locale, messages }: { view: QuoteView; locale: Locale; messages: Messages }) {
  const { preview } = messages;

  return (
    <section id="preview" aria-labelledby="preview-title" className="scroll-mt-4 border-t border-line bg-sunken">
      <div className="page-w py-16 sm:py-24">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h2 id="preview-title" className="max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
            {preview.title}
          </h2>
          <span className="badge">{preview.badge}</span>
        </div>
        <p className="mt-4 max-w-2xl text-muted">{preview.lead}</p>

        <div
          data-nosnippet
          className="mt-12 grid grid-cols-[1fr_0.8fr_0.5625fr] items-end gap-3 sm:gap-6"
        >
          {TILES.map((tile) => (
            <figure key={tile.style} className="min-w-0">
              <div aria-hidden="true" className={`@container ${tile.size} w-full overflow-hidden border border-line ${tile.frame}`}>
                <div className="flex h-full flex-col justify-between p-[9cqw]">
                  <LogoMark className="h-[11cqw] w-[11cqw] opacity-80" />
                  <p
                    lang={view.textLang}
                    className={`text-pretty font-serif leading-[1.22] ${tile.quoteSize}`}
                  >
                    {wrapQuote(view.text, locale)}
                  </p>
                  <p className="text-[4.6cqw] font-semibold">{view.author}</p>
                </div>
              </div>
              <figcaption className="mt-3 text-xs leading-snug text-muted sm:text-sm">
                <span className="font-semibold text-fg">{preview.styles[tile.style]}</span>
                <span className="block sm:inline">
                  <span className="hidden sm:inline">, </span>
                  {preview.formats[tile.format]} {tile.ratio}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>

        <p className="mt-8 max-w-2xl text-sm text-muted">{preview.caption}</p>
      </div>
    </section>
  );
}
