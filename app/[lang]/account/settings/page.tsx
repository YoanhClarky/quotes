import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { signOutEverywhereAction } from "@/app/account-actions";
import { AccountNav } from "@/components/account/account-nav";
import { DeleteAccountForm, NameForm, PasswordForm } from "@/components/account/settings-forms";
import { InstallSection } from "@/components/site/pwa";
import { requireUser } from "@/lib/account/auth";
import { isLocale } from "@/lib/i18n/config";
import { localePath } from "@/lib/site";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/account/settings">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/account/settings", { title: account.settings.metaTitle, description: account.settings.title }, false);
}

const secondary = "inline-flex h-12 items-center justify-center border border-fg px-6 text-base font-semibold hover:bg-fg hover:text-bg";

export default async function SettingsPage({ params }: PageProps<"/[lang]/account/settings">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const user = await requireUser(lang, "/account/settings");
  const { account } = await getMessages(lang);
  const t = account.settings;
  const initial = (Array.from(user.displayName.trim())[0] ?? "?").toLocaleUpperCase();

  return (
    <section aria-labelledby="settings-title">
      <div className="page-w pb-16 pt-2 sm:pb-28 sm:pt-6">
        <AccountNav lang={lang} current="profile" labels={{ label: account.nav.label, creations: account.nav.creations, profile: account.nav.profile, signOut: t.signOut }} />
        <h1 id="settings-title" className="mt-6 text-balance font-serif text-[clamp(1.75rem,4.6vw,3.25rem)] font-medium leading-[1.05] tracking-tight">
          {t.title}
        </h1>
        <div className="mt-5 flex items-center gap-4">
          <span aria-hidden="true" className="grid size-16 shrink-0 place-items-center bg-accent font-serif text-3xl font-medium leading-none text-on-accent">
            {initial}
          </span>
          <div className="min-w-0">
            <p className="break-words text-lg font-semibold leading-snug">{user.displayName}</p>
            <p className="break-all text-base text-muted">{user.email}</p>
          </div>
        </div>

        <div className="mt-10 grid max-w-xl gap-12">
          <section aria-labelledby="settings-profile" className="space-y-4">
            <h2 id="settings-profile" className="font-serif text-2xl leading-snug">
              {t.profileTitle}
            </h2>
            <NameForm lang={lang} name={user.displayName} labels={{ name: account.nameLabel, save: t.saveName, working: account.working }} />
          </section>

          <section aria-labelledby="settings-password" className="space-y-4 border-t border-line pt-10">
            <h2 id="settings-password" className="font-serif text-2xl leading-snug">
              {t.passwordTitle}
            </h2>
            <PasswordForm lang={lang} labels={{ current: t.currentPassword, next: t.newPassword, hint: account.passwordHint, submit: t.changePassword, working: account.working }} />
          </section>

          <section aria-labelledby="settings-sessions" className="space-y-4 border-t border-line pt-10">
            <h2 id="settings-sessions" className="font-serif text-2xl leading-snug">
              {t.sessionsTitle}
            </h2>
            <p className="text-base text-muted">{t.sessionsText}</p>
            <form action={signOutEverywhereAction}>
              <input type="hidden" name="lang" value={lang} />
              <button type="submit" className={secondary}>
                {t.signOutAll}
              </button>
            </form>
          </section>

          <section aria-labelledby="settings-review" className="space-y-4 border-t border-line pt-10">
            <h2 id="settings-review" className="font-serif text-2xl leading-snug">
              {account.review.profileTitle}
            </h2>
            <p className="text-base text-muted">{account.review.profileText}</p>
            <a href={localePath(lang, "/account/review")} className={secondary}>
              {account.review.menuLabel}
            </a>
          </section>

          <InstallSection
            title={account.app.title}
            text={account.app.text}
            labels={{ install: account.app.install, ios: account.app.ios, installed: account.app.installed }}
            className="space-y-4 border-t border-line pt-10"
            headingClassName="font-serif text-2xl leading-snug"
            textClassName="text-base text-muted"
            buttonClassName={secondary}
          />

          <section aria-labelledby="settings-danger" className="space-y-4 border-t border-line pt-10">
            <h2 id="settings-danger" className="font-serif text-2xl leading-snug text-accent">
              {t.dangerTitle}
            </h2>
            <p className="text-base text-muted">{t.dangerText}</p>
            <DeleteAccountForm lang={lang} confirmMessage={t.deleteConfirm} labels={{ password: t.deletePassword, submit: t.deleteButton, working: account.working }} />
          </section>
        </div>
      </div>
    </section>
  );
}
