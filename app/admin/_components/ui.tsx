import Link from "next/link";
import type { ReactNode } from "react";

/**
 * The few building blocks the back office pages share. Plain class strings and small components,
 * in the site's own look (square corners, hairlines, black and white with one accent).
 */

export const inputClass =
  "h-11 w-full border border-line bg-bg px-3 text-[0.9375rem] text-fg placeholder:text-muted focus-visible:border-fg";
export const textareaClass =
  "w-full border border-line bg-bg px-3 py-2 text-[0.9375rem] leading-relaxed text-fg placeholder:text-muted focus-visible:border-fg";
export const selectClass = "h-11 w-full border border-line bg-bg px-3 text-[0.9375rem] text-fg focus-visible:border-fg";
export const primaryButton =
  "inline-flex h-11 items-center justify-center bg-fg px-5 text-[0.9375rem] font-semibold text-bg hover:opacity-85 disabled:cursor-not-allowed disabled:opacity-50";
export const secondaryButton =
  "inline-flex h-11 items-center justify-center border border-fg px-5 text-[0.9375rem] font-semibold text-fg hover:bg-fg hover:text-bg disabled:cursor-not-allowed disabled:opacity-50";
export const dangerButton =
  "inline-flex h-11 items-center justify-center border border-accent px-5 text-[0.9375rem] font-semibold text-accent hover:bg-accent hover:text-on-accent disabled:cursor-not-allowed disabled:opacity-50";

export function PageTitle({ eyebrow, title, children }: { eyebrow?: string; title: string; children?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1 className="mt-1 font-serif text-3xl font-medium tracking-tight sm:text-4xl">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </div>
  );
}

export function Field({
  label,
  name,
  error,
  hint,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      {children}
      {hint && !error && <p className="mt-1.5 text-sm text-muted">{hint}</p>}
      {error && (
        <p id={`${name}-error`} role="alert" className="mt-1.5 text-sm font-medium text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

/** A message at the top of a page after an action: `tone` decides the colour of the left rule. */
export function Notice({ tone = "ok", children }: { tone?: "ok" | "error"; children: ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`mb-6 border-s-4 bg-sunken px-4 py-3 text-[0.9375rem] ${tone === "error" ? "border-accent" : "border-fg"}`}
    >
      {children}
    </p>
  );
}

export function StatusBadge({ status }: { status: "draft" | "published" | "archived" }) {
  const label = { draft: "Brouillon", published: "Publiée", archived: "Archivée" }[status];
  const style = {
    draft: "border-line text-muted",
    published: "border-fg text-fg",
    archived: "border-line text-muted line-through",
  }[status];
  return <span className={`inline-flex items-center border px-2 py-0.5 text-xs font-semibold ${style}`}>{label}</span>;
}

export function Pager({ page, total, pageSize, hrefFor }: { page: number; total: number; pageSize: number; hrefFor: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1) return null;
  const link = "inline-flex h-10 items-center border border-line px-4 text-sm font-semibold hover:border-fg";
  return (
    <nav aria-label="Pagination" className="mt-6 flex items-center justify-between gap-3">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className={link} prefetch={false}>
          Précédent
        </Link>
      ) : (
        <span />
      )}
      <span className="text-sm text-muted">
        Page {page} sur {pages}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className={link} prefetch={false}>
          Suivant
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** What a search form and a page link keep from the address: the known filters only, empty ones dropped. */
export function queryString(values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined || value === "") continue;
    if (key === "page" && Number(value) === 1) continue;
    params.set(key, String(value));
  }
  const text = params.toString();
  return text === "" ? "" : `?${text}`;
}

export function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export function pageNumber(value: string | string[] | undefined): number {
  const parsed = Number.parseInt(first(value), 10);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 100_000 ? parsed : 1;
}
