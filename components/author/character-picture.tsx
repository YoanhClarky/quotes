import { characterPageUrl, type CharacterImage } from "@/lib/authors/characters";
import { interpolate } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";

/**
 * The picture of a manga character, as AniList shows it, with where it comes from under it: a link to the character's AniList
 * page (the credit) and a line saying the artwork belongs to its rights holders. The picture is never copied: the browser loads
 * it from AniList's own server, and sends no referrer there. It sits in a fixed box (the size is known, so nothing moves when it
 * loads) and is cropped from the top, where faces are.
 */
export function CharacterPicture({ image, name, messages }: { image: CharacterImage; name: string; messages: Messages }) {
  const { authors } = messages;
  const link = "underline underline-offset-2 hover:text-fg";

  return (
    <figure className="m-0 w-28 shrink-0 sm:w-44">
      {/* A plain img on purpose: the file is AniList's own thumbnail on its own host, which the CSP names; the image optimizer would copy it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={image.large.url}
        width={image.large.width}
        height={image.large.height}
        alt={interpolate(authors.characterAlt, { author: name })}
        decoding="async"
        referrerPolicy="no-referrer"
        className="aspect-[4/5] w-full rounded-sm border border-line bg-sunken object-cover object-[50%_15%]"
      />
      <figcaption className="mt-2 break-words text-sm leading-snug text-muted">
        {authors.portraitLabel}{" "}
        <a href={characterPageUrl(image)} rel="noopener noreferrer" className={link}>
          AniList
        </a>
        {" · "}
        {authors.characterRights}
      </figcaption>
    </figure>
  );
}
