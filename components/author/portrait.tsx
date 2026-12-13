import { portraitCreditName, portraitUrl, type Portrait } from "@/lib/authors/portraits";
import { interpolate } from "@/lib/i18n/format";
import type { Messages } from "@/lib/i18n/messages";

/**
 * The picture of an author, with what its licence asks for under it: who made it, the licence (a link when the licence has a
 * page) and the Commons page of the file. Public domain pictures name their author too: it costs a line and tells where it is from.
 * The picture sits in a fixed box (the size is known, so nothing moves when it loads) and is cropped from the top, where faces are.
 */
export function AuthorPortrait({ portrait, name, messages }: { portrait: Portrait; name: string; messages: Messages }) {
  const { authors } = messages;
  const credit = portraitCreditName(portrait);
  const licence = portrait.licence.kind === "public-domain" ? authors.publicDomain : portrait.licence.label;
  const link = "underline underline-offset-2 hover:text-fg";

  return (
    <figure className="m-0 w-28 shrink-0 sm:w-44">
      {/* A plain img on purpose: the file is already a small thumbnail on its own host, which the CSP names; the image optimizer adds nothing. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={portraitUrl(portrait)}
        width={portrait.width}
        height={portrait.height}
        alt={interpolate(authors.portraitAlt, { author: name })}
        decoding="async"
        className="aspect-[4/5] w-full rounded-sm border border-line bg-sunken object-cover object-[50%_20%]"
      />
      <figcaption className="mt-2 break-words text-sm leading-snug text-muted">
        {authors.portraitLabel}{" "}
        {credit === null ? null : (
          <>
            <bdi>{credit}</bdi>,{" "}
          </>
        )}
        {portrait.licence.url === null ? (
          licence
        ) : (
          <a href={portrait.licence.url} rel="noopener noreferrer" className={link}>
            {licence}
          </a>
        )}
        {" · "}
        <a href={portrait.page} rel="noopener noreferrer" className={link}>
          Wikimedia Commons
        </a>
      </figcaption>
    </figure>
  );
}
