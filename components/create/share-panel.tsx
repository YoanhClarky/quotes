"use client";

import { useId, useRef, useState, useSyncExternalStore } from "react";

import { publishCreationAction, unpublishCreationAction } from "@/app/account-actions";
import type { Locale } from "@/lib/i18n/config";
import type { Messages } from "@/lib/i18n/messages";
import { absoluteUrl, localePath, publicCreationPath } from "@/lib/site";

import { Field } from "./controls";
import type { SavedCreation } from "./save-panel";

/**
 * Sharing an image. Everybody gets the same ways out, because what they make belongs to them and
 * the site gains nothing from keeping it behind an account:
 *  - the share menu of the device (a phone then offers TikTok, Instagram, WhatsApp, Facebook...), with
 *    the image itself and the caption;
 *  - Facebook, TikTok and YouTube, as far as each one allows. Facebook shares a link, so it needs a
 *    public one (below). TikTok and YouTube have no address that posts an image for you: the image is
 *    downloaded, the caption is copied, and their upload page opens.
 * A public link is the one thing that needs an account: a saved creation, an image the browser draws
 * without any photo of the person's, and a page anybody with the address can open.
 */

/** Whether this browser can hand a file to the device's share menu. Asked of the browser, never changes while the page is open. */
function canShareFiles(): boolean {
  try {
    const probe = new File([new Blob(["x"])], "x.png", { type: "image/png" });
    return typeof navigator.share === "function" && typeof navigator.canShare === "function" && navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}
const subscribeToNothing = () => () => undefined;

const button = "inline-flex h-11 items-center justify-center border border-fg px-4 text-[0.9375rem] font-semibold text-fg hover:bg-fg hover:text-bg disabled:cursor-not-allowed disabled:opacity-50";
const accent = "inline-flex h-11 items-center justify-center bg-accent px-4 text-[0.9375rem] font-semibold text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

export interface RenderOptions {
  /** Whether the person's own photo may be on the image. Never for anything that is uploaded. */
  photo: boolean;
  type: "image/png" | "image/jpeg";
  quality?: number;
  maxWidth?: number;
}

export function SharePanel({
  lang,
  labels,
  host,
  signedIn,
  creation,
  disabled,
  failure,
  fileName,
  renderBlob,
  download,
  onPublicChange,
}: {
  lang: Locale;
  labels: Messages["account"]["share"];
  /** The site's own address, for "Made with ...". */
  host: string;
  signedIn: boolean;
  creation: SavedCreation | null;
  /** Nothing to share yet (no text). */
  disabled: boolean;
  /** What to say when something goes wrong that the person can only retry. */
  failure: string;
  fileName: string;
  renderBlob: (options: RenderOptions) => Promise<Blob | null>;
  download: () => void;
  onPublicChange: (slug: string | null) => void;
}) {
  const base = useId();
  const captionRef = useRef<HTMLTextAreaElement>(null);
  // English on purpose, whatever the language of the page: it is the line that tells people where the image came from.
  const [caption, setCaption] = useState(`Made with ${host}`);
  // False on the server and during hydration, then what the browser says: no mismatch, no effect.
  const canNative = useSyncExternalStore(subscribeToNothing, canShareFiles, () => false);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const publicUrl = creation?.publicSlug ? absoluteUrl(localePath(lang, publicCreationPath(creation.publicSlug))) : null;

  /**
   * Copies text, in two ways at once. The old synchronous one (select a hidden field and ask the
   * browser to copy) works while the page still has focus, which is exactly the moment a copy has to
   * happen when a new tab is about to open: after that the page is no longer focused and the modern,
   * asynchronous API is refused. So both are started now, before anything else is done.
   */
  function copy(text: string, done: string) {
    let copied = false;
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
    document.body.append(field);
    field.select();
    try {
      copied = document.execCommand("copy");
    } catch {
      copied = false;
    }
    field.remove();
    if (typeof navigator.clipboard?.writeText === "function") {
      copied = true;
      navigator.clipboard.writeText(text).catch(() => undefined);
    }
    if (copied) setNote({ kind: "ok", text: done });
    else {
      // Nothing could copy (an old browser): leave the caption selected for the person to copy.
      captionRef.current?.select();
      setNote(null);
    }
  }

  async function shareNative() {
    setBusy("native");
    try {
      const blob = await renderBlob({ photo: true, type: "image/png" });
      if (!blob) return;
      const file = new File([blob], fileName, { type: "image/png" });
      await navigator.share({ files: [file], text: caption });
    } catch (error) {
      // Closing the share menu is not a failure.
      if (!(error instanceof DOMException && error.name === "AbortError")) setNote({ kind: "error", text: failure });
    } finally {
      setBusy(null);
    }
  }

  /**
   * TikTok and YouTube: copy the caption (first: see `copy`), open their page at once (a pop-up is only
   * allowed straight after the click), then download the image.
   */
  function viaDownload(address: string) {
    copy(caption, labels.helperStep);
    window.open(address, "_blank", "noopener,noreferrer");
    download();
  }

  function facebook() {
    const target = publicUrl ?? absoluteUrl(localePath(lang));
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(target)}`, "_blank", "noopener,noreferrer");
  }

  async function publish() {
    if (!creation) return;
    setBusy("publish");
    setNote(null);
    try {
      const image = await renderBlob({ photo: false, type: "image/png" });
      if (!image) return;
      const form = new FormData();
      form.set("lang", lang);
      form.set("creationId", creation.id);
      form.set("image", image, "public.png");
      const result = await publishCreationAction(form);
      if (!result.ok) {
        setNote({ kind: "error", text: result.error });
        return;
      }
      onPublicChange(result.slug);
    } catch {
      setNote({ kind: "error", text: failure });
    } finally {
      setBusy(null);
    }
  }

  async function stop() {
    if (!creation) return;
    setBusy("stop");
    try {
      const form = new FormData();
      form.set("lang", lang);
      form.set("creationId", creation.id);
      const result = await unpublishCreationAction(form);
      if (result.ok) onPublicChange(null);
      else setNote({ kind: "error", text: result.error ?? failure });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <h2 className="font-serif text-xl leading-snug">{labels.title}</h2>

      <Field label={labels.captionLabel} htmlFor={`${base}-caption`}>
        <textarea
          ref={captionRef}
          id={`${base}-caption`}
          value={caption}
          rows={2}
          maxLength={500}
          dir="auto"
          onChange={(event) => setCaption(event.target.value)}
          className="w-full border border-line bg-bg px-3 py-2 text-base text-fg"
        />
        <p className="mt-2 text-sm text-muted">{labels.captionHint}</p>
      </Field>

      <div className="space-y-3">
        {canNative ? (
          <div>
            <button type="button" disabled={disabled || busy !== null} onClick={() => void shareNative()} className={accent}>
              {labels.native}
            </button>
            <p className="mt-2 text-sm text-muted">{labels.nativeHint}</p>
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={disabled} onClick={facebook} className={button}>
            {labels.facebook}
          </button>
          <button type="button" disabled={disabled} onClick={() => viaDownload("https://www.tiktok.com/upload")} className={button}>
            {labels.tiktok}
          </button>
          <button type="button" disabled={disabled} onClick={() => viaDownload("https://studio.youtube.com/")} className={button}>
            {labels.youtube}
          </button>
          <button type="button" onClick={() => copy(caption, labels.copied)} className={button}>
            {labels.copyCaption}
          </button>
        </div>
        <p className="text-sm text-muted">{labels.facebookHint}</p>
      </div>

      <section aria-labelledby={`${base}-public`} className="space-y-3 border-t border-line pt-6">
        <h3 id={`${base}-public`} className="eyebrow">
          {labels.publicTitle}
        </h3>
        {!signedIn ? (
          <p className="text-base text-muted">{labels.signInToLink}</p>
        ) : !creation ? (
          <p className="text-base text-muted">{labels.saveFirst}</p>
        ) : (
          <>
            <p className="text-base text-muted">{labels.publicText}</p>
            {publicUrl ? (
              <>
                <input readOnly aria-label={labels.publicTitle} value={publicUrl} onFocus={(event) => event.currentTarget.select()} dir="ltr" className="h-11 w-full border border-line bg-sunken px-3 text-sm text-fg" />
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => copy(publicUrl, labels.linkCopied)} className={button}>
                    {labels.copyLink}
                  </button>
                  <button type="button" disabled={disabled || busy !== null} onClick={() => void publish()} className={button}>
                    {busy === "publish" ? labels.publishing : labels.updatePublic}
                  </button>
                  <button type="button" disabled={busy !== null} onClick={() => void stop()} className={button}>
                    {labels.stopSharing}
                  </button>
                </div>
              </>
            ) : (
              <button type="button" disabled={disabled || busy !== null} onClick={() => void publish()} className={accent}>
                {busy === "publish" ? labels.publishing : labels.makePublic}
              </button>
            )}
          </>
        )}
      </section>

      <div aria-live="polite">
        {note ? (
          <p role={note.kind === "error" ? "alert" : "status"} className={note.kind === "error" ? "border border-accent px-3 py-2.5 text-sm text-accent" : "text-base"}>
            {note.text}
          </p>
        ) : null}
      </div>
    </div>
  );
}
