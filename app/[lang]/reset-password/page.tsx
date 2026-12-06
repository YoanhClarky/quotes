import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthShell } from "@/components/account/auth-shell";
import { ResetForm } from "@/components/account/forms";
import { isLocale } from "@/lib/i18n/config";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/reset-password">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/reset-password", { title: account.reset.metaTitle, description: account.reset.lead }, false);
}

export default async function ResetPasswordPage({ params, searchParams }: PageProps<"/[lang]/reset-password">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const query = await searchParams;
  const email = typeof query.email === "string" ? query.email.slice(0, 254) : "";
  const { account } = await getMessages(lang);
  const t = account.reset;

  return (
    <AuthShell id="reset-title" title={t.title} lead={t.lead}>
      <ResetForm
        lang={lang}
        defaultEmail={email}
        labels={{
          email: account.emailLabel,
          code: account.codeLabel,
          codeHint: account.verify.codeHint,
          newPassword: t.newPasswordLabel,
          passwordHint: account.passwordHint,
          submit: t.submit,
          working: account.working,
        }}
      />
    </AuthShell>
  );
}
