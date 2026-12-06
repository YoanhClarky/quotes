"use client";

import Link from "next/link";
import { useRef, useState } from "react";

import type { CsvImportReport, UnknownReference } from "@/lib/admin/csv-import";
import type { ImportResult } from "@/lib/db/import";
import { LOCALE_INFO, LOCALES } from "@/lib/i18n/config";

import { Field, primaryButton, secondaryButton, selectClass } from "../_components/ui";

type JsonReport = { format: "json"; dryRun: boolean; written: boolean; result: ImportResult };
type Report = ({ format: "csv" } & CsvImportReport) | JsonReport;

const KIND_LABEL = { quotes: "citations", authors: "auteurs", themes: "thèmes" } as const;
const DELIMITER_LABEL: Record<string, string> = { ",": "virgule", ";": "point-virgule", "\t": "tabulation" };

const number = (value: number) => value.toLocaleString("fr");

export function ImportForm() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState("auto");
  const [language, setLanguage] = useState("en");
  const [status, setStatus] = useState("draft");
  const [skipInvalid, setSkipInvalid] = useState(false);
  const [allowVariants, setAllowVariants] = useState(false);
  const [busy, setBusy] = useState<"check" | "import" | null>(null);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");

  async function send(dryRun: boolean) {
    if (!file) return;
    setBusy(dryRun ? "check" : "import");
    setError("");
    try {
      const isJson = /\.json$/i.test(file.name);
      const query = new URLSearchParams({ kind, language, status, dryRun: dryRun ? "1" : "0", ...(skipInvalid ? { skipInvalid: "1" } : {}), ...(allowVariants ? { allowVariants: "1" } : {}) });
      const response = await fetch(`/api/admin/import?${query.toString()}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": isJson ? "application/json" : "text/csv" },
        body: file,
      });
      let body: { data?: Report; error?: { message?: string } } | null = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      if (!response.ok || !body?.data) {
        if (response.status === 401) setError("Votre session a expiré : reconnectez-vous, puis recommencez.");
        else if (response.status === 429) setError("Trop de requêtes. Patientez une minute.");
        else setError(body?.error?.message ?? "L'import a échoué.");
        setReport(null);
        return;
      }
      setReport(body.data);
    } catch {
      setError("Le serveur est injoignable. Vérifiez la connexion et recommencez.");
      setReport(null);
    } finally {
      setBusy(null);
    }
  }

  const importable = report !== null && report.dryRun && (report.format === "json" || (report.valid > 0 && (report.invalid === 0 || skipInvalid)));

  return (
    <div>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send(true);
        }}
        className="space-y-5"
      >
        <Field label="Fichier (CSV ou JSON)" name="file">
          <input
            ref={input}
            id="file"
            type="file"
            accept=".csv,.txt,text/csv,.json,application/json"
            required
            className="block w-full border border-dashed border-line p-4 text-[0.9375rem] file:me-4 file:border file:border-fg file:bg-bg file:px-4 file:py-2 file:text-sm file:font-semibold"
            onChange={(event) => {
              setFile(event.currentTarget.files?.[0] ?? null);
              setReport(null);
              setError("");
            }}
          />
        </Field>

        <div className="grid gap-5 sm:grid-cols-3">
          <Field label="Contenu" name="kind">
            <select
              id="kind"
              value={kind}
              onChange={(event) => {
                setKind(event.target.value);
                setReport(null);
              }}
              className={selectClass}
            >
              <option value="auto">Détecter (conseillé)</option>
              <option value="quotes">Citations</option>
              <option value="authors">Auteurs</option>
              <option value="themes">Thèmes</option>
            </select>
          </Field>
          <Field label="Langue par défaut" name="language" hint="Pour les lignes sans colonne language.">
            <select
              id="language"
              value={language}
              onChange={(event) => {
                setLanguage(event.target.value);
                setReport(null);
              }}
              className={selectClass}
            >
              {LOCALES.map((code) => (
                <option key={code} value={code}>
                  {LOCALE_INFO[code].name} ({code})
                </option>
              ))}
              <option value="la">Latina (la)</option>
            </select>
          </Field>
          <Field label="Statut par défaut" name="status" hint="Pour les lignes sans colonne status.">
            <select
              id="status"
              value={status}
              onChange={(event) => {
                setStatus(event.target.value);
                setReport(null);
              }}
              className={selectClass}
            >
              <option value="draft">Brouillon (à relire)</option>
              <option value="published">Publiée aussitôt</option>
            </select>
          </Field>
        </div>

        <label className="flex items-start gap-3 text-[0.9375rem]">
          <input
            type="checkbox"
            checked={skipInvalid}
            onChange={(event) => {
              setSkipInvalid(event.target.checked);
              setReport(null);
            }}
            className="mt-1 size-4 accent-[var(--accent)]"
          />
          <span>
            Ignorer les lignes en erreur
            <span className="block text-sm text-muted">Par défaut, une seule ligne fausse suspend tout le fichier : rien n’est écrit tant que tout n’est pas bon.</span>
          </span>
        </label>

        <label className="flex items-start gap-3 text-[0.9375rem]">
          <input
            type="checkbox"
            checked={allowVariants}
            onChange={(event) => {
              setAllowVariants(event.target.checked);
              setReport(null);
            }}
            className="mt-1 size-4 accent-[var(--accent)]"
          />
          <span>
            Ajouter aussi les variantes
            <span className="block text-sm text-muted">
              Par défaut, une citation qui répète une citation déjà présente en d’autres termes (autre ponctuation, accents en moins, ou déjà stockée comme traduction d’une autre) est ignorée et signalée.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap gap-3">
          <button type="submit" disabled={!file || busy !== null} className={importable ? secondaryButton : primaryButton}>
            {busy === "check" ? "Vérification..." : "Vérifier le fichier"}
          </button>
          {importable && report && (
            <button type="button" disabled={busy !== null} onClick={() => void send(false)} className={primaryButton}>
              {busy === "import" ? "Import en cours..." : `Importer maintenant`}
            </button>
          )}
        </div>
      </form>

      <div aria-live="polite" className="mt-10">
        {error && (
          <p role="alert" className="border-s-4 border-accent bg-sunken px-4 py-3 text-[0.9375rem]">
            {error}
          </p>
        )}
        {report && <ReportView report={report} skipInvalid={skipInvalid} />}
      </div>
    </div>
  );
}

function ReportView({ report, skipInvalid }: { report: Report; skipInvalid: boolean }) {
  if (report.format === "json") {
    return (
      <section>
        <h2 className="font-serif text-2xl font-medium">{report.written ? "Import terminé" : "Vérification terminée"}</h2>
        <Counts result={report.result} written={report.written} />
      </section>
    );
  }

  const blocked = report.invalid > 0 && !skipInvalid;
  const unknown = report.unknownAuthors.length + report.unknownThemes.length > 0;

  return (
    <section className="space-y-8">
      <div>
        <h2 className="font-serif text-2xl font-medium">{report.written ? "Import terminé" : blocked ? "Fichier à corriger" : "Vérification terminée : rien n'a encore été écrit"}</h2>
        <p className="mt-2 text-[0.9375rem] text-muted">
          Contenu reconnu : {KIND_LABEL[report.kind]} · séparateur : {DELIMITER_LABEL[report.delimiter] ?? report.delimiter} · {number(report.milliseconds)} ms
        </p>
      </div>

      <dl className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-5">
        <Stat label="Lignes lues" value={report.rows} />
        <Stat label="Valides" value={report.valid} />
        <Stat label="En erreur" value={report.invalid} tone={report.invalid > 0 ? "bad" : undefined} />
        <Stat label="Doublons dans le fichier" value={report.duplicatesInFile} />
        <Stat label="Variantes ignorées" value={report.variantsInFile + report.variantsInDatabase} />
      </dl>

      {report.result && (
        <div>
          <h3 className="eyebrow">{report.written ? "Écrit dans la base" : "Ce que ferait l'import"}</h3>
          <Counts result={report.result} written={report.written} />
        </div>
      )}

      {blocked && (
        <p role="alert" className="border-s-4 border-accent bg-sunken px-4 py-3 text-[0.9375rem]">
          Rien n’est importé tant qu’une ligne est en erreur. Corrigez le fichier et revérifiez, ou cochez « Ignorer les lignes en erreur » pour importer les lignes valides.
        </p>
      )}

      {report.ignoredColumns.length > 0 && (
        <p className="text-[0.9375rem]">
          Colonnes ignorées (nom non reconnu) : <strong>{report.ignoredColumns.join(", ")}</strong>.
        </p>
      )}

      {report.written && report.kind === "quotes" && (
        <p className="text-[0.9375rem]">
          <Link href="/admin/quotes?status=draft" prefetch={false} className="font-semibold underline underline-offset-4">
            Relire les brouillons
          </Link>{" "}
          pour les publier, ou <Link href="/admin/quotes" prefetch={false} className="font-semibold underline underline-offset-4">voir toutes les citations</Link>.
        </p>
      )}

      {unknown && (
        <div className="space-y-6">
          <Unknown title="Auteurs inconnus" list={report.unknownAuthors} hint="Importez d'abord un fichier d'auteurs, ou corrigez le nom." />
          <Unknown title="Thèmes inconnus" list={report.unknownThemes} hint="Importez d'abord un fichier de thèmes, ou corrigez le nom." />
        </div>
      )}

      {report.variants.length > 0 && (
        <div>
          <h3 className="eyebrow">Variantes déjà présentes ({number(report.variantsInDatabase)})</h3>
          <p className="mt-1 text-sm text-muted">Ces lignes ont été ignorées. Ouvrez la citation en question pour comparer, ou cochez « Ajouter aussi les variantes ».</p>
          <ul className="mt-2 divide-y divide-line border-y border-line text-[0.9375rem]">
            {report.variants.map((variant) => (
              <li key={`${variant.line}-${variant.existingId}`} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2">
                <span>
                  Ligne {variant.line} :{" "}
                  {variant.relation === "same" ? "même citation, à la ponctuation près" : `déjà présente comme traduction (${variant.locale})`}
                </span>
                <a href={`/admin/quotes/${variant.existingId}`} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-4">
                  {variant.existingId}
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.errors.length > 0 && (
        <div>
          <h3 className="eyebrow">Erreurs ({number(report.invalid)} ligne{report.invalid > 1 ? "s" : ""})</h3>
          <div className="mt-2 overflow-x-auto border border-line">
            <table className="w-full min-w-[32rem] text-[0.9375rem]">
              <thead className="bg-sunken text-sm">
                <tr>
                  <th scope="col" className="w-20 px-3 py-2 text-start font-semibold">Ligne</th>
                  <th scope="col" className="w-32 px-3 py-2 text-start font-semibold">Colonne</th>
                  <th scope="col" className="px-3 py-2 text-start font-semibold">Problème</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {report.errors.map((issue, index) => (
                  <tr key={`${issue.line}-${index}`} className="align-top">
                    <td className="px-3 py-2 tabular-nums">{issue.line}</td>
                    <td className="px-3 py-2 text-muted">{issue.column ?? ""}</td>
                    <td className="px-3 py-2">{issue.message}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {report.errorsOmitted > 0 && <p className="mt-2 text-sm text-muted">... et {number(report.errorsOmitted)} autre{report.errorsOmitted > 1 ? "s" : ""} erreur{report.errorsOmitted > 1 ? "s" : ""}.</p>}
        </div>
      )}

      {report.warnings.length > 0 && (
        <div>
          <h3 className="eyebrow">Avertissements</h3>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-[0.9375rem]">
            {report.warnings.map((issue, index) => (
              <li key={`${issue.line}-${index}`}>
                Ligne {issue.line} : {issue.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {report.sample.length > 0 && (
        <div>
          <h3 className="eyebrow">Aperçu des premières lignes valides</h3>
          <ul className="mt-2 divide-y divide-line border-y border-line text-[0.9375rem]">
            {report.sample.map((row) => (
              <li key={row.line} className="py-2.5">
                <span className="block">{row.text}</span>
                <span className="block text-sm text-muted">
                  ligne {row.line}
                  {row.author ? ` · ${row.author}` : ""}
                  {report.kind === "quotes" ? ` · ${row.theme} · ${row.language} · ${row.status === "published" ? "publiée" : "brouillon"}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "bad" }) {
  return (
    // The label comes first in the markup (a term, then its value) and is drawn below the number.
    <div className="flex flex-col bg-bg p-4">
      <dt className="order-2 mt-1 text-sm text-muted">{label}</dt>
      <dd className={`order-1 font-serif text-3xl font-medium tabular-nums ${tone === "bad" ? "text-accent" : ""}`}>{number(value)}</dd>
    </div>
  );
}

function Counts({ result, written }: { result: ImportResult; written: boolean }) {
  const rows: Array<[string, { inserted: number; skipped: number }]> = [
    ["Citations", result.quotes],
    ["Auteurs", result.authors],
    ["Thèmes", result.themes],
  ];
  return (
    <ul className="mt-3 space-y-1 text-[0.9375rem]">
      {rows
        .filter(([, counts]) => counts.inserted + counts.skipped > 0)
        .map(([label, counts]) => (
          <li key={label}>
            <strong>{label}</strong> : {number(counts.inserted)} {written ? `ajoutée${counts.inserted > 1 ? "s" : ""}` : "à ajouter"},{" "}
            {number(counts.skipped)} déjà présente{counts.skipped > 1 ? "s" : ""} (ignorée{counts.skipped > 1 ? "s" : ""}).
          </li>
        ))}
    </ul>
  );
}

function Unknown({ title, list, hint }: { title: string; list: UnknownReference[]; hint: string }) {
  if (list.length === 0) return null;
  return (
    <div>
      <h3 className="eyebrow">
        {title} ({list.length})
      </h3>
      <p className="mt-1 text-sm text-muted">{hint}</p>
      <div className="mt-2 overflow-x-auto border border-line">
        <table className="w-full min-w-[32rem] text-[0.9375rem]">
          <thead className="bg-sunken text-sm">
            <tr>
              <th scope="col" className="px-3 py-2 text-start font-semibold">Dans le fichier</th>
              <th scope="col" className="w-24 px-3 py-2 text-start font-semibold">Lignes</th>
              <th scope="col" className="px-3 py-2 text-start font-semibold">Vouliez-vous dire</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.map((entry) => (
              <tr key={entry.value} className="align-top">
                <td className="px-3 py-2 font-medium">{entry.value}</td>
                <td className="px-3 py-2 tabular-nums">
                  {number(entry.rows)} <span className="text-xs text-muted">(dès {entry.firstLine})</span>
                </td>
                <td className="px-3 py-2 text-muted">{entry.suggestions.length > 0 ? entry.suggestions.join(" · ") : "aucune suggestion"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
