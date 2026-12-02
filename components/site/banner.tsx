/**
 * One line at the very top of every page that says what is not there yet. It replaces a "Soon"
 * label on every disabled thing: the page is honest once, in one place, instead of eight times.
 */
export function Banner({ label, text }: { label: string; text: string }) {
  return (
    <div className="border-b border-line bg-sunken">
      <p className="page-w flex items-center gap-3 py-2 text-sm text-muted">
        <span className="badge shrink-0">{label}</span>
        <span>{text}</span>
      </p>
    </div>
  );
}
