import { logoutAction } from "@/app/account-actions";
import type { Locale } from "@/lib/i18n/config";
import { localePath } from "@/lib/site";

export interface AccountNavLabels {
  label: string;
  creations: string;
  profile: string;
  signOut: string;
}

/**
 * The two parts of a signed-in person's space, and the way out. It sits at the top of both pages, so the
 * profile and signing out are one tap from the creations whatever the screen: on a phone they are not
 * hidden in a menu to look for. Signing out is a form post, so it works without JavaScript.
 */
export function AccountNav({ lang, current, labels }: { lang: Locale; current: "creations" | "profile" | null; labels: AccountNavLabels }) {
  const tab = "relative inline-flex min-h-12 items-center border-b-2 border-transparent text-[0.9375rem] font-medium text-muted hover:text-fg aria-[current=page]:border-accent aria-[current=page]:font-semibold aria-[current=page]:text-fg";
  return (
    <nav aria-label={labels.label} className="flex flex-wrap items-center justify-between gap-x-6 border-b border-line">
      <ul className="flex gap-6">
        <li>
          <a href={localePath(lang, "/account")} aria-current={current === "creations" ? "page" : undefined} className={tab}>
            {labels.creations}
          </a>
        </li>
        <li>
          <a href={localePath(lang, "/account/settings")} aria-current={current === "profile" ? "page" : undefined} className={tab}>
            {labels.profile}
          </a>
        </li>
      </ul>
      <form action={logoutAction}>
        <input type="hidden" name="lang" value={lang} />
        <button type="submit" className="inline-flex min-h-12 items-center text-[0.9375rem] font-medium text-fg underline-offset-4 hover:text-accent hover:underline">
          {labels.signOut}
        </button>
      </form>
    </nav>
  );
}
