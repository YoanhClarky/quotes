"use server";

import { redirect } from "next/navigation";

import { adminEnabled, adminReady, endSession, requestIp, requireAdmin, startSession } from "@/lib/admin/auth";
import {
  CatalogueError,
  createAuthor,
  createQuote,
  createTheme,
  deleteAuthor,
  deleteQuotes,
  deleteTheme,
  setQuoteStatus,
  updateAuthor,
  updateQuote,
  updateTheme,
} from "@/lib/admin/catalogue";
import { FormError, parseAuthorForm, parseQuoteForm, parseThemeForm } from "@/lib/admin/forms";
import { attemptLogin } from "@/lib/admin/login";
import { recordAudit } from "@/lib/admin/store";
import { allowLoginAttempt } from "@/lib/admin/throttle";
import { takeDownPublicCreation } from "@/lib/account/creations";
import { deleteReview, isReviewStatus, setReviewStatus } from "@/lib/account/reviews";
import { getPool } from "@/lib/db/pool";
import { QUOTE_ID_PATTERN, type QuoteStatus } from "@/lib/quotes/types";

import { queryString } from "./_components/ui";

/**
 * Every change to the catalogue goes through here. Each action starts by asking who is calling
 * (`requireAdmin`), because a Server Action is an address anyone can post to, whatever page the
 * form was on. Next.js itself refuses a post that does not come from this site's own pages.
 */

export type FormState = {
  message?: string;
  fields?: Record<string, string>;
  /** What was typed, sent back so a failed save does not empty the form. Never includes a password. */
  values?: Record<string, string>;
} | null;

function typed(form: FormData): Record<string, string> {
  const values: Record<string, string> = {};
  for (const [key, value] of form.entries()) if (typeof value === "string" && key !== "password" && !key.startsWith("$ACTION")) values[key] = value;
  return values;
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

// ---------------------------------------------------------------------------------------------
// Signing in and out

export async function loginAction(_previous: FormState, form: FormData): Promise<FormState> {
  if (!adminEnabled()) return { message: "L'administration n'est pas disponible : DATABASE_URL n'est pas configuré." };
  if (!(await adminReady())) return { message: "Les tables d'administration n'existent pas : lancez npm run db:migrate sur le serveur." };

  const gate = allowLoginAttempt(await requestIp());
  if (!gate.allowed) {
    const minutes = Math.ceil(gate.retryAfterSeconds / 60);
    return { message: `Trop de tentatives. Réessayez dans ${minutes} minute${minutes > 1 ? "s" : ""}.` };
  }

  const password = form.get("password");
  const outcome = await attemptLogin(getPool(), {
    email: text(form, "email"),
    password: typeof password === "string" ? password : "",
    code: text(form, "code"),
  });
  if (!outcome.ok) {
    const messages = {
      busy: "Le serveur est occupé. Réessayez dans un instant.",
      invalid: "Identifiants invalides.",
      unreadable_second_factor: "Connexion impossible : le serveur ne peut pas lire le double facteur de ce compte (clé de chiffrement absente ou différente). Voir les journaux du serveur.",
    };
    return { message: messages[outcome.reason], values: { email: text(form, "email") } };
  }
  await startSession(outcome.token, outcome.expiresAt);
  redirect("/admin");
}

export async function logoutAction(): Promise<void> {
  await endSession();
  redirect("/admin/login");
}

// ---------------------------------------------------------------------------------------------
// Quotes

export async function saveQuoteAction(_previous: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const existing = text(form, "id");
  if (existing !== "" && !QUOTE_ID_PATTERN.test(existing)) return { message: "Identifiant de citation invalide." };

  let id = existing;
  try {
    const input = parseQuoteForm(form);
    if (id === "") id = await createQuote(getPool(), input);
    else await updateQuote(getPool(), id, input);
    await recordAudit(getPool(), { adminEmail: admin.email, action: existing === "" ? "quote_created" : "quote_updated", target: id });
  } catch (error) {
    if (error instanceof FormError) return { fields: error.fields, values: typed(form) };
    if (error instanceof CatalogueError) return { message: error.message, values: typed(form) };
    throw error;
  }
  redirect(`/admin/quotes${queryString({ ok: existing === "" ? "quote_created" : "quote_saved" })}`);
}

const BULK: Record<string, { status: QuoteStatus; ok: string }> = {
  publish: { status: "published", ok: "quotes_published" },
  draft: { status: "draft", ok: "quotes_draft" },
  archive: { status: "archived", ok: "quotes_archived" },
};

/** The filters of the list the person was on, so the same list is shown again afterwards. */
function keptFilters(form: FormData): Record<string, string | undefined> {
  const status = text(form, "keep_status");
  return {
    q: text(form, "keep_q").slice(0, 200),
    status: status === "draft" || status === "published" || status === "archived" ? status : undefined,
    theme: text(form, "keep_theme").slice(0, 60),
    author: text(form, "keep_author").slice(0, 60),
    page: Number.parseInt(text(form, "keep_page"), 10) || undefined,
  } as Record<string, string | undefined>;
}

export async function bulkQuotesAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const ids = [...new Set(form.getAll("ids").filter((value): value is string => typeof value === "string" && QUOTE_ID_PATTERN.test(value)))].slice(0, 500);
  const back = keptFilters(form);
  const operation = text(form, "operation");
  if (ids.length === 0) redirect(`/admin/quotes${queryString({ ...back, err: "nothing_selected" })}`);

  let ok: string;
  let changed: number;
  if (operation === "delete") {
    changed = await deleteQuotes(getPool(), ids);
    ok = "quotes_deleted";
  } else if (BULK[operation]) {
    changed = await setQuoteStatus(getPool(), ids, BULK[operation].status);
    ok = BULK[operation].ok;
  } else {
    redirect(`/admin/quotes${queryString(back)}`);
  }
  await recordAudit(getPool(), { adminEmail: admin.email, action: `quotes_${operation}`, detail: { selected: ids.length, changed } });
  redirect(`/admin/quotes${queryString({ ...back, ok, n: changed })}`);
}

// ---------------------------------------------------------------------------------------------
// Authors

export async function saveAuthorAction(_previous: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const editing = text(form, "mode") === "edit";
  try {
    const input = parseAuthorForm(form);
    if (editing) await updateAuthor(getPool(), input);
    else await createAuthor(getPool(), input);
    await recordAudit(getPool(), { adminEmail: admin.email, action: editing ? "author_updated" : "author_created", target: input.slug });
  } catch (error) {
    if (error instanceof FormError) return { fields: error.fields, values: typed(form) };
    if (error instanceof CatalogueError) return { message: error.message, values: typed(form) };
    throw error;
  }
  redirect(`/admin/authors${queryString({ ok: editing ? "author_saved" : "author_created" })}`);
}

export async function deleteAuthorAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const slug = text(form, "slug");
  try {
    await deleteAuthor(getPool(), slug);
    await recordAudit(getPool(), { adminEmail: admin.email, action: "author_deleted", target: slug });
  } catch (error) {
    if (error instanceof CatalogueError) redirect(`/admin/authors${queryString({ err: /citations/.test(error.message) ? "author_in_use" : "gone" })}`);
    throw error;
  }
  redirect(`/admin/authors${queryString({ ok: "author_deleted" })}`);
}

// ---------------------------------------------------------------------------------------------
// Themes

export async function saveThemeAction(_previous: FormState, form: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const editing = text(form, "mode") === "edit";
  try {
    const input = parseThemeForm(form);
    if (editing) await updateTheme(getPool(), input);
    else await createTheme(getPool(), input);
    await recordAudit(getPool(), { adminEmail: admin.email, action: editing ? "theme_updated" : "theme_created", target: input.slug });
  } catch (error) {
    if (error instanceof FormError) return { fields: error.fields, values: typed(form) };
    if (error instanceof CatalogueError) return { message: error.message, values: typed(form) };
    throw error;
  }
  redirect(`/admin/themes${queryString({ ok: editing ? "theme_saved" : "theme_created" })}`);
}

export async function deleteThemeAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const slug = text(form, "slug");
  try {
    await deleteTheme(getPool(), slug);
    await recordAudit(getPool(), { adminEmail: admin.email, action: "theme_deleted", target: slug });
  } catch (error) {
    if (error instanceof CatalogueError) redirect(`/admin/themes${queryString({ err: /citations/.test(error.message) ? "theme_in_use" : "gone" })}`);
    throw error;
  }
  redirect(`/admin/themes${queryString({ ok: "theme_deleted" })}`);
}

// ---------------------------------------------------------------------------------------------
// Visitors' public links

/** Takes a public link down, whoever made it. The visitor's creation stays theirs; only the link and its public image go. */
export async function takeDownCreationAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = text(form, "id");
  const done = await takeDownPublicCreation(getPool(), id);
  if (done) await recordAudit(getPool(), { adminEmail: admin.email, action: "creation_taken_down", target: id });
  redirect(`/admin/creations${queryString(done ? { ok: "creation_taken_down" } : { err: "creation_gone" })}`);
}

// ---------------------------------------------------------------------------------------------
// Visitors' reviews of the site: what is shown on the home page is decided here

const REVIEW_CODES = { published: "review_published", hidden: "review_hidden", pending: "review_pending" } as const;

/** Publishes a review on the home page, hides it, or sets it back to "to read". `back` is the filter the administrator was on. */
export async function setReviewStatusAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = text(form, "id");
  const status = text(form, "status");
  const back = text(form, "back");
  const filter = ["pending", "published", "hidden", "all"].includes(back) ? { status: back } : {};
  if (!isReviewStatus(status)) redirect(`/admin/reviews${queryString({ ...filter, err: "review_gone" })}`);
  const done = await setReviewStatus(getPool(), id, status);
  if (done === "ok") await recordAudit(getPool(), { adminEmail: admin.email, action: `review_${status}`, target: id });
  redirect(`/admin/reviews${queryString({ ...filter, ...(done === "ok" ? { ok: REVIEW_CODES[status] } : { err: done === "gone" ? "review_gone" : "review_no_comment" }) })}`);
}

export async function deleteReviewAdminAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = text(form, "id");
  const back = text(form, "back");
  const filter = ["pending", "published", "hidden", "all"].includes(back) ? { status: back } : {};
  const done = await deleteReview(getPool(), id);
  if (done) await recordAudit(getPool(), { adminEmail: admin.email, action: "review_deleted", target: id });
  redirect(`/admin/reviews${queryString({ ...filter, ...(done ? { ok: "review_deleted" } : { err: "review_gone" }) })}`);
}
