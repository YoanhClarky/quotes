"use client";

import { useEffect, useRef, useState } from "react";

import { LOCALE_INFO, type Locale } from "@/lib/i18n/config";
import { interpolate, languageName, wrapQuote } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";
import { pickLocalized, type PublicQuote } from "@/lib/quotes/types";
import { availableTextChoices, creditFor, isTextChoice, resolveVisualText, type TextChoice } from "@/lib/visual/choice";
import { drawPoster, loadPosterFonts, readPosterColors, sampleLuminance, type PosterSpec } from "@/lib/visual/draw";
import {
  VISUAL_FORMATS,
  VISUAL_FORMAT_KEYS,
  VISUAL_STYLES,
  isVisualFormat,
  isVisualStyle,
  visualFileName,
  type VisualFormat,
  type VisualStyle,
} from "@/lib/visual/formats";
import {
  ALIGNMENTS,
  DIM_RANGE,
  FONT_CHOICES,
  FONT_WEIGHTS,
  LIMITS,
  SIZE_RANGE,
  dimmedLuminance,
  inferText,
  isAlignment,
  isBackgroundChoice,
  isFontChoice,
  isHexColour,
  limitText,
  lineHeightFor,
  relativeLuminance,
  textColourFor,
  type Alignment,
  type BackgroundChoice,
  type FontChoice,
} from "@/lib/visual/options";

import { Choice, ColourField, Field, Section, Slider, Toggle, inputClass } from "./controls";

export type CreatorLabels = Messages["create"] & {
  styles: Record<VisualStyle, string>;
  formats: Record<VisualFormat, string>;
};

/** The value of the quote list's last entry: the visitor's own text. */
const OWN = "__own__";

type ProbeKey = "serif" | "elegant" | "sans" | "hand" | "display" | "serifAr" | "sansAr";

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

/** A short, language-neutral name for a quote in a list: how it starts, and who said it. */
function quoteOption(quote: PublicQuote, locale: Locale): string {
  const text = quote.translations[locale] ?? quote.text;
  const start = text.length > 38 ? `${text.slice(0, 38).trimEnd()}…` : text;
  return `${start} · ${pickLocalized(quote.author.name, locale)}`;
}

/**
 * The visual creator: pick a library quote or write your own text, choose what appears on the image,
 * its background (a style, a colour or your own photo), typeface, size, alignment and format, see
 * the image and download it. It is drawn in this browser with a canvas, so Arabic and Chinese come
 * out right, and nothing is uploaded: a photo you choose never leaves your device.
 */
export function VisualCreator({
  quotes,
  locale,
  labels,
  brand,
}: {
  quotes: PublicQuote[];
  locale: Locale;
  labels: CreatorLabels;
  brand: string;
}) {
  // ---- content
  const [source, setSource] = useState<string>(quotes[0]?.id ?? OWN);
  const quote = source === OWN ? null : (quotes.find((candidate) => candidate.id === source) ?? quotes[0] ?? null);
  const choices = quote ? availableTextChoices(quote) : [];
  const [wanted, setWanted] = useState<TextChoice>(locale);
  // Keep the wanted language when the quote has it, else the quote's original.
  const choice: TextChoice = choices.includes(wanted) ? wanted : "original";
  const [ownText, setOwnText] = useState("");
  const [ownAuthor, setOwnAuthor] = useState("");
  const [ownSource, setOwnSource] = useState("");
  const [elements, setElements] = useState({ logo: true, quoteMarks: true, author: true, source: true, address: true });

  // ---- look
  const [background, setBackground] = useState<BackgroundChoice>("clay");
  const [customBackground, setCustomBackground] = useState("#d61f4b");
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const [dim, setDim] = useState<number>(DIM_RANGE.initial);
  const [customText, setCustomText] = useState(false);
  const [textColour, setTextColour] = useState("#ffffff");
  const [font, setFont] = useState<FontChoice>("serif");
  const [size, setSize] = useState<number>(SIZE_RANGE.initial);
  const [align, setAlign] = useState<Alignment>("start");
  const [format, setFormat] = useState<VisualFormat>("square");
  const [failed, setFailed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const probes = useRef<Partial<Record<ProbeKey, HTMLSpanElement | null>>>({});
  const imageRef = useRef<LoadedImage | null>(null);

  const writing = quote === null;
  const typed = limitText(ownText, LIMITS.text).trim();
  const empty = writing && typed === "";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || PROBES.some((probe) => !probes.current[probe.key])) return;
    const stacks = Object.fromEntries(
      PROBES.map((probe) => [probe.key, getComputedStyle(probes.current[probe.key] as HTMLElement).fontFamily]),
    ) as Record<ProbeKey, string>;

    // What is written, in which language and direction, and what to credit.
    let text: string;
    let lang: string;
    let dir: "ltr" | "rtl";
    let marksLocale: Locale;
    let author: string | null;
    let sourceLine: string | null;
    let creditArabic: boolean;
    if (quote === null) {
      text = typed === "" ? labels.ownTextPlaceholder : typed;
      const inferred = inferText(text);
      lang = inferred.lang;
      dir = inferred.dir;
      marksLocale = lang === "ar" ? "ar" : lang === "zh" || lang === "ja" ? "zh" : locale;
      author = limitText(ownAuthor, LIMITS.author).trim() || null;
      sourceLine = limitText(ownSource, LIMITS.source).trim() || null;
      creditArabic = inferText(`${author ?? ""} ${sourceLine ?? ""}`).lang === "ar";
    } else {
      const visual = resolveVisualText(quote, choice, locale);
      text = visual.text;
      lang = visual.lang;
      dir = visual.dir;
      marksLocale = visual.marksLocale;
      const credit = creditFor(quote, visual.creditLocale);
      author = credit.author;
      sourceLine = credit.source;
      creditArabic = visual.creditLocale === "ar";
    }

    // Colours: a style, a colour of the visitor's choice, or their image; the text colour follows the background.
    let backgroundColour: string;
    let foreground: string;
    let backgroundImage: ImageBitmap | null = null;
    if (background === "color") {
      backgroundColour = isHexColour(customBackground) ? customBackground : "#0a0a0a";
      foreground = textColourFor(relativeLuminance(backgroundColour));
    } else if (background === "image" && image) {
      backgroundColour = "#0a0a0a";
      backgroundImage = image.bitmap;
      foreground = textColourFor(dimmedLuminance(image.luminance, dim / 100));
    } else {
      const preset = readPosterColors(isVisualStyle(background) ? background : "ink");
      backgroundColour = preset.background;
      foreground = preset.foreground;
    }
    if (customText && isHexColour(textColour)) foreground = textColour;

    const spec: PosterSpec = {
      format,
      background: { color: backgroundColour, image: backgroundImage, dim: dim / 100 },
      foreground,
      fonts: {
        quote: lang === "ar" ? (font === "sans" ? stacks.sansAr : stacks.serifAr) : stacks[font],
        ui: creditArabic ? stacks.sansAr : stacks.sans,
      },
      weight: FONT_WEIGHTS[font],
      lineHeight: lineHeightFor(lang, font),
      quote: elements.quoteMarks ? wrapQuote(text, marksLocale) : text,
      lang,
      dir,
      align,
      sizeScale: size / 100,
      showMark: elements.logo,
      credit: { author: elements.author ? author : null, source: elements.source ? sourceLine : null },
      brand: elements.address ? brand : null,
    };

    let cancelled = false;
    (async () => {
      try {
        // A canvas does not wait for fonts: load them first, or the image would use a fallback face.
        await loadPosterFonts(spec);
        if (cancelled) return;
        drawPoster(canvas, spec);
        setFailed(false);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [quote, choice, typed, ownAuthor, ownSource, elements, background, customBackground, image, dim, customText, textColour, font, size, align, format, locale, brand, labels.ownTextPlaceholder]);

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

  async function chooseImage(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") || file.size > LIMITS.imageBytes) {
      setImageFailed(true);
      return;
    }
    try {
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
    if (!canvas || empty) return;
    canvas.toBlob((blob) => {
      if (!blob) {
        setFailed(true);
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = visualFileName(quote?.id ?? "own", background, format);
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    }, "image/png");
  }

  const { width, height } = VISUAL_FORMATS[format];
  const visualText = quote ? resolveVisualText(quote, choice, locale) : null;
  const alt =
    quote && visualText
      ? `${labels.previewLabel}: ${visualText.text} ${pickLocalized(quote.author.name, visualText.creditLocale)}`
      : `${labels.previewLabel}: ${typed || labels.ownTextPlaceholder}`;

  const fontLabels: Record<FontChoice, string> = {
    serif: labels.fontSerif,
    elegant: labels.fontElegant,
    sans: labels.fontSans,
    hand: labels.fontHand,
    display: labels.fontDisplay,
  };
  const alignLabels: Record<Alignment, string> = { start: labels.alignStart, center: labels.alignCenter, end: labels.alignEnd };
  const element = (key: keyof typeof elements) => (checked: boolean) => setElements((current) => ({ ...current, [key]: checked }));

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] lg:gap-16">
      {/*
        Hidden probes: the font stacks to draw with, read from the CSS so the image matches the site.
        They are EMPTY on purpose: a probe that showed text would make the browser download its font on
        every visit, and the extra typefaces are meant to load only when a visitor picks them.
      */}
      <div aria-hidden="true" className="sr-only">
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

      <div className="order-2 space-y-8 lg:order-1">
        <Section title={labels.contentTitle}>
          <Field label={labels.quoteLabel} htmlFor="creator-quote">
            <select
              id="creator-quote"
              value={writing ? OWN : (quote?.id ?? "")}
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
              <Field label={labels.ownTextLabel} htmlFor="creator-own-text">
                <textarea
                  id="creator-own-text"
                  rows={4}
                  dir="auto"
                  maxLength={LIMITS.text}
                  value={ownText}
                  placeholder={labels.ownTextPlaceholder}
                  onChange={(event) => setOwnText(event.target.value)}
                  className={`${inputClass} h-auto resize-y py-3`}
                />
              </Field>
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

          <fieldset>
            <legend className="eyebrow mb-2.5">{labels.elementsLabel}</legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <Toggle label={labels.elementLogo} checked={elements.logo} onChange={element("logo")} />
              <Toggle label={labels.elementQuoteMarks} checked={elements.quoteMarks} onChange={element("quoteMarks")} />
              <Toggle label={labels.elementAuthor} checked={elements.author} onChange={element("author")} />
              <Toggle label={labels.elementSource} checked={elements.source} onChange={element("source")} />
              <Toggle label={labels.elementAddress} checked={elements.address} onChange={element("address")} />
            </div>
          </fieldset>
        </Section>

        <Section title={labels.lookTitle}>
          <Choice
            legend={labels.backgroundLabel}
            value={background}
            onChange={(next) => isBackgroundChoice(next) && setBackground(next)}
            options={[
              ...VISUAL_STYLES.map((value) => ({ value: value as BackgroundChoice, label: labels.styles[value], swatch: SWATCH[value] })),
              { value: "color" as const, label: labels.backgroundColour },
              { value: "image" as const, label: labels.backgroundImage },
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
            legend={labels.formatLabel}
            value={format}
            onChange={(next) => isVisualFormat(next) && setFormat(next)}
            options={VISUAL_FORMAT_KEYS.map((value) => ({ value, label: `${labels.formats[value]} ${VISUAL_FORMATS[value].ratio}` }))}
          />
        </Section>

        <div>
          <button
            type="button"
            onClick={download}
            disabled={empty}
            className="inline-flex h-14 w-full items-center justify-center bg-accent px-7 text-base font-semibold text-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {labels.download}
          </button>
          <p className="mt-3 text-sm text-muted">{interpolate(labels.sizeNote, { width, height })}</p>
          {failed ? (
            <p role="alert" className="mt-3 border border-accent px-3 py-2 text-sm text-accent">
              {labels.error}
            </p>
          ) : null}
        </div>
      </div>

      {/* On a phone the preview stays under the header while the controls scroll, so every change is seen. */}
      <div className="sticky top-[3.6rem] z-20 order-1 bg-bg pb-3 pt-2 lg:static lg:top-24 lg:order-2 lg:self-start lg:pt-0">
        <div className="lg:sticky lg:top-24">
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            role="img"
            aria-label={alt}
            className="mx-auto h-auto max-h-[34vh] w-auto max-w-full border border-line lg:mx-0 lg:max-h-[72vh]"
          />
        </div>
      </div>
    </div>
  );
}
