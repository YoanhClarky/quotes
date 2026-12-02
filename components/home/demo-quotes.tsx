import { QuoteBlock } from "@/components/quote/quote-block";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import type { QuoteView } from "@/lib/quotes/present";

/** The two demo quotes, labelled as demo content so they are not mistaken for the library. */
export function DemoQuotes({ views, locale, messages }: { views: QuoteView[]; locale: Locale; messages: Messages }) {
  const { demo } = messages;

  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-4 border-t border-line">
      <div className="page-w py-16 sm:py-24">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h2 id="demo-title" className="max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
            {demo.title}
          </h2>
          <span className="badge">{demo.badge}</span>
        </div>
        <p className="mt-4 max-w-2xl text-muted">{demo.notice}</p>

        {/* The one-pixel gap shows the line colour through: hairlines between the quotes, no cards. */}
        <div className="mt-12 grid gap-px border border-line bg-line md:grid-cols-2">
          {views.map((view, index) => (
            <QuoteBlock key={view.id} view={view} index={index} locale={locale} messages={messages} />
          ))}
        </div>
      </div>
    </section>
  );
}
