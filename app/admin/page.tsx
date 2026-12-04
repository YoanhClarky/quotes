import { notFound } from "next/navigation";

import { adminUiEnabled } from "@/lib/db/pool";

import { CatalogueImportForm } from "./catalogue-import-form";

export const dynamic = "force-dynamic";

export default function AdminPage() {
  if (!adminUiEnabled()) notFound();

  return (
    <main className="page-w min-h-screen py-12">
      <h1 className="font-serif text-4xl font-medium">Catalogue import</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Import JSON version 1. This local-only admin has no authentication and is disabled in production.
        Existing authors, themes and duplicate quotes are skipped; imports never overwrite or delete records.
      </p>
      <a href="/catalogue-import.example.json" className="mt-4 inline-block underline underline-offset-4">
        Download the import format example
      </a>
      <CatalogueImportForm />
    </main>
  );
}
