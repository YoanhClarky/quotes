"use client";

import { useId } from "react";

/** A titled group of controls. */
export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-5 border-t border-line pt-6 first:border-t-0 first:pt-0">
      <h2 className="font-serif text-xl leading-snug">{title}</h2>
      {children}
    </section>
  );
}

/** A label above a control. */
export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="eyebrow mb-2.5 block">
        {label}
      </label>
      {children}
    </div>
  );
}

export const inputClass = "h-12 w-full border border-line bg-bg px-3 text-base text-fg placeholder:text-muted";

interface ChoiceOption<T extends string> {
  value: T;
  label: string;
  /** Classes for a small square of colour shown before the label. */
  swatch?: string;
  /** A small icon shown before the label, for a choice a word alone does not explain ("Image"). */
  icon?: React.ReactNode;
  /** Classes for the label itself, to show a typeface in its own face. */
  labelClass?: string;
}

/** A group of choices shown as buttons, with one selected. Real radio buttons, so the keyboard works as expected. */
export function Choice<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: Array<ChoiceOption<T>>;
  onChange: (value: T) => void;
}) {
  const name = useId();
  return (
    <fieldset>
      <legend className="eyebrow mb-2.5">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={value === option.value}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className="flex h-11 items-center gap-2.5 border border-line px-4 text-[0.9375rem] font-medium text-fg hover:border-fg peer-checked:border-fg peer-checked:bg-fg peer-checked:text-bg peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
              {option.swatch ? <span className={`h-4 w-4 border border-line ${option.swatch}`} aria-hidden="true" /> : null}
              {option.icon ? <span className="inline-flex shrink-0" aria-hidden="true">{option.icon}</span> : null}
              <span className={option.labelClass}>{option.label}</span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** A checkbox with its label. */
export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-base">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 shrink-0 accent-[var(--accent)]"
      />
      {label}
    </label>
  );
}

/** A slider with its label and the value it shows. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div>
      <div className="mb-2.5 flex items-baseline justify-between gap-4">
        <label htmlFor={id} className="eyebrow">
          {label}
        </label>
        <span className="text-sm text-muted" aria-hidden="true">
          {value}%
        </span>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="h-6 w-full cursor-pointer accent-[var(--accent)]"
      />
    </div>
  );
}

/** A colour picker with a label. The browser's own picker: it always returns `#rrggbb`. */
export function ColourField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className="flex items-center gap-3">
      <input
        id={id}
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 w-14 shrink-0 cursor-pointer border border-line bg-bg p-1"
      />
      <label htmlFor={id} className="text-base">
        {label}
      </label>
    </div>
  );
}

/** The ids a tab and its panel give each other, so a screen reader can say which panel a tab controls. */
export const tabId = (base: string, id: string) => `${base}-tab-${id}`;
export const panelId = (base: string, id: string) => `${base}-panel-${id}`;

/**
 * A row of tabs. It scrolls sideways when the screen is too narrow, so a phone never has to show a
 * long list of settings at once: one group at a time, right under the image. Arrow keys move
 * between tabs (reversed in right-to-left languages), Home and End jump to the first and last.
 */
export function Tabs<T extends string>({
  base,
  tabs,
  active,
  onChange,
}: {
  base: string;
  tabs: Array<{ id: T; label: string }>;
  active: T;
  onChange: (id: T) => void;
}) {
  function onKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.id === active);
    const rtl = getComputedStyle(event.currentTarget).direction === "rtl";
    let next = index;
    if (event.key === "ArrowRight") next = index + (rtl ? -1 : 1);
    else if (event.key === "ArrowLeft") next = index + (rtl ? 1 : -1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = tabs.length - 1;
    else return;
    event.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    onChange(target.id);
    event.currentTarget.querySelector<HTMLElement>(`#${CSS.escape(tabId(base, target.id))}`)?.focus();
  }

  return (
    <div
      role="tablist"
      onKeyDown={onKeyDown}
      className="-mx-5 flex gap-1 overflow-x-auto border-b border-line px-5 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((tab) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={tabId(base, tab.id)}
          aria-selected={active === tab.id}
          aria-controls={panelId(base, tab.id)}
          tabIndex={active === tab.id ? 0 : -1}
          onClick={() => onChange(tab.id)}
          className="-mb-px h-12 shrink-0 border-b-2 border-transparent px-4 text-[0.9375rem] font-medium text-muted hover:text-fg aria-selected:border-accent aria-selected:text-fg lg:px-3"
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}
