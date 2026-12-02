import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { localePath } from "@/lib/site";

/** The 404 message, in one language, to sit inside the page shell. */
export function NotFoundContent({ locale, messages }: { locale: Locale; messages: Messages }) {
  const { notFound } = messages;

  return (
    <div className="page-w flex flex-1 flex-col items-start justify-center gap-6 py-24 sm:py-32">
      <p className="eyebrow">404</p>
      <h1 className="font-serif text-4xl leading-tight sm:text-5xl">{notFound.title}</h1>
      <p className="max-w-md text-lg text-muted">{notFound.text}</p>
      <a
        href={localePath(locale)}
        className="border border-fg px-5 py-3 text-sm font-semibold text-fg hover:bg-fg hover:text-bg"
      >
        {notFound.back}
      </a>
    </div>
  );
}
