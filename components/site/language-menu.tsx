"use client";

import { useEffect, useRef } from "react";

import type { Locale } from "@/lib/i18n/config";

import { ChevronIcon, GlobeIcon } from "./icons";
import { LocaleLink } from "./locale-link";

export interface LanguageOption {
  code: Locale;
  /** The language's own name. */
  name: string;
  htmlLang: string;
  href: string;
}

/**
 * The language picker: a native `<details>` list of links. It opens without JavaScript; the effect
 * only adds the conveniences of a menu (Escape and a click outside close it).
 */
export function LanguageMenu({ current, label, options }: { current: Locale; label: string; options: LanguageOption[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const currentName = options.find((option) => option.code === current)?.name ?? current;

  useEffect(() => {
    const details = ref.current;
    if (!details) return;
    const close = () => details.removeAttribute("open");
    const onPointerDown = (event: PointerEvent) => {
      if (details.open && event.target instanceof Node && !details.contains(event.target)) close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && details.open) {
        close();
        details.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <details ref={ref} className="group relative">
      <summary className="flex h-10 cursor-pointer list-none items-center gap-2 border border-line px-2.5 text-sm sm:px-3 font-medium text-fg hover:border-fg [&::-webkit-details-marker]:hidden">
        <GlobeIcon width={18} height={18} />
        <span className="sr-only">{label}</span>
        {/* The full name where there is room, a two-letter code on a phone so the header fits on one row. */}
        <span className="hidden sm:inline">{currentName}</span>
        <span className="sm:hidden">{current.toUpperCase()}</span>
        <ChevronIcon width={16} height={16} className="hidden text-muted transition-transform group-open:rotate-180 sm:block" />
      </summary>
      <ul className="absolute end-0 z-20 mt-2 min-w-44 border border-line bg-bg py-1">
        {options.map((option) => (
          <li key={option.code}>
            <LocaleLink
              locale={option.code}
              href={option.href}
              htmlLang={option.htmlLang}
              aria-current={option.code === current ? "true" : undefined}
              className="flex items-center justify-between gap-6 px-4 py-2 text-sm text-fg hover:bg-sunken aria-[current=true]:font-semibold aria-[current=true]:text-accent"
            >
              {option.name}
            </LocaleLink>
          </li>
        ))}
      </ul>
    </details>
  );
}
