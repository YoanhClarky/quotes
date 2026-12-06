"use client";

import { useActionState, useState } from "react";

import { saveReviewAction, type AuthState } from "@/app/account-actions";
import { StarIcon } from "@/components/site/icons";
import type { Locale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";

import { Field } from "../create/controls";

export interface ReviewFormLabels {
  legend: string;
  /** "{rating} out of 5 stars": what a screen reader says for each star. */
  stars: string;
  commentLabel: string;
  placeholder: string;
  /** Already carries the person's name. */
  nameNote: string;
  submit: string;
  working: string;
}

const buttonClass = "inline-flex h-12 items-center justify-center bg-fg px-6 text-base font-semibold text-bg hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60";

/**
 * Stars and a comment. The stars are real radio buttons (arrow keys move between them, and they are read
 * out with their value), drawn as stars; what is typed stays when the server refuses the form.
 */
export function ReviewForm({ lang, initial, max, labels }: { lang: Locale; initial: { rating: number; comment: string }; max: number; labels: ReviewFormLabels }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(saveReviewAction, null);
  const [rating, setRating] = useState(initial.rating);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState(initial.comment);

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="lang" value={lang} />
      {state?.error ? (
        <p role="alert" className="border border-accent px-3 py-2.5 text-[0.9375rem] text-accent">
          {state.error}
        </p>
      ) : null}

      <fieldset>
        <legend className="eyebrow">{labels.legend}</legend>
        <div className="mt-2 flex gap-0.5 text-accent" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((star) => (
            <label
              key={star}
              onMouseEnter={() => setHover(star)}
              className="relative cursor-pointer p-1 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-fg"
            >
              <input type="radio" name="rating" value={star} checked={rating === star} onChange={() => setRating(star)} required className="sr-only" />
              <span className="sr-only">{interpolate(labels.stars, { rating: star })}</span>
              <StarIcon filled={star <= (hover || rating)} width={38} height={38} />
            </label>
          ))}
        </div>
      </fieldset>

      <Field label={labels.commentLabel} htmlFor="review-comment">
        <textarea
          id="review-comment"
          name="comment"
          rows={5}
          maxLength={max}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          placeholder={labels.placeholder}
          className="block min-h-32 w-full border border-line bg-bg px-3 py-3 text-base leading-relaxed text-fg placeholder:text-muted"
        />
        <p className="mt-2 text-sm text-muted tabular-nums">
          {Array.from(comment).length} / {max}
        </p>
      </Field>

      <p className="text-sm text-muted">{labels.nameNote}</p>
      <button type="submit" disabled={pending} className={buttonClass}>
        {pending ? labels.working : labels.submit}
      </button>
    </form>
  );
}
