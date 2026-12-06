"use client";

import { useId, useState } from "react";

import { saveCreationAction } from "@/app/account-actions";
import type { CollectionSummary } from "@/lib/account/creations";
import type { CreationDesign } from "@/lib/account/design";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { localePath } from "@/lib/site";

import { Field, inputClass } from "./controls";

/** Where a creation that is not saved yet waits while its maker signs in or signs up in the same tab. */
export const PENDING_DESIGN_KEY = "quotes.pendingDesign";

export interface SavedCreation {
  id: string;
  title: string | null;
  collectionId: string | null;
  publicSlug: string | null;
}

const NEW_COLLECTION = "__new__";

const primary = "inline-flex h-12 items-center justify-center bg-accent px-6 text-base font-semibold text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";
const secondary = "inline-flex h-12 items-center justify-center border border-fg px-6 text-base font-semibold text-fg hover:bg-fg hover:text-bg disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Saving a creation: a title, a collection (one of the person's, or a new one made on the spot),
 * and one button. Someone who is not signed in is offered an account instead, and their creation
 * is kept in this tab (sessionStorage, never sent anywhere) so it is still there when they come back.
 */
export function SavePanel({
  lang,
  labels,
  signedIn,
  collections,
  creation,
  photoInUse,
  photoLost,
  disabled,
  getDesign,
  renderThumbnail,
  onSaved,
}: {
  lang: Locale;
  labels: Messages["account"]["save"];
  signedIn: boolean;
  collections: CollectionSummary[];
  creation: SavedCreation | null;
  /** A photo is the background now: it will not be saved. */
  photoInUse: boolean;
  /** The creation was opened without the photo it used to have. */
  photoLost: boolean;
  /** Nothing to save yet (no text). */
  disabled: boolean;
  getDesign: () => CreationDesign;
  renderThumbnail: () => Promise<Blob | null>;
  onSaved: (creation: SavedCreation, collections: CollectionSummary[]) => void;
}) {
  const base = useId();
  const [title, setTitle] = useState(creation?.title ?? "");
  const [collection, setCollection] = useState(creation?.collectionId ?? "");
  const [newName, setNewName] = useState("");
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; message?: string }>({ kind: "idle" });

  const here = typeof window === "undefined" ? localePath(lang, "/create") : `${window.location.pathname}`;
  const remember = () => {
    try {
      window.sessionStorage.setItem(PENDING_DESIGN_KEY, JSON.stringify(getDesign()));
    } catch {
      // A browser that refuses storage just loses the creation: the account pages still work.
    }
  };

  async function save(asNew: boolean) {
    setState({ kind: "saving" });
    try {
      const form = new FormData();
      form.set("lang", lang);
      form.set("design", JSON.stringify(getDesign()));
      form.set("title", title);
      if (creation && !asNew) form.set("creationId", creation.id);
      if (collection === NEW_COLLECTION) form.set("newCollection", newName);
      else if (collection !== "") form.set("collectionId", collection);
      const thumbnail = await renderThumbnail();
      if (thumbnail) form.set("thumbnail", thumbnail, "thumbnail.jpg");

      const result = await saveCreationAction(form);
      if (!result.ok) {
        setState({ kind: "error", message: result.error });
        return;
      }
      onSaved({ id: result.id, title: title.trim() === "" ? null : title.trim(), collectionId: result.collectionId, publicSlug: result.publicSlug }, result.collections);
      setCollection(result.collectionId ?? "");
      setNewName("");
      setState({ kind: "saved" });
    } catch {
      setState({ kind: "error", message: labels.failed });
    }
  }

  if (!signedIn) {
    return (
      <div className="space-y-4">
        <h2 className="font-serif text-xl leading-snug">{labels.signInTitle}</h2>
        <p className="text-base text-muted">{labels.signInText}</p>
        <div className="flex flex-wrap gap-3">
          <a href={`${localePath(lang, "/login")}?next=${encodeURIComponent(here)}`} onClick={remember} className={primary}>
            {labels.signInLink}
          </a>
          <a href={localePath(lang, "/register")} onClick={remember} className={secondary}>
            {labels.registerLink}
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <h2 className="font-serif text-xl leading-snug">{labels.panelTitle}</h2>
      {photoInUse ? <p className="border border-line bg-sunken px-3 py-2.5 text-sm">{labels.photoNote}</p> : null}
      {photoLost ? <p className="border border-line bg-sunken px-3 py-2.5 text-sm">{labels.openedPhoto}</p> : null}

      <Field label={labels.titleLabel} htmlFor={`${base}-title`}>
        <input id={`${base}-title`} value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
      </Field>

      <Field label={labels.collectionLabel} htmlFor={`${base}-collection`}>
        <select id={`${base}-collection`} value={collection} onChange={(event) => setCollection(event.target.value)} className={inputClass}>
          <option value="">{labels.noCollection}</option>
          {collections.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
          <option value={NEW_COLLECTION}>{labels.newCollectionOption}</option>
        </select>
      </Field>

      {collection === NEW_COLLECTION ? (
        <Field label={labels.newCollectionLabel} htmlFor={`${base}-new`}>
          <input id={`${base}-new`} value={newName} maxLength={60} onChange={(event) => setNewName(event.target.value)} className={inputClass} />
        </Field>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" disabled={disabled || state.kind === "saving" || (collection === NEW_COLLECTION && newName.trim() === "")} onClick={() => void save(false)} className={primary}>
          {state.kind === "saving" ? labels.saving : creation ? labels.update : labels.submit}
        </button>
        {creation ? (
          <button type="button" disabled={disabled || state.kind === "saving"} onClick={() => void save(true)} className={secondary}>
            {labels.saveAsNew}
          </button>
        ) : null}
      </div>

      <div aria-live="polite">
        {state.kind === "saved" ? (
          <p className="text-base">
            {labels.saved}{" "}
            <a href={localePath(lang, "/account")} className="font-semibold underline underline-offset-4 hover:text-accent">
              {labels.viewAll}
            </a>
          </p>
        ) : null}
        {state.kind === "error" ? (
          <p role="alert" className="border border-accent px-3 py-2.5 text-sm text-accent">
            {state.message}
          </p>
        ) : null}
      </div>
    </div>
  );
}
