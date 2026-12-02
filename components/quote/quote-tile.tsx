import { LogoMark } from "@/components/site/logo";
import type { Locale } from "@/lib/i18n/config";
import { wrapQuote } from "@/lib/i18n/format";
import type { QuoteView } from "@/lib/quotes/present";

export type TileStyle = "paper" | "ink" | "clay";
export type TileFormat = "square" | "portrait" | "story";

/**
 * Classes are written out in full so Tailwind finds them. The quote size is tuned per format: a
 * narrow story needs larger type for its width. `cqw` is a percentage of the tile's own width.
 */
const STYLES: Record<TileStyle, string> = {
  paper: "bg-[var(--tile-paper-bg)] text-[var(--tile-paper-fg)]",
  ink: "bg-[var(--tile-ink-bg)] text-[var(--tile-ink-fg)]",
  clay: "bg-[var(--tile-clay-bg)] text-[var(--tile-clay-fg)]",
};

const FORMATS: Record<TileFormat, { aspect: string; quote: string }> = {
  square: { aspect: "aspect-square", quote: "text-[8.4cqw]" },
  portrait: { aspect: "aspect-[4/5]", quote: "text-[9.2cqw]" },
  story: { aspect: "aspect-[9/16]", quote: "text-[13cqw]" },
};

/**
 * A quote set as the image the visual creator will make: a poster with the mark, the quote and the
 * author. It is an illustration, not a control: hidden from screen readers (the same quote is on the
 * page as text), and the tool it previews does not exist yet.
 */
export function QuoteTile({
  view,
  locale,
  style,
  format,
}: {
  view: QuoteView;
  locale: Locale;
  style: TileStyle;
  format: TileFormat;
}) {
  const { aspect, quote } = FORMATS[format];

  return (
    <div aria-hidden="true" className={`@container ${aspect} w-full overflow-hidden border border-line ${STYLES[style]}`}>
      <div className="flex h-full flex-col justify-between p-[9cqw]">
        <LogoMark className="h-[11cqw] w-[11cqw]" />
        <p lang={view.textLang} className={`text-pretty font-serif leading-[1.22] ${quote}`}>
          {wrapQuote(view.text, locale)}
        </p>
        <p className="text-[4.6cqw] font-semibold">{view.author}</p>
      </div>
    </div>
  );
}
