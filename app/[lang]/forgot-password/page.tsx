import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthShell } from "@/components/account/auth-shell";
import { ForgotForm } from "@/components/account/forms";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";
import { localePath } from "@/lib/site";

export async function generateMetadata({ params }: PageProps<"/[lang]/forgot-password">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/forgot-password", { title: account.forgot.metaTitle, description: account.forgot.lead }, false);
}

export default async function ForgotPasswordPage({ params }: PageProps<"/[lang]/forgot-password">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const { account } = await getMessages(lang);
  const t = account.forgot;

  return (
    <AuthShell id="forgot-title" title={t.title} lead={t.lead}>
      <ForgotForm
        lang={lang}
        labels={{ email: account.emailLabel, submit: t.submit, working: account.working, next: t.next }}
        resetHref={localePath(lang, "/reset-password")}
        loginHref={localePath(lang, "/login")}
        backLabel={account.login.title}
      />
    </AuthShell>
  );
}
