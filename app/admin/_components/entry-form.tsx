"use client";

import Link from "next/link";
import { useActionState } from "react";

import { LOCALE_INFO, LOCALES } from "@/lib/i18n/config";

import { saveAuthorAction, saveThemeAction, type FormState } from "../actions";
import { Field, inputClass, primaryButton, selectClass, textareaClass } from "./ui";

export interface EntryValues {
  slug: string;
  name: Record<string, string>;
  years: Record<string, string>;
  description: Record<string, string>;
  category: string;
}

/**
 * One form for both an author and a theme: they share a slug, a name and a description in each
 * language, a category, and differ only in the dates an author has. English is required (it is the
 * fallback); the other seven languages are optional and fold away.
 */
export function EntryForm({
  kind,
  mode,
  initial,
  categories,
  listHref,
}: {
  kind: "author" | "theme";
  mode: "create" | "edit";
  initial: EntryValues;
  categories: readonly string[];
  listHref: string;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(kind === "author" ? saveAuthorAction : saveThemeAction, null);
  const fields = state?.fields ?? {};
  const typed = (name: string, fallback: string) => state?.values?.[name] ?? fallback;
  const hasYears = kind === "author";
  const others = LOCALES.filter((locale) => locale !== "en");
  const word = kind === "author" ? { noun: "l'auteur", homonym: "Autre personne du même nom (créer quand même)" } : { noun: "le thème", homonym: "Autre thème du même nom (créer quand même)" };

  return (
    <form action={action} className="max-w-3xl space-y-6">
      <input type="hidden" name="mode" value={mode} />

      {state?.message && (
        <p role="alert" className="border-s-4 border-accent bg-sunken px-4 py-3 text-[0.9375rem]">
          {state.message}
        </p>
      )}

      {mode === "edit" ? (
        <>
          <input type="hidden" name="slug" value={initial.slug} />
          <p className="text-[0.9375rem]">
            Slug : <code>{initial.slug}</code> <span className="text-muted">(c’est l’adresse de la page, il ne change pas)</span>
          </p>
        </>
      ) : (
        <Field label="Slug" name="slug" error={fields.slug} hint={`L'adresse de la page, en minuscules et tirets (ex. marie-curie). Vide : déduit du nom anglais.`}>
          <input id="slug" name="slug" maxLength={60} defaultValue={typed("slug", "")} className={inputClass} autoCapitalize="none" spellCheck={false} />
        </Field>
      )}

      <Field label="Nom (anglais)" name="name_en" error={fields.name_en}>
        <input id="name_en" name="name_en" required maxLength={10000} defaultValue={typed("name_en", initial.name.en ?? "")} className={inputClass} />
      </Field>

      {hasYears && (
        <Field label="Dates (anglais)" name="years_en" error={fields.years_en} hint='Une phrase courte, ex. « 1867 to 1934 » ou « 551 to 479 BC ».'>
          <input id="years_en" name="years_en" required maxLength={10000} defaultValue={typed("years_en", initial.years.en ?? "")} className={inputClass} />
        </Field>
      )}

      <Field label="Description (anglais)" name="description_en" error={fields.description_en} hint="Une phrase.">
        <textarea id="description_en" name="description_en" rows={3} required maxLength={10000} defaultValue={typed("description_en", initial.description.en ?? "")} className={textareaClass} />
      </Field>

      <Field label="Catégorie" name="category" error={fields.category}>
        <select id="category" name="category" defaultValue={typed("category", initial.category)} className={selectClass}>
          {categories.map((category) => (
            <option key={category} value={category}>
              {category}
            </option>
          ))}
        </select>
      </Field>

      <details className="border border-line p-4" open={others.some((locale) => initial.name[locale] || initial.description[locale]) || others.some((locale) => fields[`name_${locale}`] || fields[`description_${locale}`] || fields[`years_${locale}`])}>
        <summary className="cursor-pointer text-[0.9375rem] font-semibold">Traductions (facultatif)</summary>
        <div className="mt-4 space-y-8">
          {others.map((locale) => (
            <fieldset key={locale} className="space-y-4">
              <legend className="mb-2 text-sm font-semibold">{LOCALE_INFO[locale].name}</legend>
              <Field label="Nom" name={`name_${locale}`} error={fields[`name_${locale}`]}>
                <input
                  id={`name_${locale}`}
                  name={`name_${locale}`}
                  maxLength={10000}
                  lang={LOCALE_INFO[locale].htmlLang}
                  dir={LOCALE_INFO[locale].dir}
                  defaultValue={typed(`name_${locale}`, initial.name[locale] ?? "")}
                  className={inputClass}
                />
              </Field>
              {hasYears && (
                <Field label="Dates" name={`years_${locale}`} error={fields[`years_${locale}`]}>
                  <input
                    id={`years_${locale}`}
                    name={`years_${locale}`}
                    maxLength={10000}
                    lang={LOCALE_INFO[locale].htmlLang}
                    dir={LOCALE_INFO[locale].dir}
                    defaultValue={typed(`years_${locale}`, initial.years[locale] ?? "")}
                    className={inputClass}
                  />
                </Field>
              )}
              <Field label="Description" name={`description_${locale}`} error={fields[`description_${locale}`]}>
                <textarea
                  id={`description_${locale}`}
                  name={`description_${locale}`}
                  rows={2}
                  maxLength={10000}
                  lang={LOCALE_INFO[locale].htmlLang}
                  dir={LOCALE_INFO[locale].dir}
                  defaultValue={typed(`description_${locale}`, initial.description[locale] ?? "")}
                  className={textareaClass}
                />
              </Field>
            </fieldset>
          ))}
        </div>
      </details>

      <label className="flex items-start gap-3 text-[0.9375rem]">
        <input type="checkbox" name="allow_homonym" defaultChecked={state?.values?.allow_homonym !== undefined} className="mt-1 size-4 accent-[var(--accent)]" />
        <span>
          {word.homonym}
          <span className="block text-sm text-muted">À cocher seulement si un message dit que le nom existe déjà et que c’est bien un autre {kind === "author" ? "auteur" : "thème"}.</span>
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Enregistrement..." : mode === "edit" ? "Enregistrer les modifications" : `Ajouter ${word.noun}`}
        </button>
        <Link href={listHref} prefetch={false} className="text-sm font-semibold underline underline-offset-4">
          Annuler
        </Link>
      </div>
    </form>
  );
}
