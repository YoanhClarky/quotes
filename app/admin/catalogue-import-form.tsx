"use client";

import { useState } from "react";

export function CatalogueImportForm() {
  const [file, setFile] = useState<File | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setMessage("Choose a JSON file first.");
      return;
    }

    setBusy(true);
    setMessage("");
    try {
      const contents: unknown = JSON.parse(await file.text());
      const response = await fetch("/api/admin/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(contents),
      });
      const result: unknown = await response.json();
      if (!response.ok) {
        const detail =
          result !== null && typeof result === "object" && "error" in result && typeof result.error === "string"
            ? result.error
            : "Import failed.";
        setMessage(detail);
        return;
      }
      setMessage(JSON.stringify(result, null, 2));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The file could not be read.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 max-w-2xl space-y-4">
      <label className="block">
        <span className="mb-2 block font-medium">Catalogue JSON</span>
        <input
          type="file"
          accept="application/json,.json"
          onChange={(event) => setFile(event.currentTarget.files?.[0] ?? null)}
          className="block w-full text-sm"
        />
      </label>
      <p className="text-sm text-muted">
        Format: <code>version: 1</code> with <code>themes</code>, <code>authors</code> and <code>quotes</code> arrays.
        Include English values for every localized field. Quotes default to draft.
      </p>
      <button
        type="submit"
        disabled={busy || !file}
        className="min-h-11 border border-line bg-fg px-5 font-medium text-bg disabled:opacity-50"
      >
        {busy ? "Importing…" : "Import catalogue"}
      </button>
      <pre aria-live="polite" className="min-h-10 whitespace-pre-wrap break-words text-sm text-muted">
        {message}
      </pre>
    </form>
  );
}
