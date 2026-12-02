import type { Locale } from "@/lib/i18n/config";
import { formatOrdinal } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";

/** What the visual creator is planned to let people change. A list of intentions, written as such. */
export function Customize({ locale, messages }: { locale: Locale; messages: Messages }) {
  const { customize } = messages;
  const items = [
    customize.styles,
    customize.typography,
    customize.colours,
    customize.formats,
    customize.languages,
    customize.credit,
  ];

  return (
    <section id="customize" aria-labelledby="customize-title" className="scroll-mt-4 border-t border-line">
      <div className="page-w py-16 sm:py-24">
        <h2 id="customize-title" className="max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
          {customize.title}
        </h2>
        <p className="mt-4 max-w-2xl text-muted">{customize.lead}</p>

        <ol className="mt-12 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, index) => (
            <li key={item.title} className="bg-bg p-6 sm:p-8">
              <span className="text-xs font-semibold text-accent" aria-hidden="true">
                {formatOrdinal(index + 1, locale)}
              </span>
              <h3 className="mt-5 font-serif text-xl leading-snug">{item.title}</h3>
              <p className="mt-2 text-pretty text-muted">{item.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
