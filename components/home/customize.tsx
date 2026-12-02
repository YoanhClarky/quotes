import { CreditIcon, FormatIcon, GlobeIcon, PaletteIcon, SwatchIcon, TypeIcon } from "@/components/site/icons";
import type { Messages } from "@/lib/i18n/messages";

/** What the visual creator is planned to let people change. A list of intentions, written as such, with an icon each to scan it. */
export function Customize({ messages }: { messages: Messages }) {
  const { customize } = messages;
  const items = [
    { icon: <PaletteIcon width={26} height={26} />, ...customize.styles },
    { icon: <TypeIcon width={26} height={26} />, ...customize.typography },
    { icon: <SwatchIcon width={26} height={26} />, ...customize.colours },
    { icon: <FormatIcon width={26} height={26} />, ...customize.formats },
    { icon: <GlobeIcon width={26} height={26} />, ...customize.languages },
    { icon: <CreditIcon width={26} height={26} />, ...customize.credit },
  ];

  return (
    <section id="customize" aria-labelledby="customize-title" className="scroll-mt-16 border-t border-line">
      <div className="page-w py-16 sm:py-24">
        <h2 id="customize-title" className="max-w-2xl text-balance font-serif text-3xl leading-tight sm:text-4xl">
          {customize.title}
        </h2>
        <p className="mt-4 max-w-2xl text-lg text-muted">{customize.lead}</p>

        <ul className="mt-12 grid gap-px border border-line bg-line sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <li key={item.title} className="bg-bg p-6 sm:p-8">
              <span className="text-accent">{item.icon}</span>
              <h3 className="mt-5 font-serif text-2xl leading-snug">{item.title}</h3>
              <p className="mt-2 text-pretty text-base text-muted">{item.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
