import { NextResponse, type NextRequest } from "next/server";

import { importCatalogue, parseCatalogueImport } from "@/lib/db/import";
import { adminUiEnabled, databaseConfigured, getPool } from "@/lib/db/pool";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_BODY_BYTES = 5 * 1024 * 1024;

export async function POST(request: NextRequest) {
  if (!adminUiEnabled()) return NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!databaseConfigured()) return NextResponse.json({ error: "Set DATABASE_URL before importing." }, { status: 503 });
  if (request.headers.get("origin") !== request.nextUrl.origin) {
    return NextResponse.json({ error: "Requests must come from this admin origin." }, { status: 403 });
  }
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) return NextResponse.json({ error: "Import file exceeds 5 MiB." }, { status: 413 });

  let payload: unknown;
  try {
    const body = await readBody(request, MAX_BODY_BYTES);
    payload = JSON.parse(body);
  } catch (error) {
    if (error instanceof BodyTooLargeError) return NextResponse.json({ error: "Import file exceeds 5 MiB." }, { status: 413 });
    if (error instanceof SyntaxError) return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 });
    return NextResponse.json({ error: "Request body could not be read." }, { status: 400 });
  }

  let document: ReturnType<typeof parseCatalogueImport>;
  try {
    document = parseCatalogueImport(payload);
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Import document is invalid." }, { status: 400 });
  }

  try {
    const result = await importCatalogue(getPool(), document);
    return NextResponse.json({ data: result });
  } catch (error) {
    console.error("Quotes admin catalogue import failed", error);
    return NextResponse.json({ error: "Import failed; no records were committed." }, { status: 500 });
  }
}

class BodyTooLargeError extends Error {}

async function readBody(request: Request, maximum: number): Promise<string> {
  if (!request.body) throw new Error("Missing request body.");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maximum) {
        await reader.cancel();
        throw new BodyTooLargeError();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}
