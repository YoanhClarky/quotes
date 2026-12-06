"use client";

import { useEffect, useId, useRef, useState } from "react";

/**
 * Where a quote comes from. A source can be long (a reference with two web addresses, say), so it is held to three lines
 * with a "Read all" button that appears only when something is actually hidden, and a long address breaks wherever it
 * must instead of pushing the card wider than a phone's screen. The full text is in the page whatever the clamp does.
 */
export function SourceNote({ text, readAll, readLess }: { text: string; readAll: string; readLess: string }) {
  const paragraph = useRef<HTMLParagraphElement>(null);
  const id = useId();
  const [open, setOpen] = useState(false);
  const [clamped, setClamped] = useState(false);

  // Measured when the paragraph is laid out and each time its size changes (a rotated phone, a collapsed note).
  useEffect(() => {
    const element = paragraph.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setClamped(element.scrollHeight > element.clientHeight + 1));
    observer.observe(element);
    return () => observer.disconnect();
  }, [text]);

  return (
    <div>
      <p id={id} ref={paragraph} className={`text-base text-muted [overflow-wrap:anywhere] ${open ? "" : "line-clamp-3"}`}>
        {text}
      </p>
      {clamped || open ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((value) => !value)}
          className="-mb-2 inline-flex min-h-11 items-center text-sm font-medium text-fg underline underline-offset-4 hover:text-accent"
        >
          {open ? readLess : readAll}
        </button>
      ) : null}
    </div>
  );
}
