import { LOCALE_INFO, type Locale } from "../i18n/config.ts";
import { interpolate } from "../i18n/format.ts";
import { getMessages } from "../i18n/messages.ts";
import type { OutgoingEmail } from "./mailer.ts";

/**
 * The e-mails the accounts send, in the language of the person (the texts are in the dictionaries,
 * under `email`). Everything that comes from a person (their name) is escaped before it enters the
 * HTML. The code is written in the plain-text part too, which is the part tests and the console read.
 */

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);

interface Layout {
  locale: Locale;
  title: string;
  /** Plain text paragraphs before the code (escaped here). */
  before: string[];
  code?: string;
  /** Plain text paragraphs after the code (escaped here). */
  after?: string[];
  signature: string;
}

function page({ locale, title, before, code, after = [], signature }: Layout): string {
  const info = LOCALE_INFO[locale];
  const paragraph = (text: string) => `<p style="margin:0 0 16px;line-height:1.5">${escapeHtml(text)}</p>`;
  const codeBlock = code
    ? `<p dir="ltr" style="margin:24px 0;font-size:32px;letter-spacing:8px;font-weight:700;font-family:monospace;text-align:center">${escapeHtml(code)}</p>`
    : "";
  return `<!doctype html><html lang="${info.htmlLang}" dir="${info.dir}"><body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,sans-serif;color:#0a0a0a"><div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;padding:32px"><h1 style="margin:0 0 20px;font-size:22px;font-weight:600">${escapeHtml(title)}</h1>${before.map(paragraph).join("")}${codeBlock}${after.map(paragraph).join("")}<p style="margin:24px 0 0;color:#52525b;font-size:12px">${escapeHtml(signature)}</p></div></body></html>`;
}

export async function codeEmail(
  kind: "verification" | "reset",
  input: { locale: Locale; to: string; name: string; code: string; minutes: number },
): Promise<OutgoingEmail> {
  const { email } = await getMessages(input.locale);
  const text = email[kind];
  const greeting = interpolate(email.greeting, { name: input.name });
  const validity = interpolate(text.validity, { minutes: input.minutes });
  return {
    to: input.to,
    subject: text.subject,
    // The code stands alone on its line: easy to find, easy to copy.
    text: `${greeting}\n\n${text.intro}\n\n${input.code}\n\n${validity}\n\n${email.warning}\n\n${email.signature}`,
    html: page({
      locale: input.locale,
      title: text.subject,
      before: [greeting, text.intro],
      code: input.code,
      after: [validity, email.warning],
      signature: email.signature,
    }),
  };
}

/** Sent when somebody tries to register with an address that already has an account: the page told them nothing. */
export async function existsEmail(input: { locale: Locale; to: string; name: string }): Promise<OutgoingEmail> {
  const { email } = await getMessages(input.locale);
  const greeting = interpolate(email.greeting, { name: input.name });
  return {
    to: input.to,
    subject: email.exists.subject,
    text: `${greeting}\n\n${email.exists.body}\n\n${email.signature}`,
    html: page({ locale: input.locale, title: email.exists.subject, before: [greeting, email.exists.body], signature: email.signature }),
  };
}

export async function changedEmail(input: { locale: Locale; to: string; name: string }): Promise<OutgoingEmail> {
  const { email } = await getMessages(input.locale);
  const greeting = interpolate(email.greeting, { name: input.name });
  return {
    to: input.to,
    subject: email.changed.subject,
    text: `${greeting}\n\n${email.changed.body}\n\n${email.signature}`,
    html: page({ locale: input.locale, title: email.changed.subject, before: [greeting, email.changed.body], signature: email.signature }),
  };
}
