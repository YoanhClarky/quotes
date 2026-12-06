import { StarIcon } from "./icons";

/**
 * A rating as five stars, in the accent colour: filled up to the rating, outlined after it. The stars
 * are decoration; what a screen reader gets is `label`, a sentence in the page's language ("4 out of 5
 * stars"), so nothing depends on seeing the colours or the shapes.
 */
export function Stars({ rating, label, size = 20 }: { rating: number; label: string; size?: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 text-accent">
      <span className="sr-only">{label}</span>
      {[1, 2, 3, 4, 5].map((star) => (
        <StarIcon key={star} filled={star <= rating} width={size} height={size} />
      ))}
    </span>
  );
}
