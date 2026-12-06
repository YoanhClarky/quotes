import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { AuthShell } from "@/components/account/auth-shell";
import { LoginForm } from "@/components/account/forms";
import { currentUser } from "@/lib/account/auth";
import { safeNext } from "@/lib/account/redirects";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";
import { localePath } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/login">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/login", { title: account.login.metaTitle, description: account.login.lead }, false);
}

/** What a short code in the address says: only these sentences, never words taken from the address. */
function noticeFor(code: unknown, notices: Record<string, string>): string | null {
  return typeof code === "string" && Object.hasOwn(notices, code) ? notices[code] : null;
}

export default async function LoginPage({ params, searchParams }: PageProps<"/[lang]/login">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const query = await searchParams;
  const next = safeNext(query.next, lang);
  if (await currentUser()) redirect(next ?? localePath(lang, "/account"));

  const { account } = await getMessages(lang);
  const t = account.login;
  const notice = noticeFor(query.notice, { verified: t.verified, reset: t.reset, deleted: t.deleted, signedOut: t.signedOut });

  return (
    <AuthShell id="login-title" title={t.title} lead={t.lead} notice={notice}>
      <LoginForm
        lang={lang}
        next={next}
        defaultEmail=""
        labels={{ email: account.emailLabel, password: account.passwordLabel, submit: t.submit, working: account.working, forgot: t.forgot, noAccount: t.noAccount, createOne: t.createOne }}
        forgotHref={localePath(lang, "/forgot-password")}
        registerHref={localePath(lang, "/register")}
      />
    </AuthShell>
  );
}
