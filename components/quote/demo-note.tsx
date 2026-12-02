/**
 * The "Demo content" badge with the sentence that says what it means. Shown on every page that
 * lists demo quotes, so they are never mistaken for the library.
 */
export function DemoNote({ badge, children }: { badge: string; children: React.ReactNode }) {
  return (
    <p className="mt-5 flex max-w-2xl flex-wrap items-center gap-x-3 gap-y-2 text-base text-muted">
      <span className="badge">{badge}</span>
      <span className="min-w-0">{children}</span>
    </p>
  );
}
