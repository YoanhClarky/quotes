import type { SVGProps } from "react";

import { LOGO_MARK_PATHS } from "@/lib/brand";

/**
 * The mark: two tapered strokes, the shape of a straight quotation mark, leaning slightly. It
 * takes the colour of the text around it. The shapes are defined once in lib/brand.ts, which the
 * canvas of the visual creator uses too, and repeated in app/icon.svg.
 */
export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      {LOGO_MARK_PATHS.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

/** The wordmark: the mark in the accent colour, then the name in the serif face. A plain link: it leaves any page, soft or not. */
export function Logo({ href, label }: { href: string; label: string }) {
  return (
    <a href={href} aria-label={label} className="inline-flex items-center gap-2.5 text-fg">
      <LogoMark className="h-6 w-6 text-accent sm:h-7 sm:w-7" />
      <span className="font-brand text-[1.4rem] font-semibold leading-none tracking-tight sm:text-[1.65rem]">Quotes</span>
    </a>
  );
}
