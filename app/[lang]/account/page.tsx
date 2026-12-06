import type { Metadata } from "next";
import { notFound } from "next/navigation";

import {
  createCollectionAction,
  deleteCollectionAction,
  deleteCreationAction,
  moveCreationAction,
  renameCollectionAction,
} from "@/app/account-actions";
import { AccountNav } from "@/components/account/account-nav";
import { ConfirmButton } from "@/components/account/confirm";
import { requireUser } from "@/lib/account/auth";
import { MAX_COLLECTIONS } from "@/lib/account/config";
import { countCreations, isRowId, listCollections, listCreations } from "@/lib/account/creations";
import { getPool } from "@/lib/db/pool";
import { LOCALE_INFO, isLocale } from "@/lib/i18n/config";
import { interpolate } from "@/lib/i18n/format";
import { getMessages } from "@/lib/i18n/messages";
import { pageMetadata } from "@/lib/seo";
import { localePath } from "@/lib/site";

const PAGE_SIZE = 24;

export async function generateMetadata({ params }: PageProps<"/[lang]/account">): Promise<Metadata> {
  const { lang } = await params;
  if (!isLocale(lang)) return {};
  const { account } = await getMessages(lang);
  return pageMetadata(lang, "/account", { title: account.mine.metaTitle, description: account.mine.lead }, false);
}

const buttonClass = "inline-flex h-10 items-center justify-center border border-fg px-4 text-sm font-semibold hover:bg-fg hover:text-bg";
const dangerClass = "inline-flex h-10 items-center justify-center border border-accent px-4 text-sm font-semibold text-accent hover:bg-accent hover:text-on-accent";
const fieldClass = "h-10 min-w-0 flex-1 border border-line bg-bg px-3 text-sm text-fg placeholder:text-muted";

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function AccountPage({ params, searchParams }: PageProps<"/[lang]/account">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const user = await requireUser(lang, "/account");
  const query = await searchParams;

  const { account } = await getMessages(lang);
  const t = account.mine;
  const db = getPool();

  const collections = await listCollections(db, user.id);
  const requested = first(query.c);
  // "all", "none", or the id of one of this person's collections: anything else is "all".
  const selected = requested === "none" || (isRowId(requested) && collections.some((collection) => collection.id === requested)) ? requested : "all";
  const pageParam = Number.parseInt(first(query.page), 10);
  const page = Number.isInteger(pageParam) && pageParam >= 1 && pageParam <= 100_000 ? pageParam : 1;

  const [counts, { items, total }] = await Promise.all([
    countCreations(db, user.id),
    listCreations(db, user.id, { collection: selected, page, pageSize: PAGE_SIZE }),
  ]);
  const current = collections.find((collection) => collection.id === selected) ?? null;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const flashText: Record<string, string> = {
    saved: t.flashSaved,
    deleted: t.flashDeleted,
    moved: t.flashMoved,
    collection_added: t.flashCollectionAdded,
    collection_renamed: t.flashCollectionRenamed,
    collection_deleted: t.flashCollectionDeleted,
  };
  const errorText: Record<string, string> = {
    collection_exists: account.errors.collectionExists,
    collection_name: account.errors.collectionName,
    limit_collections: interpolate(account.errors.limitCollections, { max: MAX_COLLECTIONS }),
    not_found: account.errors.notFound,
    too_many: account.errors.tooMany,
  };
  const ok = first(query.ok);
  const err = first(query.err);
  const flash = Object.hasOwn(errorText, err) ? { error: true, text: errorText[err] } : Object.hasOwn(flashText, ok) ? { error: false, text: flashText[ok] } : null;

  const dateFormat = new Intl.DateTimeFormat(LOCALE_INFO[lang].intl, { dateStyle: "medium" });
  const here = (extra: Record<string, string>) => {
    const params = new URLSearchParams();
    if (selected !== "all") params.set("c", selected);
    for (const [key, value] of Object.entries(extra)) params.set(key, value);
    const text = params.toString();
    return `${localePath(lang, "/account")}${text === "" ? "" : `?${text}`}`;
  };
  const filterHref = (collection: string) => (collection === "all" ? localePath(lang, "/account") : `${localePath(lang, "/account")}?c=${collection}`);

  const keep = (
    <>
      <input type="hidden" name="lang" value={lang} />
      <input type="hidden" name="keep_c" value={selected} />
      <input type="hidden" name="keep_page" value={page} />
    </>
  );

  const filters: Array<{ id: string; label: string; count: number }> = [
    { id: "all", label: t.all, count: counts.all },
    { id: "none", label: t.unsorted, count: counts.unsorted },
    ...collections.map((collection) => ({ id: collection.id, label: collection.name, count: collection.count })),
  ];

  return (
    <section aria-labelledby="account-title">
      <div className="page-w pb-16 pt-2 sm:pb-28 sm:pt-6">
        <AccountNav lang={lang} current="creations" labels={{ label: account.nav.label, creations: account.nav.creations, profile: account.nav.profile, signOut: account.settings.signOut }} />
        <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 id="account-title" className="text-balance font-serif text-[clamp(1.75rem,4.6vw,3.25rem)] font-medium leading-[1.05] tracking-tight">
              {t.title}
            </h1>
            <p className="mt-2 text-base text-muted">{interpolate(t.signedInAs, { name: user.displayName })}</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <a href={localePath(lang, "/create")} className="inline-flex h-11 items-center justify-center bg-accent px-5 text-[0.9375rem] font-semibold text-on-accent hover:opacity-90">
              {t.newCreation}
            </a>
          </div>
        </div>

        {flash ? (
          <p role={flash.error ? "alert" : "status"} className={`mt-6 border px-3 py-2.5 text-[0.9375rem] ${flash.error ? "border-accent text-accent" : "border-line bg-sunken"}`}>
            {flash.text}
          </p>
        ) : null}

        <div className="mt-8 grid gap-8 md:grid-cols-[15rem_minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)]">
          <aside aria-labelledby="collections-title" className="min-w-0">
            <h2 id="collections-title" className="eyebrow">
              {t.collectionsTitle}
            </h2>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {filters.map((filter) => (
                <li key={filter.id}>
                  <a
                    href={filterHref(filter.id)}
                    aria-current={filter.id === selected ? "page" : undefined}
                    className="flex items-baseline justify-between gap-3 py-2.5 text-[0.9375rem] hover:text-accent aria-[current=page]:font-semibold aria-[current=page]:text-accent"
                  >
                    <span className="min-w-0 break-words">{filter.label}</span>
                    <span className="shrink-0 text-sm text-muted">{filter.count}</span>
                  </a>
                </li>
              ))}
            </ul>

            <form action={createCollectionAction} className="mt-4 flex gap-2">
              {keep}
              <label htmlFor="new-collection" className="sr-only">
                {t.newCollection}
              </label>
              <input id="new-collection" name="name" required maxLength={60} placeholder={t.newCollection} className={fieldClass} />
              <button type="submit" className={buttonClass}>
                {t.addCollection}
              </button>
            </form>
          </aside>

          <div className="min-w-0">
            {current ? (
              <div className="mb-6 flex flex-wrap items-center gap-3 border border-line p-3">
                <form action={renameCollectionAction} className="flex min-w-0 flex-1 gap-2">
                  {keep}
                  <input type="hidden" name="collectionId" value={current.id} />
                  <label htmlFor="rename-collection" className="sr-only">
                    {t.collectionNameLabel}
                  </label>
                  <input id="rename-collection" name="name" required maxLength={60} defaultValue={current.name} className={fieldClass} />
                  <button type="submit" className={buttonClass}>
                    {t.renameCollection}
                  </button>
                </form>
                <form action={deleteCollectionAction}>
                  {keep}
                  <input type="hidden" name="collectionId" value={current.id} />
                  <ConfirmButton message={t.deleteCollectionConfirm} className={dangerClass}>
                    {t.deleteCollection}
                  </ConfirmButton>
                </form>
              </div>
            ) : null}

            {items.length === 0 ? (
              <p className="border border-line p-8 text-center text-base text-muted">{selected === "all" ? t.empty : t.emptyCollection}</p>
            ) : (
              <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                {items.map((item) => (
                  <li key={item.id} className="flex min-w-0 flex-col border border-line">
                    <a href={`${localePath(lang, "/create")}?creation=${item.id}`} className="block aspect-square bg-sunken" aria-label={`${t.edit}: ${item.title ?? t.untitled}`}>
                      {item.hasThumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element -- a private image from our own route: nothing for the image optimiser to do
                        <img
                          src={`/api/account/thumb/${item.id}?v=${item.updatedAt.getTime()}`}
                          alt={item.title ?? t.untitled}
                          loading="lazy"
                          className="size-full object-contain"
                        />
                      ) : null}
                    </a>
                    <div className="flex flex-1 flex-col gap-3 p-3">
                      <div className="min-w-0">
                        <h3 className="break-words text-[0.9375rem] font-semibold leading-snug">{item.title ?? t.untitled}</h3>
                        <p className="mt-1 text-sm text-muted">
                          {interpolate(t.updated, { date: dateFormat.format(item.updatedAt) })}
                          {item.isPublic ? <span className="ms-2 border border-accent px-1.5 py-0.5 text-xs font-semibold text-accent">{t.publicBadge}</span> : null}
                        </p>
                      </div>

                      <form action={moveCreationAction} className="flex gap-2">
                        {keep}
                        <input type="hidden" name="creationId" value={item.id} />
                        <label htmlFor={`move-${item.id}`} className="sr-only">
                          {t.moveTo}
                        </label>
                        <select id={`move-${item.id}`} name="collectionId" defaultValue={item.collectionId ?? ""} className={`${fieldClass} px-2`}>
                          <option value="">{t.unsorted}</option>
                          {collections.map((collection) => (
                            <option key={collection.id} value={collection.id}>
                              {collection.name}
                            </option>
                          ))}
                        </select>
                        <button type="submit" className={buttonClass}>
                          {t.move}
                        </button>
                      </form>

                      <div className="mt-auto flex gap-2">
                        <a href={`${localePath(lang, "/create")}?creation=${item.id}`} className={buttonClass}>
                          {t.edit}
                        </a>
                        <form action={deleteCreationAction}>
                          {keep}
                          <input type="hidden" name="creationId" value={item.id} />
                          <ConfirmButton message={t.deleteConfirm} className={dangerClass}>
                            {t.delete}
                          </ConfirmButton>
                        </form>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {pages > 1 ? (
              <nav className="mt-8 flex items-center justify-between gap-3" aria-label={interpolate(t.pageOf, { page, pages })}>
                {page > 1 ? (
                  <a href={here({ page: String(page - 1) })} className={buttonClass}>
                    {t.previous}
                  </a>
                ) : (
                  <span />
                )}
                <span className="text-sm text-muted">{interpolate(t.pageOf, { page, pages })}</span>
                {page < pages ? (
                  <a href={here({ page: String(page + 1) })} className={buttonClass}>
                    {t.next}
                  </a>
                ) : (
                  <span />
                )}
              </nav>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
