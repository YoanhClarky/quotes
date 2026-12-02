import type { SVGProps } from "react";

/**
 * The mark: two tapered strokes, the shape of a straight quotation mark, leaning slightly. It
 * takes the colour of the text around it. The same shapes are in app/icon.svg.
 */
export function LogoMark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" focusable="false" {...props}>
      <path d="M7.4 5.5h6.6l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H7.3a1.6 1.6 0 0 1-1.55-2Z" />
      <path d="M18.4 5.5H25l-2.9 12.2a1.6 1.6 0 0 1-1.55 1.2H18.3a1.6 1.6 0 0 1-1.55-2Z" />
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
