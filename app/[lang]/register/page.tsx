import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AuthShell } from "@/components/account/auth-shell";
import { RegisterForm } from "@/components/account/forms";
import { currentUser } from "@/lib/account/auth";
import { signupsOpen } from "@/lib/account/config";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";
import { localePath } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/register">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/register", { title: account.register.metaTitle, description: account.register.metaDescription }, false);
}

export default async function RegisterPage({ params }: PageProps<"/[lang]/register">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  if (await currentUser()) redirect(localePath(lang, "/account"));

  const { account } = await getMessages(lang);
  const t = account.register;

  return (
    <AuthShell id="register-title" title={t.title} lead={t.lead} notice={signupsOpen() ? null : t.closed}>
      {signupsOpen() ? (
        <RegisterForm
          lang={lang}
          labels={{ name: account.nameLabel, email: account.emailLabel, password: account.passwordLabel, passwordHint: account.passwordHint, submit: t.submit, working: account.working, haveAccount: t.haveAccount, signIn: t.signIn }}
          loginHref={localePath(lang, "/login")}
        />
      ) : (
        <p className="mt-8 text-sm">
          <a href={localePath(lang, "/login")} className="font-semibold underline underline-offset-4 hover:text-accent">
            {t.signIn}
          </a>
        </p>
      )}
    </AuthShell>
  );
}
