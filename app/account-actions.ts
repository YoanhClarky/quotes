"use server";

import { redirect } from "next/navigation";

import { currentToken, currentUser, accountsProblem, endUserSession, requestAddress, startUserSession } from "@/lib/account/auth";
import { signupsOpen } from "@/lib/account/config";
import {
  AccountError,
  MAX_PUBLIC_IMAGE_BYTES,
  MAX_THUMBNAIL_BYTES,
  createCollection,
  deleteCollection,
  deleteCreation,
  getCreation,
  listCollections,
  moveCreation,
  publishCreation,
  renameCollection,
  saveCreation,
  unpublishCreation,
  type CollectionSummary,
} from "@/lib/account/creations";
import { allow } from "@/lib/account/limits";
import { safeNext } from "@/lib/account/redirects";
import { parseDesign } from "@/lib/account/design";
import { cleanComment, deleteMyReview, MAX_REVIEW_COMMENT, parseRating, saveReview } from "@/lib/account/reviews";
import { recordVisualEvent } from "@/lib/visual/activity";
import {
  changePassword,
  deleteAccount,
  forgotPassword,
  login,
  register,
  resendVerification,
  resetPassword,
  signOutEverywhere,
  updateName,
  verifyEmail,
  type AccountDeps,
  type PasswordIssue,
} from "@/lib/account/service";
import { CODE_TTL_MINUTES } from "@/lib/account/codes";
import { getPool } from "@/lib/db/pool";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import { getMessages, type Messages } from "@/lib/i18n/messages";
import { absoluteUrl, localePath, publicCreationPath, type PagePath } from "@/lib/site";

/**
 * Everything a visitor can change goes through here. Each action starts by finding the language of
 * the page it was sent from (a hidden `lang` field, checked against the site's languages) so the
 * answers are written in it, and, when it needs a signed-in person, by asking who it is: a Server
 * Action is an address anyone can post to, whatever page the form was on. Next.js itself refuses a
 * post that does not come from this site's own pages.
 */

export type AuthState = {
  error?: string;
  notice?: string;
  /** What was typed, sent back so a refused form does not empty itself. Never a password. */
  values?: Record<string, string>;
  /** The "forgot password" form was accepted: the page then offers the next step. */
  sent?: boolean;
} | null;

interface Context {
  lang: Locale;
  t: Messages["account"];
}

async function context(form: FormData): Promise<Context> {
  const requested = form.get("lang");
  const lang = isLocale(requested) ? requested : "en";
  return { lang, t: (await getMessages(lang)).account };
}

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/** A password is read as typed: never trimmed. */
function secret(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

const deps = (): AccountDeps => ({ db: getPool() });

function passwordMessage(t: Context["t"], issue: PasswordIssue): string {
  return { short: t.errors.passwordShort, long: t.errors.passwordLong, repetitive: t.errors.passwordRepetitive, email: t.errors.passwordEmail }[issue];
}

function accountErrorMessage(t: Context["t"], error: AccountError): string {
  switch (error.code) {
    case "limit_creations":
      return interpolate(t.errors.limitCreations, { max: error.detail ?? 0 });
    case "limit_collections":
      return interpolate(t.errors.limitCollections, { max: error.detail ?? 0 });
    case "limit_public":
      return interpolate(t.errors.limitPublic, { max: error.detail ?? 0 });
    case "busy":
      return t.errors.busy;
    case "collection_exists":
      return t.errors.collectionExists;
    case "collection_name":
      return t.errors.collectionName;
    case "design":
      return t.errors.designInvalid;
    case "image":
      // Why a file was refused is for the log, not for the person: it tells an attacker what to change.
      console.warn(JSON.stringify({ type: "account", event: "image_refused", reason: error.cause instanceof Error ? error.cause.message : "unknown" }));
      return t.errors.imageInvalid;
    default:
      return t.errors.notFound;
  }
}

/** Counts an attempt and, when it is one too many, the text to show. */
async function throttled(action: Parameters<typeof allow>[0], t: Context["t"], who?: string): Promise<string | null> {
  const gate = allow(action, who ?? (await requestAddress()));
  return gate.allowed ? null : t.errors.tooMany;
}

/** The accounts cannot work (no database, no key, no mail server, tables missing): said once in the server's log, plainly to the visitor. */
async function unavailable(t: Context["t"]): Promise<string | null> {
  const problem = await accountsProblem();
  if (problem === null) return null;
  console.error(JSON.stringify({ type: "accounts", event: "unavailable", problem }));
  return t.errors.generic;
}

// ---------------------------------------------------------------------------------------------
// Signing up, confirming, signing in and out

export async function registerAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const email = text(form, "email");
  const values = { name: text(form, "name"), email };
  if (!signupsOpen()) return { error: t.register.closed, values };
  const blocked = (await unavailable(t)) ?? (await throttled("register", t));
  if (blocked) return { error: blocked, values };

  const result = await register(deps(), { email, password: secret(form, "password"), name: values.name, locale: lang });
  if (!result.ok) {
    if (result.error === "password") return { error: passwordMessage(t, result.issue), values };
    const message = { email: t.errors.emailInvalid, name: t.errors.nameInvalid, busy: t.errors.busy }[result.error];
    return { error: message, values };
  }
  // The same page whether or not the address was new: "if it can be used, a code is on its way".
  redirect(`${localePath(lang, "/verify")}?email=${encodeURIComponent(email.toLowerCase())}`);
}

export async function verifyAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const email = text(form, "email");
  const values = { email };
  const blocked = (await unavailable(t)) ?? (await throttled("verify", t));
  if (blocked) return { error: blocked, values };
  if (!(await verifyEmail(deps(), { email, code: text(form, "code") })).ok) return { error: t.errors.wrongCode, values };
  redirect(`${localePath(lang, "/login")}?notice=verified`);
}

export async function resendAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const email = text(form, "email");
  const blocked = (await unavailable(t)) ?? (await throttled("resend", t));
  if (blocked) return { error: blocked, values: { email } };
  await resendVerification(deps(), { email, locale: lang });
  return { notice: t.verify.resent, values: { email } };
}

export async function loginAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const email = text(form, "email");
  const values = { email };
  const blocked = (await unavailable(t)) ?? (await throttled("login", t));
  if (blocked) return { error: blocked, values };

  const result = await login(deps(), { email, password: secret(form, "password"), locale: lang });
  if (!result.ok) {
    if (result.error === "unverified") redirect(`${localePath(lang, "/verify")}?email=${encodeURIComponent(email.toLowerCase())}&unverified=1`);
    if (result.error === "locked") return { error: interpolate(t.errors.locked, { minutes: Math.max(1, Math.ceil(result.retryAfterSeconds / 60)) }), values };
    const message = { invalid: t.errors.invalidCredentials, disabled: t.errors.disabled, busy: t.errors.busy }[result.error];
    return { error: message, values };
  }
  await startUserSession(result.token, result.expiresAt);
  redirect(safeNext(form.get("next"), lang) ?? localePath(lang, "/account"));
}

export async function logoutAction(form: FormData): Promise<void> {
  const { lang } = await context(form);
  await endUserSession();
  redirect(`${localePath(lang, "/login")}?notice=signedOut`);
}

// ---------------------------------------------------------------------------------------------
// Forgotten password

export async function forgotAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const email = text(form, "email");
  const blocked = (await unavailable(t)) ?? (await throttled("forgot", t));
  if (blocked) return { error: blocked, values: { email } };
  await forgotPassword(deps(), { email, locale: lang });
  // The same answer for every address.
  return { notice: interpolate(t.forgot.sent, { minutes: CODE_TTL_MINUTES }), values: { email }, sent: true };
}

export async function resetAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const email = text(form, "email");
  const values = { email };
  const blocked = (await unavailable(t)) ?? (await throttled("verify", t));
  if (blocked) return { error: blocked, values };

  const result = await resetPassword(deps(), { email, code: text(form, "code"), newPassword: secret(form, "password") });
  if (!result.ok) {
    if (result.error === "password") return { error: passwordMessage(t, result.issue), values };
    return { error: result.error === "busy" ? t.errors.busy : t.errors.wrongCode, values };
  }
  redirect(`${localePath(lang, "/login")}?notice=reset`);
}

// ---------------------------------------------------------------------------------------------
// The signed-in person's settings

async function signedIn(lang: Locale, comeBackTo: PagePath = "/account/settings") {
  const user = await currentUser();
  if (user === null) redirect(`${localePath(lang, "/login")}?next=${encodeURIComponent(localePath(lang, comeBackTo))}`);
  return user;
}

export async function updateNameAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const user = await signedIn(lang);
  const result = await updateName(deps(), user.id, text(form, "name"));
  return result.ok ? { notice: t.settings.nameSaved, values: { name: text(form, "name") } } : { error: t.errors.nameInvalid, values: { name: text(form, "name") } };
}

export async function changePasswordAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const user = await signedIn(lang);
  const blocked = await throttled("write", t, user.id);
  if (blocked) return { error: blocked };
  const result = await changePassword(deps(), user.id, { current: secret(form, "current"), next: secret(form, "password"), keepToken: await currentToken() });
  if (result.ok) return { notice: t.settings.passwordChanged };
  if (result.error === "password") return { error: passwordMessage(t, result.issue) };
  return { error: { wrong_password: t.errors.wrongPassword, busy: t.errors.busy, not_found: t.errors.notSignedIn }[result.error] };
}

export async function signOutEverywhereAction(form: FormData): Promise<void> {
  const { lang } = await context(form);
  const user = await signedIn(lang);
  await signOutEverywhere(deps(), user.id);
  await endUserSession();
  redirect(`${localePath(lang, "/login")}?notice=signedOut`);
}

export async function deleteAccountAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const user = await signedIn(lang);
  const blocked = await throttled("write", t, user.id);
  if (blocked) return { error: blocked };
  const result = await deleteAccount(deps(), user.id, secret(form, "password"));
  if (!result.ok) return { error: { wrong_password: t.errors.wrongPassword, busy: t.errors.busy, not_found: t.errors.notSignedIn }[result.error] };
  await endUserSession();
  redirect(`${localePath(lang, "/login")}?notice=deleted`);
}

// ---------------------------------------------------------------------------------------------
// Saving and sharing, called from the visual creator (they answer with data, not with a redirect)

export type SaveResult =
  | { ok: true; id: string; collections: CollectionSummary[]; collectionId: string | null; publicSlug: string | null }
  | { ok: false; error: string };

/**
 * Bytes of a file field, or null when there is none. A field that is a string, not a file, is no
 * file. A file over the limit is not read at all.
 */
async function fileBytes(form: FormData, name: string, maxBytes: number): Promise<Uint8Array | null> {
  const value = form.get(name);
  if (typeof value === "string" || value === null) return null;
  if (value.size > maxBytes) throw new AccountError("image");
  return new Uint8Array(await value.arrayBuffer());
}

export async function saveCreationAction(form: FormData): Promise<SaveResult> {
  const { lang, t } = await context(form);
  const user = await currentUser();
  if (user === null) return { ok: false, error: t.errors.notSignedIn };
  const blocked = await throttled("write", t, user.id);
  if (blocked) return { ok: false, error: blocked };

  const rawDesign = text(form, "design");
  if (rawDesign.length === 0 || rawDesign.length > 8000) return { ok: false, error: t.errors.designInvalid };
  let design: unknown;
  try {
    design = JSON.parse(rawDesign);
  } catch {
    return { ok: false, error: t.errors.designInvalid };
  }
  try {
    const saved = await saveCreation(getPool(), user.id, {
      id: text(form, "creationId") || null,
      design,
      title: text(form, "title") || null,
      collectionId: text(form, "collectionId") || null,
      newCollectionName: text(form, "newCollection") || null,
      thumbnail: await fileBytes(form, "thumbnail", MAX_THUMBNAIL_BYTES),
    });
    // A visual saved for the first time is counted for the back office (an edit is not a new visual). Counting never fails a save.
    if (text(form, "creationId") === "") await countSavedVisual(design, lang);
    const [collections, record] = await Promise.all([listCollections(getPool(), user.id), getCreation(getPool(), user.id, saved.id)]);
    return { ok: true, id: saved.id, collections, collectionId: saved.collectionId, publicSlug: record?.publicSlug ?? null };
  } catch (error) {
    if (error instanceof AccountError) return { ok: false, error: accountErrorMessage(t, error) };
    throw error;
  }
}

/** Reports a new saved visual to the back office's figures: its settings, never who or what it says. */
async function countSavedVisual(rawDesign: unknown, lang: Locale): Promise<void> {
  const design = parseDesign(rawDesign);
  if (design === null) return;
  try {
    await recordVisualEvent(getPool(), {
      kind: "save",
      format: design.format,
      background: design.background,
      font: design.font,
      textSource: design.quoteId === null ? "own" : "library",
      locale: lang,
      signedIn: true,
    });
  } catch (error) {
    if ((error as { code?: string }).code !== "42P01") console.error(JSON.stringify({ type: "activity", event: "record_failed", error: error instanceof Error ? error.message : "unknown" }));
  }
}

export type PublishResult = { ok: true; slug: string; url: string } | { ok: false; error: string };

export async function publishCreationAction(form: FormData): Promise<PublishResult> {
  const { lang, t } = await context(form);
  const user = await currentUser();
  if (user === null) return { ok: false, error: t.errors.notSignedIn };
  const blocked = await throttled("publish", t, user.id);
  if (blocked) return { ok: false, error: blocked };
  try {
    const image = await fileBytes(form, "image", MAX_PUBLIC_IMAGE_BYTES);
    if (image === null) return { ok: false, error: t.errors.imageInvalid };
    const { slug } = await publishCreation(getPool(), user.id, text(form, "creationId"), image);
    return { ok: true, slug, url: absoluteUrl(localePath(lang, publicCreationPath(slug))) };
  } catch (error) {
    if (error instanceof AccountError) return { ok: false, error: accountErrorMessage(t, error) };
    throw error;
  }
}

export async function unpublishCreationAction(form: FormData): Promise<{ ok: boolean; error?: string }> {
  const { t } = await context(form);
  const user = await currentUser();
  if (user === null) return { ok: false, error: t.errors.notSignedIn };
  try {
    await unpublishCreation(getPool(), user.id, text(form, "creationId"));
    return { ok: true };
  } catch (error) {
    if (error instanceof AccountError) return { ok: false, error: accountErrorMessage(t, error) };
    throw error;
  }
}

// ---------------------------------------------------------------------------------------------
// The gallery (forms on the page: they redirect back with a short code, never with text)

function galleryAddress(lang: Locale, form: FormData, extra: Record<string, string>): string {
  const params = new URLSearchParams();
  const collection = text(form, "keep_c");
  if (collection !== "" && collection !== "all") params.set("c", collection);
  const page = Number.parseInt(text(form, "keep_page"), 10);
  if (Number.isInteger(page) && page > 1) params.set("page", String(page));
  for (const [key, value] of Object.entries(extra)) params.set(key, value);
  const query = params.toString();
  return `${localePath(lang, "/account")}${query === "" ? "" : `?${query}`}`;
}

/** Runs one gallery change for the signed-in person, and goes back to the gallery with a code for what happened. */
async function gallery(form: FormData, ok: string, work: (userId: string) => Promise<Record<string, string> | void>): Promise<never> {
  const { lang } = await context(form);
  const user = await currentUser();
  if (user === null) redirect(`${localePath(lang, "/login")}?next=${encodeURIComponent(localePath(lang, "/account"))}`);
  if (!allow("write", user.id).allowed) redirect(galleryAddress(lang, form, { err: "too_many" }));
  let extra: Record<string, string> = {};
  try {
    extra = (await work(user.id)) ?? {};
  } catch (error) {
    if (error instanceof AccountError) redirect(galleryAddress(lang, form, { err: error.code }));
    throw error;
  }
  redirect(galleryAddress(lang, form, { ok, ...extra }));
}

export async function moveCreationAction(form: FormData): Promise<void> {
  await gallery(form, "moved", (userId) => moveCreation(getPool(), userId, text(form, "creationId"), text(form, "collectionId") || null));
}

export async function deleteCreationAction(form: FormData): Promise<void> {
  await gallery(form, "deleted", (userId) => deleteCreation(getPool(), userId, text(form, "creationId")));
}

export async function createCollectionAction(form: FormData): Promise<void> {
  await gallery(form, "collection_added", async (userId) => {
    const created = await createCollection(getPool(), userId, text(form, "name"));
    // Show the new collection: that is where the person will want to be.
    return { c: created.id };
  });
}

export async function renameCollectionAction(form: FormData): Promise<void> {
  await gallery(form, "collection_renamed", (userId) => renameCollection(getPool(), userId, text(form, "collectionId"), text(form, "name")));
}

export async function deleteCollectionAction(form: FormData): Promise<void> {
  await gallery(form, "collection_deleted", async (userId) => {
    await deleteCollection(getPool(), userId, text(form, "collectionId"));
    // The collection that was open is gone: back to all of them.
    const extra: Record<string, string> = text(form, "keep_c") === text(form, "collectionId") ? { c: "all" } : {};
    return extra;
  });
}

// ---------------------------------------------------------------------------------------------
// A review of the site: stars and a comment that reach the back office first (lib/account/reviews.ts)

/** Sends a review. A refusal answers in place, with what was typed; success goes back to the page with a short code. */
export async function saveReviewAction(_previous: AuthState, form: FormData): Promise<AuthState> {
  const { lang, t } = await context(form);
  const user = await signedIn(lang, "/account/review");
  const comment = form.get("comment");
  const values = { rating: text(form, "rating"), comment: typeof comment === "string" ? comment : "" };
  const blocked = await throttled("write", t, user.id);
  if (blocked) return { error: blocked, values };

  const rating = parseRating(values.rating);
  if (rating === null) return { error: t.errors.ratingInvalid, values };
  const cleaned = cleanComment(values.comment);
  if (!cleaned.ok) return { error: interpolate(t.errors.commentTooLong, { max: MAX_REVIEW_COMMENT }), values };

  const { created } = await saveReview(getPool(), user.id, { rating, comment: cleaned.comment, authorName: user.displayName, locale: lang });
  redirect(`${localePath(lang, "/account/review")}?ok=${created ? "saved" : "updated"}`);
}

export async function deleteReviewAction(form: FormData): Promise<void> {
  const { lang } = await context(form);
  const user = await signedIn(lang, "/account/review");
  if (!allow("write", user.id).allowed) redirect(`${localePath(lang, "/account/review")}?err=too_many`);
  await deleteMyReview(getPool(), user.id);
  redirect(`${localePath(lang, "/account/review")}?ok=deleted`);
}
