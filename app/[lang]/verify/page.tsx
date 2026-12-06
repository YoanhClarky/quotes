import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AuthShell } from "@/components/account/auth-shell";
import { VerifyForm } from "@/components/account/forms";
import { CODE_TTL_MINUTES } from "@/lib/account/codes";
import { isLocale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[lang]/verify">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/verify", { title: account.verify.metaTitle, description: account.verify.lead.replace("{minutes}", String(CODE_TTL_MINUTES)) }, false);
}

export default async function VerifyPage({ params, searchParams }: PageProps<"/[lang]/verify">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const query = await searchParams;
  const email = typeof query.email === "string" ? query.email.slice(0, 254) : "";
  const { account } = await getMessages(lang);
  const t = account.verify;

  return (
    <AuthShell id="verify-title" title={t.title} lead={interpolate(t.lead, { minutes: CODE_TTL_MINUTES })}>
      <VerifyForm
        lang={lang}
        defaultEmail={email}
        refusedAtSignIn={query.unverified === "1" ? account.errors.unverified : null}
        labels={{ email: account.emailLabel, code: account.codeLabel, codeHint: t.codeHint, submit: t.submit, working: account.working, resend: t.resend }}
      />
    </AuthShell>
  );
}
