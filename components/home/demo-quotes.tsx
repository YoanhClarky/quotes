import { QuoteBlock } from "@/components/quote/quote-block";
import { ArrowIcon } from "@/components/site/icons";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import type { QuoteView } from "@/lib/quotes/present";
import { localePath } from "@/lib/site";

/** The two demo quotes, labelled as demo content so they are not mistaken for the library. */
export function DemoQuotes({ views, locale, messages }: { views: QuoteView[]; locale: Locale; messages: Messages }) {
  const { demo } = messages;

  return (
    <section id="demo" aria-labelledby="demo-title" className="scroll-mt-16 border-t border-line">
      <div className="page-w py-16 sm:py-24">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <h2 id="demo-title" className="max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
            {demo.title}
          </h2>
          <span className="badge">{demo.badge}</span>
        </div>
        <p className="mt-4 max-w-2xl text-lg text-muted">{demo.notice}</p>
        <ul className="mt-4 flex flex-wrap gap-x-8 gap-y-1">
          {([["/topics", messages.header.nav.topics], ["/authors", messages.header.nav.authors]] as const).map(([page, label]) => (
            <li key={page}>
              <a
                href={localePath(locale, page)}
                className="inline-flex min-h-11 items-center gap-2 font-medium text-fg underline-offset-4 hover:text-accent hover:underline"
              >
                {label}
                <ArrowIcon width={18} height={18} className="rtl:-scale-x-100" />
              </a>
            </li>
          ))}
        </ul>

        {/* The one-pixel gap shows the line colour through: hairlines between the quotes, no cards. */}
        <div className="mt-12 grid gap-px border border-line bg-line md:grid-cols-2">
          {views.map((view) => (
            <QuoteBlock key={view.id} view={view} locale={locale} messages={messages} />
          ))}
        </div>
      </div>
    </section>
  );
}
