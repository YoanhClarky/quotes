"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { CollectionSummary } from "@/lib/account/creations";
import { designFromSettings, parseDesign, settingsFromDesign, type CreationDesign } from "@/lib/account/design";
import { LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import { interpolate, languageName } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { pickLocalized, type PublicQuote } from "@/lib/quotes/types";
import { availableTextChoices, creditFor, isTextChoice, resolveVisualText, type TextChoice } from "@/lib/visual/choice";
import { drawPoster, loadPosterFonts, readPosterColors, sampleLuminance, type PosterResult } from "@/lib/visual/draw";
import { trackDownloadAction } from "@/app/track-actions";
import { HEADER_BYTES, isUsableSize, readImageSize } from "@/lib/visual/image-header";
import {
  VISUAL_FORMATS,
  VISUAL_FORMAT_KEYS,
  VISUAL_STYLES,
  isVisualFormat,
  visualFileName,
  type VisualFormat,
  type VisualStyle,
} from "@/lib/visual/formats";
import {
  ALIGNMENTS,
  DIM_RANGE,
  FONT_CHOICES,
  LIMITS,
  SIZE_RANGE,
  isAlignment,
  isBackgroundChoice,
  isFontChoice,
  limitText,
  type Alignment,
  type BackgroundChoice,
  type FontChoice,
} from "@/lib/visual/options";
import { hasNothingToDraw, makeSpec, type CreatorState, type DrawEnvironment, type ProbeKey } from "@/lib/visual/spec";

import { PaletteIcon, PhotoIcon } from "@/components/site/icons";
import { Choice, ColourField, Field, Slider, Tabs, Toggle, inputClass, panelId, tabId } from "./controls";
import { PENDING_DESIGN_KEY, SavePanel, type SavedCreation } from "./save-panel";
import { SharePanel, type RenderOptions } from "./share-panel";

export type CreatorLabels = Messages["create"] & {
  styles: Record<VisualStyle, string>;
  formats: Record<VisualFormat, string>;
};

/** The value of the quote list's last entry: the visitor's own text. */
const OWN = "__own__";

type TabKey = "content" | "elements" | "background" | "style" | "format" | "save" | "share";

/** How long the image waits for its fonts before it is drawn with what is already there (then redrawn). */
const FONT_WAIT_MS = 2500;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

/** What the browser said went wrong, short enough to show under the error and to read out. */
function describe(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}

/** The font stacks the images are drawn with, read from hidden probes so they match the site's CSS exactly. */
const PROBES: Array<{ key: ProbeKey; className: string }> = [
  { key: "serif", className: "font-poster-serif" },
  { key: "elegant", className: "font-poster-elegant" },
  { key: "sans", className: "font-poster-sans" },
  { key: "hand", className: "font-poster-hand" },
  { key: "display", className: "font-poster-display" },
  { key: "serifAr", className: "font-poster-serif-ar" },
  { key: "sansAr", className: "font-poster-sans-ar" },
];

const FONT_CLASS: Record<FontChoice, string> = {
  serif: "font-poster-serif",
  elegant: "font-poster-elegant",
  sans: "font-poster-sans",
  hand: "font-poster-hand",
  display: "font-poster-display",
};

const SWATCH: Record<VisualStyle, string> = {
  paper: "bg-[var(--tile-paper-bg)]",
  ink: "bg-[var(--tile-ink-bg)]",
  clay: "bg-[var(--tile-clay-bg)]",
};

interface LoadedImage {
  bitmap: ImageBitmap;
  /** Average luminance of the picture, to choose a readable text colour. */
  luminance: number;
}

/** Where the quote sits on the image and how it is set: what a text field laid over it must match. */
interface Metrics extends PosterResult {
  foreground: string;
  fontFamily: string;
  weight: number;
  dir: "ltr" | "rtl";
  align: Alignment;
  alt: string;
}

/** The font stacks and style colours, read from the page. Null until the probes are in the page. */
function readEnvironment(probes: Partial<Record<ProbeKey, HTMLSpanElement | null>>): DrawEnvironment | null {
  const stacks: Partial<Record<ProbeKey, string>> = {};
  for (const probe of PROBES) {
    const node = probes[probe.key];
    if (!node) return null;
    stacks[probe.key] = getComputedStyle(node).fontFamily;
  }
  return {
    stacks: stacks as Record<ProbeKey, string>,
    presets: { paper: readPosterColors("paper"), ink: readPosterColors("ink"), clay: readPosterColors("clay") },
  };
}

/** A short, language-neutral name for a quote in a list: how it starts, and who said it. */
function quoteOption(quote: PublicQuote, locale: Locale): string {
  const text = quote.translations[locale] ?? quote.text;
  const start = text.length > 38 ? `${text.slice(0, 38).trimEnd()}…` : text;
  return `${start} · ${pickLocalized(quote.author.name, locale)}`;
}

/**
 * The visual creator. The image is the editor: tap the text on it and write, right there. Below it
 * are the settings, one group at a time (text, elements, background, style, format), so a phone
 * never has to scroll through a long form and the image stays in view. It is drawn in this browser
 * with a canvas, so Arabic and Chinese come out right, and nothing is uploaded: a photo you choose
 * never leaves your device.
 */
export function VisualCreator({
  quotes,
  locale,
  labels,
  brand,
  initialQuoteId,
  initialDesign = null,
  initialCreation = null,
  account,
  accountLabels,
  accountFailure,
}: {
  quotes: PublicQuote[];
  locale: Locale;
  labels: CreatorLabels;
  brand: string;
  /** The quote to start with, when the visitor comes from one ("Create a visual from this quote"). Ignored if it is not in `quotes`. */
  initialQuoteId?: string;
  /** A saved creation being reopened: its settings. */
  initialDesign?: CreationDesign | null;
  /** The same creation as a record (id, title, collection, public link), so saving updates it. */
  initialCreation?: SavedCreation | null;
  /** Who is making this: signed in or not, and the collections they can put a creation in. */
  account: { signedIn: boolean; collections: CollectionSummary[] };
  accountLabels: { save: Messages["account"]["save"]; share: Messages["account"]["share"] };
  /** What to say when saving or sharing fails in a way the person can only retry. */
  accountFailure: string;
}) {
  // A reopened creation starts the creator on its settings; otherwise on the defaults below.
  const start = initialDesign ? settingsFromDesign(initialDesign, quotes.map((candidate) => candidate.id)) : null;
  // ---- content
  // The creator starts on "write my own text". It starts on a library quote only when the visitor came from one
  // ("Create a visual from this quote"), and a reopened creation on whatever it was made from.
  const [source, setSource] = useState<string>(
    start ? (start.quoteId ?? OWN) : (quotes.find((candidate) => candidate.id === initialQuoteId)?.id ?? OWN),
  );
  const quote = source === OWN ? null : (quotes.find((candidate) => candidate.id === source) ?? quotes[0] ?? null);
  const choices = quote ? availableTextChoices(quote) : [];
  const [wanted, setWanted] = useState<TextChoice>(start?.choice ?? locale);
  // Keep the wanted language when the quote has it, else the quote's original.
  const choice: TextChoice = choices.includes(wanted) ? wanted : "original";
  const [ownText, setOwnText] = useState(start?.ownText ?? "");
  const [ownAuthor, setOwnAuthor] = useState(start?.ownAuthor ?? "");
  const [ownSource, setOwnSource] = useState(start?.ownSource ?? "");
  const [elements, setElements] = useState(start?.elements ?? { logo: true, quoteMarks: true, author: true, source: true, address: true });

  // ---- look
  const [background, setBackground] = useState<BackgroundChoice>(start?.background ?? "clay");
  const [customBackground, setCustomBackground] = useState(start?.customBackground ?? "#d61f4b");
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [dim, setDim] = useState<number>(start?.dim ?? DIM_RANGE.initial);
  const [customText, setCustomText] = useState(start?.customText ?? false);
  const [textColour, setTextColour] = useState(start?.textColour ?? "#ffffff");
  const [font, setFont] = useState<FontChoice>(start?.font ?? "serif");
  const [size, setSize] = useState<number>(start?.size ?? SIZE_RANGE.initial);
  const [align, setAlign] = useState<Alignment>(start?.align ?? "start");
  const [format, setFormat] = useState<VisualFormat>(start?.format ?? "square");

  // ---- the editor itself
  const [tab, setTab] = useState<TabKey>("content");
  // The creation being worked on, once it is saved, and the collections to put it in.
  const [creation, setCreation] = useState<SavedCreation | null>(initialCreation);
  const [collections, setCollections] = useState<CollectionSummary[]>(account.collections);
  const [photoLost, setPhotoLost] = useState(start?.photoLost ?? false);
  const [editing, setEditing] = useState(false);
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [scale, setScale] = useState(0);
  /** Why the image could not be made (the browser's own words), or null while all is well. */
  const [failure, setFailure] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const probes = useRef<Partial<Record<ProbeKey, HTMLSpanElement | null>>>({});
  const imageRef = useRef<LoadedImage | null>(null);
  const stateRef = useRef<CreatorState | null>(null);
  const base = useId();

  const state = useMemo<CreatorState>(
    () => ({
      quote,
      choice,
      locale,
      ownText,
      ownAuthor,
      ownSource,
      placeholder: labels.ownTextPlaceholder,
      elements,
      background,
      customBackground,
      image,
      dim,
      customText,
      textColour,
      font,
      size,
      align,
      format,
      brand,
    }),
    [quote, choice, locale, ownText, ownAuthor, ownSource, labels.ownTextPlaceholder, elements, background, customBackground, image, dim, customText, textColour, font, size, align, format, brand],
  );
  const empty = hasNothingToDraw(state);

  // Draw the image whenever anything changes. While the visitor types on it, the quote is left out
  // here: the text field laid over the picture shows it, and only its place is measured.
  useEffect(() => {
    stateRef.current = state;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const environment = readEnvironment(probes.current);
    if (!environment) return;
    const spec = makeSpec(state, environment, editing);

    let cancelled = false;
    const paint = () => {
      const result = drawPoster(canvas, spec);
      setMetrics({
        ...result,
        foreground: spec.foreground,
        fontFamily: spec.fonts.quote,
        weight: spec.weight,
        dir: spec.dir,
        align: spec.align,
        alt: `${labels.previewLabel}: ${spec.quote}${spec.credit.author ? ` ${spec.credit.author}` : ""}`,
      });
      setFailure(null);
    };
    (async () => {
      try {
        // A canvas does not wait for fonts: ask for them first, or the image would use a fallback
        // face. On a slow phone connection that must not leave the picture blank: after a short
        // wait it is drawn with what is there, then drawn again once the fonts have arrived.
        const loading = loadPosterFonts(spec);
        const inTime = await Promise.race([loading.then(() => true), wait(FONT_WAIT_MS).then(() => false)]);
        if (cancelled) return;
        paint();
        if (!inTime) {
          await loading;
          if (!cancelled) paint();
        }
      } catch (error) {
        if (cancelled) return;
        console.error("Quotes creator: the image could not be drawn", error);
        setFailure(describe(error));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [state, editing, labels.previewLabel]);

  // How big the image is on screen, so the text field can be laid over the text exactly.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const update = () => setScale(canvas.getBoundingClientRect().width / canvas.width);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [format]);

  // Put the cursor in the text field when editing starts.
  const ready = metrics !== null;
  useEffect(() => {
    if (!editing || !ready) return;
    const field = textareaRef.current;
    if (!field) return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, [editing, ready]);

  // Release the picture's memory when it is replaced and when the page goes away.
  useEffect(() => {
    imageRef.current = image;
  }, [image]);
  useEffect(
    () => () => {
      imageRef.current?.bitmap.close();
    },
    [],
  );

  /** Tapping the text starts editing. A library quote becomes a copy the visitor can change. */
  function startEditing() {
    if (quote) {
      const visual = resolveVisualText(quote, choice, locale);
      const credit = creditFor(quote, visual.creditLocale);
      setOwnText(visual.text);
      setOwnAuthor(credit.author);
      setOwnSource(credit.source ?? "");
      setSource(OWN);
    }
    setEditing(true);
  }

  async function chooseImage(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > LIMITS.imageBytes) {
      setImageFailed(true);
      return;
    }
    try {
      // The file's header says how many pixels it holds: a few kilobytes can announce a picture that
      // would take gigabytes to decode. The type the browser reports is not what decides it.
      const size = readImageSize(new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer()));
      if (!isUsableSize(size, LIMITS.imagePixels)) {
        setImageFailed(true);
        return;
      }
      let bitmap = await createImageBitmap(file);
      const longest = Math.max(bitmap.width, bitmap.height);
      if (longest > LIMITS.imageSide) {
        const ratio = LIMITS.imageSide / longest;
        const smaller = await createImageBitmap(bitmap, {
          resizeWidth: Math.round(bitmap.width * ratio),
          resizeHeight: Math.round(bitmap.height * ratio),
          resizeQuality: "high",
        });
        bitmap.close();
        bitmap = smaller;
      }
      imageRef.current?.bitmap.close();
      setImage({ bitmap, luminance: sampleLuminance(bitmap) });
      setBackground("image");
      setImageFailed(false);
    } catch {
      setImageFailed(true);
    }
  }

  function removeImage() {
    imageRef.current?.bitmap.close();
    setImage(null);
    setImageFailed(false);
    setBackground("clay");
  }

  function download() {
    const canvas = canvasRef.current;
    const current = stateRef.current;
    if (!canvas || !current || hasNothingToDraw(current)) return;
    const environment = readEnvironment(probes.current);
    if (!environment) return;
    try {
      // The canvas may be showing the editing view (no text): draw the finished image before saving it.
      drawPoster(canvas, makeSpec(current, environment, false));
    } catch (error) {
      console.error("Quotes creator: the image could not be drawn", error);
      setFailure(describe(error));
      return;
    }
    canvas.toBlob((blob) => {
      if (!blob) {
        setFailure("The browser returned no image (the picture may be too large for this device).");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = visualFileName(current.quote?.id ?? "own", current.background, current.format);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      reportDownload();
    }, "image/png");
  }

  /**
   * Tells the back office's figures that a visual was downloaded: the settings of the visual (format,
   * background, typeface, library quote or own words, language of the page), never its text nor its image.
   * The download is done and does not wait for this; a refusal or a failure is of no interest to the visitor.
   */
  function reportDownload() {
    const design = getDesign();
    const report = new FormData();
    report.set("format", design.format);
    report.set("background", design.background);
    report.set("font", design.font);
    report.set("textSource", design.quoteId === null ? "own" : "library");
    report.set("locale", locale);
    void trackDownloadAction(report).catch(() => undefined);
  }

  /** What is on the image now, as a design that can be saved. */
  function getDesign(): CreationDesign {
    return designFromSettings({
      quoteId: quote ? quote.id : null,
      choice,
      ownText,
      ownAuthor,
      ownSource,
      elements,
      background,
      customBackground,
      dim,
      customText,
      textColour,
      font,
      size,
      align,
      format,
    });
  }

  /** Puts a saved design on the creator, for a creation that was waiting while its maker signed in. */
  function applyDesign(design: CreationDesign) {
    const next = settingsFromDesign(design, quotes.map((candidate) => candidate.id));
    setSource(next.quoteId ?? OWN);
    setWanted(next.choice);
    setOwnText(next.ownText);
    setOwnAuthor(next.ownAuthor);
    setOwnSource(next.ownSource);
    setElements(next.elements);
    setBackground(next.background);
    setCustomBackground(next.customBackground);
    setDim(next.dim);
    setCustomText(next.customText);
    setTextColour(next.textColour);
    setFont(next.font);
    setSize(next.size);
    setAlign(next.align);
    setFormat(next.format);
    setPhotoLost(next.photoLost);
  }

  /**
   * Draws the image off screen and returns it as a file, for saving a thumbnail, sharing it or making
   * a public link. `photo: false` leaves the person's own photo out: nothing that is uploaded ever
   * has it, because a photo chosen here never leaves the device.
   */
  async function renderBlob({ photo, type, quality, maxWidth }: RenderOptions): Promise<Blob | null> {
    const current = stateRef.current;
    if (!current || hasNothingToDraw(current)) return null;
    const environment = readEnvironment(probes.current);
    if (!environment) return null;
    const spec = makeSpec(photo ? current : { ...current, image: null }, environment, false);
    // The same wait as for the picture on screen: fonts first, but never leave a blank image behind.
    await Promise.race([loadPosterFonts(spec).catch(() => undefined), wait(FONT_WAIT_MS)]);
    const canvas = document.createElement("canvas");
    drawPoster(canvas, spec);
    let target = canvas;
    if (maxWidth !== undefined && canvas.width > maxWidth) {
      target = document.createElement("canvas");
      target.width = maxWidth;
      target.height = Math.max(1, Math.round((canvas.height * maxWidth) / canvas.width));
      target.getContext("2d")?.drawImage(canvas, 0, 0, target.width, target.height);
    }
    return new Promise((resolve) => target.toBlob(resolve, type, quality));
  }

  // Somebody who left to sign in or sign up comes back to the creation they were making.
  useEffect(() => {
    if (!account.signedIn || initialDesign) return;
    // Read and applied in a timer callback, not in the effect body: the storage is an outside system
    // that answers later, and a cleanup that runs first (development re-runs effects) cancels it
    // before anything was taken out of storage.
    const timer = window.setTimeout(() => {
      try {
        const pending = window.sessionStorage.getItem(PENDING_DESIGN_KEY);
        window.sessionStorage.removeItem(PENDING_DESIGN_KEY);
        const design = pending ? parseDesign(JSON.parse(pending)) : null;
        if (design) {
          applyDesign(design);
          setTab("save");
        }
      } catch {
        // Storage refused, or not a design: nothing to restore.
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // Once, when the creator appears: the design it restores is the one read from storage then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { width, height } = VISUAL_FORMATS[format];
  const fontLabels: Record<FontChoice, string> = {
    serif: labels.fontSerif,
    elegant: labels.fontElegant,
    sans: labels.fontSans,
    hand: labels.fontHand,
    display: labels.fontDisplay,
  };
  const alignLabels: Record<Alignment, string> = { start: labels.alignStart, center: labels.alignCenter, end: labels.alignEnd };
  const element = (key: keyof typeof elements) => (checked: boolean) => setElements((current) => ({ ...current, [key]: checked }));
  const tabs: Array<{ id: TabKey; label: string }> = [
    { id: "content", label: labels.tabContent },
    { id: "elements", label: labels.tabElements },
    { id: "background", label: labels.tabBackground },
    { id: "style", label: labels.tabStyle },
    { id: "format", label: labels.tabFormat },
    { id: "save", label: accountLabels.save.button },
    { id: "share", label: accountLabels.share.button },
  ];

  // The text field and the tap target are laid exactly over the quote's place on the image.
  const box =
    metrics && scale > 0
      ? { left: metrics.box.x * scale, top: metrics.box.y * scale, width: metrics.box.width * scale, height: metrics.box.height * scale }
      : null;
  let field: React.CSSProperties | null = null;
  if (box && metrics) {
    // Never below 16px on screen: a smaller text field makes phones zoom the page when it is focused.
    const fontSize = Math.max(16, metrics.quoteSize * scale);
    const lineHeight = fontSize * (metrics.step / metrics.quoteSize);
    field = {
      ...box,
      fontFamily: metrics.fontFamily,
      fontWeight: metrics.weight,
      fontSize,
      lineHeight: `${lineHeight}px`,
      color: metrics.foreground,
      caretColor: metrics.foreground,
      textAlign: metrics.align === "center" ? "center" : metrics.align,
      direction: metrics.dir,
      paddingTop: Math.max(0, (box.height - metrics.lines * lineHeight) / 2),
    };
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start lg:gap-14">
      {/*
        Probes: the font stacks to draw with, read from the CSS so the image matches the site. They
        are `display: none` on purpose. Even an empty element makes the browser download the first
        web font of its stack (it needs it to measure the line), and the extra typefaces and the
        Arabic ones are meant to load only when they are needed. A hidden element still has a
        computed font-family, which is all that is read here.
      */}
      <div hidden>
        {PROBES.map((probe) => (
          <span
            key={probe.key}
            ref={(node) => {
              probes.current[probe.key] = node;
            }}
            className={probe.className}
          />
        ))}
      </div>

      {/* The image, and what to do with it. On a phone it stays under the header while the settings scroll. */}
      <div className="sticky top-[3.6rem] z-20 -mx-5 min-w-0 bg-bg px-5 pb-3 pt-2 sm:mx-0 sm:px-0 lg:top-24 lg:pt-0">
        <div className="relative mx-auto w-fit max-w-full lg:mx-0">
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            role="img"
            aria-label={metrics?.alt ?? labels.previewLabel}
            className="block h-auto max-h-[34vh] w-auto max-w-full outline outline-1 outline-line max-[360px]:max-h-[26vh] lg:max-h-[70vh]"
          />
          {field && !editing ? (
            <button
              type="button"
              aria-label={labels.editLabel}
              title={labels.editLabel}
              onClick={startEditing}
              style={{ left: field.left, top: field.top, width: field.width, height: field.height }}
              className="absolute cursor-text outline-2 -outline-offset-2 outline-transparent hover:outline-dashed hover:outline-accent focus-visible:outline-dashed focus-visible:outline-accent"
            />
          ) : null}
          {field && editing ? (
            <textarea
              ref={textareaRef}
              aria-label={labels.editLabel}
              dir="auto"
              maxLength={LIMITS.text}
              value={ownText}
              placeholder={labels.ownTextPlaceholder}
              onChange={(event) => setOwnText(limitText(event.target.value, LIMITS.text))}
              onBlur={() => setEditing(false)}
              onKeyDown={(event) => {
                // Leave directly: relying on the blur event is not enough (iOS keeps the focus when
                // the visitor touches something that is not a control), so Escape and Done act at once.
                if (event.key === "Escape") {
                  setEditing(false);
                  event.currentTarget.blur();
                }
              }}
              style={field}
              className="absolute m-0 resize-none overflow-auto border-0 bg-transparent p-0 outline-2 outline-dashed outline-offset-0 outline-current placeholder:text-current placeholder:opacity-50"
            />
          ) : null}
        </div>

        <div className="mt-3 flex items-center justify-between gap-3">
          {editing ? (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setEditing(false)}
              className="h-12 shrink-0 border border-fg px-5 text-[0.9375rem] font-semibold hover:bg-fg hover:text-bg"
            >
              {labels.editDone}
            </button>
          ) : (
            <p className="min-w-0 text-sm text-muted">{labels.editHint}</p>
          )}
          <button
            type="button"
            onClick={download}
            disabled={empty}
            className="inline-flex h-12 shrink-0 items-center justify-center bg-accent px-6 text-base font-semibold text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {labels.download}
          </button>
        </div>
        <p className="mt-2 text-sm text-muted">{interpolate(labels.sizeNote, { width, height })}</p>
        {failure ? (
          <div role="alert" className="mt-2 border border-accent px-3 py-2 text-sm text-accent">
            <p>{labels.error}</p>
            {/* The browser's own explanation, in its own language, so a problem on one phone can be reported and found. */}
            <p dir="ltr" lang="en" className="mt-1 break-words text-xs opacity-80">
              {failure}
            </p>
          </div>
        ) : null}
      </div>

      {/* The settings, one group at a time. min-w-0: the row of tabs scrolls sideways, it must not widen the page. */}
      <div className="min-w-0">
        <Tabs base={base} tabs={tabs} active={tab} onChange={setTab} />

        <div role="tabpanel" id={panelId(base, "content")} aria-labelledby={tabId(base, "content")} hidden={tab !== "content"} className="space-y-5 py-6">
          <Field label={labels.quoteLabel} htmlFor="creator-quote">
            <select
              id="creator-quote"
              value={quote ? quote.id : OWN}
              onChange={(event) => setSource(event.target.value)}
              className={inputClass}
            >
              {quotes.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {quoteOption(candidate, locale)}
                </option>
              ))}
              <option value={OWN}>{labels.ownTextOption}</option>
            </select>
            {quotes.some((candidate) => candidate.demo) ? <p className="mt-2 text-sm text-muted">{labels.demoNote}</p> : null}
          </Field>

          {quote ? (
            <Field label={labels.languageLabel} htmlFor="creator-language">
              <select
                id="creator-language"
                value={choice}
                onChange={(event) => {
                  if (isTextChoice(event.target.value)) setWanted(event.target.value);
                }}
                className={inputClass}
              >
                {choices.map((option) => (
                  <option key={option} value={option} lang={option === "original" ? quote.originalLanguage : LOCALE_INFO[option].htmlLang}>
                    {option === "original"
                      ? `${labels.originalOption} (${languageName(quote.originalLanguage, locale)})`
                      : LOCALE_INFO[option].name}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <>
              <Field label={labels.ownAuthorLabel} htmlFor="creator-own-author">
                <input
                  id="creator-own-author"
                  type="text"
                  dir="auto"
                  maxLength={LIMITS.author}
                  value={ownAuthor}
                  onChange={(event) => setOwnAuthor(event.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={labels.ownSourceLabel} htmlFor="creator-own-source">
                <input
                  id="creator-own-source"
                  type="text"
                  dir="auto"
                  maxLength={LIMITS.source}
                  value={ownSource}
                  onChange={(event) => setOwnSource(event.target.value)}
                  className={inputClass}
                />
              </Field>
            </>
          )}
        </div>

        <div role="tabpanel" id={panelId(base, "elements")} aria-labelledby={tabId(base, "elements")} hidden={tab !== "elements"} className="py-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            <Toggle label={labels.elementLogo} checked={elements.logo} onChange={element("logo")} />
            <Toggle label={labels.elementQuoteMarks} checked={elements.quoteMarks} onChange={element("quoteMarks")} />
            <Toggle label={labels.elementAuthor} checked={elements.author} onChange={element("author")} />
            <Toggle label={labels.elementSource} checked={elements.source} onChange={element("source")} />
            <Toggle label={labels.elementAddress} checked={elements.address} onChange={element("address")} />
          </div>
        </div>

        <div role="tabpanel" id={panelId(base, "background")} aria-labelledby={tabId(base, "background")} hidden={tab !== "background"} className="space-y-6 py-6">
          <Choice
            legend={labels.backgroundLabel}
            value={background}
            onChange={(next) => isBackgroundChoice(next) && setBackground(next)}
            options={[
              ...VISUAL_STYLES.map((value) => ({ value: value as BackgroundChoice, label: labels.styles[value], swatch: SWATCH[value] })),
              { value: "color" as const, label: labels.backgroundColour, icon: <PaletteIcon width={18} height={18} /> },
              { value: "image" as const, label: labels.backgroundImage, icon: <PhotoIcon width={18} height={18} /> },
            ]}
          />

          {background === "color" ? <ColourField label={labels.colourPick} value={customBackground} onChange={setCustomBackground} /> : null}

          {background === "image" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
                <label className="relative inline-flex cursor-pointer">
                  <input
                    type="file"
                    accept="image/*"
                    className="peer sr-only"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = ""; // so choosing the same file again still counts
                      void chooseImage(file);
                    }}
                  />
                  <span className="inline-flex h-11 items-center border border-fg px-4 text-[0.9375rem] font-semibold hover:bg-fg hover:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                    {labels.imagePick}
                  </span>
                </label>
                {image ? (
                  <button type="button" onClick={removeImage} className="text-[0.9375rem] underline underline-offset-4 hover:text-accent">
                    {labels.imageRemove}
                  </button>
                ) : null}
              </div>
              <p className="text-sm text-muted">{labels.imageNote}</p>
              {imageFailed ? (
                <p role="alert" className="border border-accent px-3 py-2 text-sm text-accent">
                  {labels.imageError}
                </p>
              ) : null}
              {image ? (
                <Slider label={labels.imageDim} value={dim} min={DIM_RANGE.min} max={DIM_RANGE.max} step={DIM_RANGE.step} onChange={setDim} />
              ) : null}
            </div>
          ) : null}
        </div>

        <div role="tabpanel" id={panelId(base, "style")} aria-labelledby={tabId(base, "style")} hidden={tab !== "style"} className="space-y-6 py-6">
          <Choice
            legend={labels.fontLabel}
            value={font}
            onChange={(next) => isFontChoice(next) && setFont(next)}
            options={FONT_CHOICES.map((value) => ({ value, label: fontLabels[value], labelClass: FONT_CLASS[value] }))}
          />
          <Slider label={labels.sizeLabel} value={size} min={SIZE_RANGE.min} max={SIZE_RANGE.max} step={SIZE_RANGE.step} onChange={setSize} />
          <Choice
            legend={labels.alignLabel}
            value={align}
            onChange={(next) => isAlignment(next) && setAlign(next)}
            options={ALIGNMENTS.map((value) => ({ value, label: alignLabels[value] }))}
          />
          <Choice
            legend={labels.textColourLabel}
            value={customText ? "custom" : "auto"}
            onChange={(next) => setCustomText(next === "custom")}
            options={[
              { value: "auto", label: labels.textColourAuto },
              { value: "custom", label: labels.textColourCustom },
            ]}
          />
          {customText ? <ColourField label={labels.colourPick} value={textColour} onChange={setTextColour} /> : null}
        </div>

        <div role="tabpanel" id={panelId(base, "format")} aria-labelledby={tabId(base, "format")} hidden={tab !== "format"} className="py-6">
          <Choice
            legend={labels.formatLabel}
            value={format}
            onChange={(next) => isVisualFormat(next) && setFormat(next)}
            options={VISUAL_FORMAT_KEYS.map((value) => ({ value, label: `${labels.formats[value]} ${VISUAL_FORMATS[value].ratio}` }))}
          />
        </div>

        <div role="tabpanel" id={panelId(base, "save")} aria-labelledby={tabId(base, "save")} hidden={tab !== "save"} className="py-6">
          <SavePanel
            lang={locale}
            labels={accountLabels.save}
            signedIn={account.signedIn}
            collections={collections}
            creation={creation}
            photoInUse={background === "image" && image !== null}
            photoLost={photoLost && !(background === "image" && image !== null)}
            disabled={empty}
            getDesign={getDesign}
            renderThumbnail={() => renderBlob({ photo: false, type: "image/jpeg", quality: 0.82, maxWidth: 360 })}
            onSaved={(saved, updated) => {
              setCreation(saved);
              setCollections(updated);
            }}
          />
        </div>

        <div role="tabpanel" id={panelId(base, "share")} aria-labelledby={tabId(base, "share")} hidden={tab !== "share"} className="py-6">
          <SharePanel
            lang={locale}
            labels={accountLabels.share}
            host={brand}
            signedIn={account.signedIn}
            creation={creation}
            disabled={empty}
            failure={accountFailure}
            fileName={visualFileName(quote?.id ?? "own", background, format)}
            renderBlob={renderBlob}
            download={download}
            onPublicChange={(slug) => setCreation((current) => (current ? { ...current, publicSlug: slug } : current))}
          />
        </div>
      </div>
    </div>
  );
}
