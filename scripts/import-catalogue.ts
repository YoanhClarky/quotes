import { createReadStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import nextEnv from "@next/env";

import { CsvImportError, importCsv, type CsvImportReport, type ImportKind } from "../lib/admin/csv-import.ts";
import { importCatalogue } from "../lib/db/import.ts";
import { getPool } from "../lib/db/pool.ts";

nextEnv.loadEnvConfig(process.cwd());

const USAGE = `Importer un catalogue dans la base (à lancer sur le serveur ou en local).

  npm run db:import -- <fichier.csv | fichier.json> [options]

Options (CSV) :
  --dry-run            vérifier sans rien écrire (même import, annulé à la fin)
  --kind=quotes|authors|themes   forcer le contenu (sinon il est détecté)
  --language=en        langue des lignes sans colonne language
  --status=draft|published       statut des lignes sans colonne status (draft par défaut)
  --skip-invalid       importer les lignes valides et signaler les autres
  --allow-variants     ajouter aussi les citations qui répètent une citation déjà là "en d'autres termes"
                       (autre ponctuation, sans accents, ou déjà stockée comme traduction) ; par défaut elles sont ignorées

Un fichier CSV est lu en flux : pas de limite de taille (l'interface web s'arrête à 10 Mo), mais 100 000 lignes
au plus par fichier : au-delà, découpez-le.
Une ligne en erreur suspend tout le fichier, sauf avec --skip-invalid. Rien n'est jamais écrasé.`;

function option(args: string[], name: string): string | undefined {
  const prefix = `--${name}=`;
  return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

function print(report: CsvImportReport): void {
  const kinds = { quotes: "citations", authors: "auteurs", themes: "thèmes" } as const;
  console.log(`Contenu reconnu : ${kinds[report.kind]} (séparateur ${JSON.stringify(report.delimiter)}), ${report.milliseconds} ms`);
  console.log(`Lignes lues : ${report.rows} | valides : ${report.valid} | en erreur : ${report.invalid} | doublons dans le fichier : ${report.duplicatesInFile}`);
  if (report.variantsInFile + report.variantsInDatabase > 0) {
    console.log(`Variantes ignorées (même citation à la ponctuation près, ou déjà traduction) : ${report.variantsInFile} dans le fichier, ${report.variantsInDatabase} déjà en base`);
  }
  if (report.ignoredColumns.length > 0) console.log(`Colonnes ignorées (nom non reconnu) : ${report.ignoredColumns.join(", ")}`);

  for (const [label, list] of [["Auteurs inconnus", report.unknownAuthors], ["Thèmes inconnus", report.unknownThemes]] as const) {
    if (list.length === 0) continue;
    console.log(`\n${label} (${list.length}) :`);
    for (const entry of list.slice(0, 30)) {
      const hint = entry.suggestions.length > 0 ? `  -> vouliez-vous dire : ${entry.suggestions.join(" ; ")}` : "";
      console.log(`  « ${entry.value} » : ${entry.rows} ligne(s), dès la ligne ${entry.firstLine}${hint}`);
    }
  }
  if (report.errors.length > 0) {
    console.log(`\nErreurs (${report.invalid} ligne(s)) :`);
    for (const issue of report.errors.slice(0, 40)) console.log(`  ligne ${issue.line}${issue.column ? ` [${issue.column}]` : ""} : ${issue.message}`);
    const hidden = report.errorsOmitted + Math.max(0, report.errors.length - 40);
    if (hidden > 0) console.log(`  ... et ${hidden} autre(s)`);
  }
  if (report.warnings.length > 0) {
    console.log("\nAvertissements :");
    for (const issue of report.warnings.slice(0, 20)) console.log(`  ligne ${issue.line} : ${issue.message}`);
  }
  if (report.result) {
    const verb = report.written ? "ajouté(s)" : "à ajouter";
    console.log(`\n${report.written ? "ÉCRIT dans la base" : "Ce que ferait l'import (rien n'est écrit)"} :`);
    for (const [label, counts] of [["citations", report.result.quotes], ["auteurs", report.result.authors], ["thèmes", report.result.themes]] as const) {
      if (counts.inserted + counts.skipped > 0) console.log(`  ${label} : ${counts.inserted} ${verb}, ${counts.skipped} déjà présent(s)`);
    }
  } else if (report.invalid > 0) {
    console.log("\nRIEN N'A ÉTÉ ÉCRIT : corrigez le fichier, ou relancez avec --skip-invalid pour importer les lignes valides.");
  }
}

const args = process.argv.slice(2);
const filename = args.find((arg) => !arg.startsWith("--"));
if (!filename || args.includes("--help")) {
  console.log(USAGE);
  process.exitCode = filename ? 0 : 2;
} else {
  const pool = getPool();
  try {
    const dryRun = args.includes("--dry-run");
    if (/\.json$/i.test(filename)) {
      const document: unknown = JSON.parse(await readFile(resolve(filename), "utf8"));
      console.log(JSON.stringify(await importCatalogue(pool, document, { dryRun }), null, 2));
      if (dryRun) console.log("(vérification seulement : rien n'a été écrit)");
    } else {
      const kind = option(args, "kind");
      if (kind !== undefined && !["quotes", "authors", "themes"].includes(kind)) throw new Error("--kind doit valoir quotes, authors ou themes.");
      const status = option(args, "status");
      if (status !== undefined && status !== "draft" && status !== "published") throw new Error("--status doit valoir draft ou published.");
      const report = await importCsv(pool, createReadStream(resolve(filename)), {
        kind: (kind as ImportKind | undefined) ?? "auto",
        defaultLanguage: option(args, "language") ?? "en",
        defaultStatus: status ?? "draft",
        skipInvalid: args.includes("--skip-invalid"),
        allowVariants: args.includes("--allow-variants"),
        dryRun,
      });
      print(report);
      if (report.result === null && report.invalid > 0) process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof CsvImportError || error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
