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
