import type { NextRequest } from "next/server";

import { apiError, apiJson } from "@/lib/api/response";
import { adminEnabled, currentAdmin, fromOwnPages } from "@/lib/admin/auth";
import { CsvImportError, importCsv, type ImportKind } from "@/lib/admin/csv-import";
import { recordAudit } from "@/lib/admin/store";
import { importCatalogue, parseCatalogueImport } from "@/lib/db/import";
import { getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * 10 MiB of CSV is about 40,000 quotes. The proxy keeps a copy of each request body up to
 * `proxyClientMaxBodySize` (12 MiB, next.config.ts) and silently cuts anything beyond it, so the
 * limit here must stay under that figure: a body that long is refused, never read half. Bigger
 * files go through the command line (`npm run db:import`), which has no limit.
 */
const MAX_BYTES = 10 * 1024 * 1024;

class TooLarge extends Error {}

/** The request body as a stream of chunks that stops with `TooLarge` once it passes the limit. */
async function* limited(body: ReadableStream<Uint8Array>): AsyncGenerator<Uint8Array> {
  const reader = body.getReader();
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) return;
      total += value.byteLength;
      if (total > MAX_BYTES) throw new TooLarge();
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

function kindParam(value: string | null): ImportKind | "auto" {
  return value === "quotes" || value === "authors" || value === "themes" ? value : "auto";
}

export async function POST(request: NextRequest) {
  if (!adminEnabled()) return apiError(404, "not_found", "No such endpoint.");
  if (!(await fromOwnPages())) return apiError(403, "forbidden", "Requests must come from the back office.");
  const admin = await currentAdmin();
  if (admin === null) return apiError(401, "unauthenticated", "Sign in first.");
  if (request.body === null) return apiError(400, "empty", "Aucun fichier reçu.");

  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > MAX_BYTES) return apiError(413, "too_large", "Le fichier dépasse 10 Mo. Utilisez la ligne de commande (npm run db:import) pour les gros fichiers.");

  const query = request.nextUrl.searchParams;
  const dryRun = query.get("dryRun") !== "0";
  const isJson = (request.headers.get("content-type") ?? "").split(";")[0].trim() === "application/json";

  try {
    if (isJson) {
      const chunks: Uint8Array[] = [];
      for await (const chunk of limited(request.body)) chunks.push(chunk);
      const document = parseCatalogueImport(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))));
      const result = await importCatalogue(getPool(), document, { dryRun });
      if (!dryRun) await recordAudit(getPool(), { adminEmail: admin.email, action: "import", detail: { format: "json", ...result } });
      return apiJson({ data: { format: "json", dryRun, written: !dryRun, result } });
    }

    const report = await importCsv(getPool(), limited(request.body), {
      kind: kindParam(query.get("kind")),
      defaultLanguage: query.get("language") || "en",
      defaultStatus: query.get("status") === "published" ? "published" : "draft",
      skipInvalid: query.get("skipInvalid") === "1",
      allowVariants: query.get("allowVariants") === "1",
      dryRun,
    });
    if (report.written) {
      await recordAudit(getPool(), {
        adminEmail: admin.email,
        action: "import",
        detail: { format: "csv", kind: report.kind, rows: report.rows, valid: report.valid, invalid: report.invalid, result: report.result },
      });
    }
    return apiJson({ data: { format: "csv", ...report } });
  } catch (error) {
    if (error instanceof TooLarge) return apiError(413, "too_large", "Le fichier dépasse 10 Mo. Utilisez la ligne de commande (npm run db:import) pour les gros fichiers.");
    if (error instanceof CsvImportError) return apiError(400, "invalid_file", error.message);
    if (error instanceof SyntaxError) return apiError(400, "invalid_json", "Le fichier n'est pas un JSON valide.");
    if (error instanceof TypeError) return apiError(400, "invalid_file", "Le fichier n'est pas en UTF-8.");
    if (error instanceof Error && /^(document|themes|authors|quotes)[\[.]/.test(error.message)) return apiError(400, "invalid_file", error.message);
    console.error("Quotes admin import failed", error);
    return apiError(500, "import_failed", "L'import a échoué ; rien n'a été écrit.");
  }
}
