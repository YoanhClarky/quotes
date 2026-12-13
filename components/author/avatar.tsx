import { avatarUrl, portraitFor } from "@/lib/authors/portraits";
import { initialsOf } from "@/lib/authors/initials";
import type { Locale } from "@/lib/i18n/config";

/** The sizes of an avatar, as the width and height classes and the size of the monogram's letters. */
const SIZES = {
  sm: "h-10 w-10 text-base",
  md: "h-14 w-14 text-xl",
  lg: "h-16 w-16 text-2xl sm:h-20 sm:w-20 sm:text-3xl",
} as const;

export type AvatarSize = keyof typeof SIZES;

/**
 * A small square picture of an author for a list: their portrait when they have one (the small copy, a few kilobytes),
 * else a monogram of their initials, so a list never has holes. It is decoration: the name is always next to it, so the picture
 * has no text of its own and the component is not a link. Where a list links the picture to the author's page, that page is
 * where the licence and the credit of the portrait are, as Creative Commons allows (a link to the credit is a credit).
 */
export function AuthorAvatar({ slug, name, locale, size = "md" }: { slug: string; name: string; locale: Locale; size?: AvatarSize }) {
  const portrait = portraitFor(slug);
  const box = `${SIZES[size]} shrink-0 overflow-hidden rounded-sm border border-line bg-sunken`;

  if (portrait === null) {
    return (
      <span aria-hidden="true" className={`${box} flex select-none items-center justify-center font-serif font-medium text-accent`}>
        {initialsOf(name, locale)}
      </span>
    );
  }
  const avatar = portrait.avatar;
  return (
    <span aria-hidden="true" className={`${box} block`}>
      {/* A plain img on purpose: the file is already a small square on its own host, which the CSP names. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={avatarUrl(portrait)}
        width={avatar?.width ?? portrait.width}
        height={avatar?.height ?? portrait.height}
        alt=""
        loading="lazy"
        decoding="async"
        className="h-full w-full object-cover object-[50%_20%]"
      />
    </span>
  );
}
