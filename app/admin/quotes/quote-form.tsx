"use client";

import Link from "next/link";
import { useActionState } from "react";

import { LOCALE_INFO, LOCALES } from "@/lib/i18n/config";

import { saveQuoteAction, type FormState } from "../actions";
import { EntityPicker } from "../_components/client";
import { Field, inputClass, primaryButton, selectClass, textareaClass } from "../_components/ui";

export interface QuoteFormValues {
  id: string;
  text: string;
  language: string;
  author: { slug: string; label: string } | null;
  theme: { slug: string; label: string } | null;
  status: "draft" | "published" | "archived";
  addedAt: string;
  translations: Record<string, string>;
  sourceTitles: Record<string, string>;
  sourceReference: string;
}

export const EMPTY_QUOTE: QuoteFormValues = {
  id: "",
  text: "",
  language: "en",
  author: null,
  theme: null,
  status: "draft",
  addedAt: "",
  translations: {},
  sourceTitles: {},
  sourceReference: "",
};

const LANGUAGES = [...LOCALES.map((code) => ({ code, name: LOCALE_INFO[code].name })), { code: "la", name: "Latina" }];

export function QuoteForm({ initial }: { initial: QuoteFormValues }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveQuoteAction, null);
  const fields = state?.fields ?? {};
  // After a failed save the form shows what was typed, not what was stored.
  const typed = (name: string, fallback: string) => state?.values?.[name] ?? fallback;
  const restored = (name: string, fallback: QuoteFormValues["author"]) => {
    const slug = state?.values?.[name];
    if (slug === undefined) return fallback;
    return slug === "" ? null : { slug, label: state?.values?.[`${name}_label`] ?? slug };
  };

  return (
    <form action={action} className="max-w-3xl space-y-6">
      <input type="hidden" name="id" value={initial.id} />

      {state?.message && (
        <p role="alert" className="border-s-4 border-accent bg-sunken px-4 py-3 text-[0.9375rem]">
          {state.message}
        </p>
      )}

      <Field label="Citation" name="text" error={fields.text}>
        <textarea
          id="text"
          name="text"
          rows={5}
          required
          maxLength={10000}
          defaultValue={typed("text", initial.text)}
          aria-invalid={fields.text ? true : undefined}
          aria-describedby={fields.text ? "text-error" : undefined}
          className={textareaClass}
        />
      </Field>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Auteur" name="author" error={fields.author} hint="Tapez un nom dans n'importe quelle langue, puis choisissez dans la liste.">
          <EntityPicker name="author" kind="authors" remember required initial={restored("author", initial.author)} placeholder="Ex. Sénèque" invalid={Boolean(fields.author)} />
        </Field>
        <Field label="Thème" name="theme" error={fields.theme}>
          <EntityPicker name="theme" kind="themes" remember required initial={restored("theme", initial.theme)} placeholder="Ex. Sagesse" invalid={Boolean(fields.theme)} />
        </Field>
      </div>

      <div className="grid gap-6 sm:grid-cols-3">
        <Field label="Langue du texte" name="language" error={fields.language}>
          <select id="language" name="language" defaultValue={typed("language", initial.language)} className={selectClass}>
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.name} ({language.code})
              </option>
            ))}
            {!LANGUAGES.some((language) => language.code === typed("language", initial.language)) && (
              <option value={typed("language", initial.language)}>{typed("language", initial.language)}</option>
            )}
          </select>
        </Field>
        <Field label="Statut" name="status" error={fields.status} hint="Seules les citations publiées sont sur le site.">
          <select id="status" name="status" defaultValue={typed("status", initial.status)} className={selectClass}>
            <option value="draft">Brouillon</option>
            <option value="published">Publiée</option>
            <option value="archived">Archivée</option>
          </select>
        </Field>
        <Field label="Date d'ajout" name="added_at" error={fields.added_at} hint="Vide : date du jour.">
          <input id="added_at" name="added_at" type="date" defaultValue={typed("added_at", initial.addedAt)} className={inputClass} />
        </Field>
      </div>

      <details className="border border-line p-4" open={Object.keys(initial.translations).length > 0 || Object.keys(fields).some((key) => key.startsWith("translation_"))}>
        <summary className="cursor-pointer text-[0.9375rem] font-semibold">Traductions (facultatif)</summary>
        <div className="mt-4 space-y-5">
          {LOCALES.map((locale) => (
            <Field key={locale} label={LOCALE_INFO[locale].name} name={`translation_${locale}`} error={fields[`translation_${locale}`]}>
              <textarea
                id={`translation_${locale}`}
                name={`translation_${locale}`}
                rows={2}
                maxLength={10000}
                lang={LOCALE_INFO[locale].htmlLang}
                dir={LOCALE_INFO[locale].dir}
                defaultValue={typed(`translation_${locale}`, initial.translations[locale] ?? "")}
                className={textareaClass}
              />
            </Field>
          ))}
        </div>
      </details>

      <details className="border border-line p-4" open={Boolean(initial.sourceReference) || Object.keys(initial.sourceTitles).length > 0 || Object.keys(fields).some((key) => key.startsWith("source_"))}>
        <summary className="cursor-pointer text-[0.9375rem] font-semibold">Source (facultatif)</summary>
        <div className="mt-4 space-y-5">
          <Field label="Titre de l'œuvre (anglais)" name="source_title_en" error={fields.source_title_en} hint="Obligatoire dès qu'une source est indiquée.">
            <input id="source_title_en" name="source_title_en" maxLength={10000} defaultValue={typed("source_title_en", initial.sourceTitles.en ?? "")} className={inputClass} />
          </Field>
          <Field label="Référence (page, chapitre, lien)" name="source_reference" error={fields.source_reference}>
            <input id="source_reference" name="source_reference" maxLength={500} defaultValue={typed("source_reference", initial.sourceReference)} className={inputClass} />
          </Field>
          {LOCALES.filter((locale) => locale !== "en").map((locale) => (
            <Field key={locale} label={`Titre de l'œuvre (${LOCALE_INFO[locale].name})`} name={`source_title_${locale}`} error={fields[`source_title_${locale}`]}>
              <input
                id={`source_title_${locale}`}
                name={`source_title_${locale}`}
                maxLength={10000}
                lang={LOCALE_INFO[locale].htmlLang}
                dir={LOCALE_INFO[locale].dir}
                defaultValue={typed(`source_title_${locale}`, initial.sourceTitles[locale] ?? "")}
                className={inputClass}
              />
            </Field>
          ))}
        </div>
      </details>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Enregistrement..." : initial.id ? "Enregistrer les modifications" : "Ajouter la citation"}
        </button>
        <Link href="/admin/quotes" prefetch={false} className="text-sm font-semibold underline underline-offset-4">
          Annuler
        </Link>
      </div>
    </form>
  );
}
