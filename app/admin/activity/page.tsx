import type { Metadata } from "next";
import Link from "next/link";

import { requireAdmin } from "@/lib/admin/auth";
import { getPool } from "@/lib/db/pool";
import {
  ACTIVITY_KINDS,
  DIMENSIONS,
  activityReady,
  activitySummary,
  markEventsSeen,
  parsePeriodRequest,
  recentEvents,
  statsTimeZone,
  type ActivityKind,
  type Dimension,
  type Granularity,
} from "@/lib/visual/activity";
import { changePercent } from "@/lib/visual/chart";

import { Notice, PageTitle, first, secondaryButton } from "../_components/ui";
import { ActivityChart, type ChartBucket } from "./activity-chart";
import { DIMENSION_TITLE, GRANULARITY_LABEL, GRANULARITY_TITLE, KIND_LABEL, PRESET_LABEL, PREVIOUS_LABEL, agoLabel, nowMs, valueLabel } from "./labels";

export const metadata: Metadata = { title: "Activité" };
export const dynamic = "force-dynamic";

const KINDS_FILTER: Array<{ id: "all" | ActivityKind; label: string }> = [
  { id: "all", label: "Tous" },
  { id: "download", label: "Téléchargés" },
  { id: "save", label: "Enregistrés" },
];

const PRESET_ORDER = ["today", "7d", "30d", "90d", "12m", "all"] as const;
const number = new Intl.NumberFormat("fr");

const link = "inline-flex min-h-9 items-center border px-3 text-sm font-medium hover:border-fg";
const linkOn = "border-fg bg-fg text-bg";
const linkOff = "border-line text-fg";

function bucketLabels(zone: string, granularity: Granularity) {
  const day = new Intl.DateTimeFormat("fr", { timeZone: zone, day: "numeric", month: "short" });
  const dayLong = new Intl.DateTimeFormat("fr", { timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const month = new Intl.DateTimeFormat("fr", { timeZone: zone, month: "short", year: "2-digit" });
  const monthLong = new Intl.DateTimeFormat("fr", { timeZone: zone, month: "long", year: "numeric" });
  const dayWeekLong = new Intl.DateTimeFormat("fr", { timeZone: zone, day: "numeric", month: "long", year: "numeric" });
  return {
    short: (start: Date) => (granularity === "month" ? month.format(start) : day.format(start)),
    long: (start: Date) => (granularity === "day" ? dayLong.format(start) : granularity === "week" ? `Semaine du ${dayWeekLong.format(start)}` : monthLong.format(start)),
  };
}

function Delta({ current, previous, name }: { current: number; previous: number | null; name: string }) {
  if (previous === null) return <span className="mt-1 block text-sm text-muted">Pas de comparaison</span>;
  const change = changePercent(current, previous);
  if (change === null) return <span className="mt-1 block text-sm text-muted">{current > 0 ? `Nouveau : rien ${name === "hier" ? "hier" : `sur ${name}`}` : "Rien sur les deux périodes"}</span>;
  const arrow = change > 0 ? "▲" : change < 0 ? "▼" : "=";
  return (
    <span className="mt-1 block text-sm text-muted">
      <span aria-hidden="true">{arrow} </span>
      <span className="font-semibold text-fg">
        {change > 0 ? "+" : ""}
        {number.format(change)} %
      </span>{" "}
      par rapport à {name} ({number.format(previous)})
    </span>
  );
}

function Tile({ label, value, delta }: { label: string; value: number; delta: React.ReactNode }) {
  return (
    <li className="bg-bg p-5">
      <span className="block text-sm text-muted">{label}</span>
      {/* A big standalone figure: the font's own (proportional) digits, not columns of equal width. */}
      <span className="mt-1 block font-sans text-5xl font-semibold leading-none">{number.format(value)}</span>
      {delta}
    </li>
  );
}

/** One ranked list of how the visuals are made: a name, a bar on one baseline, and the count at its tip. */
function Ranking({ dimension, rows, color }: { dimension: Dimension; rows: Array<{ value: string; count: number }>; color: string }) {
  const largest = Math.max(1, ...rows.map((row) => row.count));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  return (
    <section aria-labelledby={`dim-${dimension}`} className="border border-line p-5">
      <h3 id={`dim-${dimension}`} className="eyebrow">
        {DIMENSION_TITLE[dimension]}
      </h3>
      {rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted">Rien sur cette période.</p>
      ) : (
        <ul className="mt-4 space-y-3">
          {rows.map((row) => (
            <li key={row.value} className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_2.5rem] items-center gap-3 text-sm">
              <span className="min-w-0 break-words">{valueLabel(dimension, row.value)}</span>
              <svg width="100%" height="12" role="img" aria-label={`${valueLabel(dimension, row.value)} : ${row.count} (${Math.round((row.count / total) * 100)} %)`} className="block">
                <title>{`${valueLabel(dimension, row.value)} : ${row.count} sur ${total} (${Math.round((row.count / total) * 100)} %)`}</title>
                <rect width={`${(row.count / largest) * 100}%`} height="12" rx="4" className={color} />
                {/* Square at the baseline: only the end of a bar is rounded. */}
                <rect width="4" height="12" className={color} />
              </svg>
              <span className="text-end font-semibold tabular-nums">{number.format(row.count)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const db = getPool();

  if (!(await activityReady(db))) {
    return (
      <>
        <PageTitle eyebrow="Visuels" title="Activité" />
        <Notice tone="error">
          Le suivi de l&rsquo;activité n&rsquo;existe pas encore dans la base. Sur le serveur, lancez <code>npm run db:migrate</code>.
        </Notice>
      </>
    );
  }

  const request = parsePeriodRequest({ period: first(params.period), from: first(params.from), to: first(params.to), by: first(params.by) });
  const requestedKind = first(params.k);
  const kind: "all" | ActivityKind = requestedKind === "save" || requestedKind === "download" ? requestedKind : "all";
  const zone = statsTimeZone();
  const summary = await activitySummary(db, request, { kinds: kind === "all" ? ACTIVITY_KINDS : [kind], zone });
  const events = await recentEvents(db, admin.email, 30);
  // Looked at: what is shown here is no longer new. (The "new" marks above were worked out before this.)
  await markEventsSeen(db, admin.email);

  const labels = bucketLabels(zone, summary.granularity);
  const chartBuckets: ChartBucket[] = summary.buckets.map((bucket) => ({ short: labels.short(bucket.start), long: labels.long(bucket.start), save: bucket.save, download: bucket.download }));
  const total = summary.totals.save + summary.totals.download;
  const counted = summary.breakdown.format.reduce((sum, row) => sum + row.count, 0);
  const previousTotal = summary.previous === null ? null : summary.previous.save + summary.previous.download;
  const peak = summary.buckets.reduce<{ index: number; value: number }>((best, bucket, index) => (bucket.save + bucket.download > best.value ? { index, value: bucket.save + bucket.download } : best), { index: -1, value: 0 });
  const previousName = PREVIOUS_LABEL[request.preset];

  const address = (change: Record<string, string | null>) => {
    const next = new URLSearchParams();
    const base: Record<string, string | null> = { period: request.preset === "custom" ? null : request.preset, from: request.from, to: request.to, by: request.granularity, k: kind === "all" ? null : kind };
    for (const [key, value] of Object.entries({ ...base, ...change })) if (value) next.set(key, value);
    const query = next.toString();
    return `/admin/activity${query === "" ? "" : `?${query}`}`;
  };
  const dayFormat = new Intl.DateTimeFormat("fr", { timeZone: zone, day: "numeric", month: "long", year: "numeric" });
  const periodText = `Du ${dayFormat.format(summary.from)} au ${dayFormat.format(new Date(summary.to.getTime() - 1))}`;
  const rankingColor = kind === "download" ? "fill-(--chart-download)" : kind === "save" ? "fill-(--chart-save)" : "fill-muted";
  const exact = new Intl.DateTimeFormat("fr", { timeZone: zone, dateStyle: "medium", timeStyle: "short" });
  const now = nowMs();

  return (
    <>
      <PageTitle eyebrow="Visuels" title="Activité" />

      <p className="mb-6 max-w-2xl text-[0.9375rem] text-muted">
        Chaque fois qu&rsquo;un visuel est <strong className="text-fg">téléchargé</strong> ou <strong className="text-fg">enregistré</strong> dans un compte (une première fois : modifier un visuel déjà enregistré n&rsquo;en
        fait pas un nouveau), il est compté ici et vous en êtes averti dans le menu. Rien n&rsquo;indique qui : ni compte, ni adresse, ni texte, ni image, seulement les réglages du visuel. Les jours commencent à minuit,
        heure de {zone.replace("_", " ")}.
      </p>

      {/* One row above everything it scopes: the period first, then the size of the columns, then what the breakdown counts. */}
      <div className="mb-8 space-y-3">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Période">
          {PRESET_ORDER.map((preset) => (
            <Link key={preset} href={address({ period: preset, from: null, to: null })} prefetch={false} aria-current={request.preset === preset ? "page" : undefined} className={`${link} ${request.preset === preset ? linkOn : linkOff}`}>
              {PRESET_LABEL[preset]}
            </Link>
          ))}
          <form action="/admin/activity" method="get" className="flex flex-wrap items-center gap-2">
            {request.granularity ? <input type="hidden" name="by" value={request.granularity} /> : null}
            {kind !== "all" ? <input type="hidden" name="k" value={kind} /> : null}
            <label htmlFor="from" className="sr-only">
              Du
            </label>
            <input id="from" name="from" type="date" required defaultValue={request.from ?? ""} className="h-9 border border-line bg-bg px-2 text-sm" />
            <span aria-hidden="true" className="text-muted">
              –
            </span>
            <label htmlFor="to" className="sr-only">
              Au
            </label>
            <input id="to" name="to" type="date" required defaultValue={request.to ?? ""} className="h-9 border border-line bg-bg px-2 text-sm" />
            <button type="submit" className={`${link} ${request.preset === "custom" ? linkOn : linkOff}`}>
              Appliquer
            </button>
          </form>
        </div>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Taille des colonnes">
            {(["day", "week", "month"] as const).map((size) => (
              <Link key={size} href={address({ by: size })} prefetch={false} aria-current={summary.granularity === size ? "page" : undefined} className={`${link} ${summary.granularity === size ? linkOn : linkOff}`}>
                {GRANULARITY_LABEL[size]}
              </Link>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Répartitions : ce qui est compté">
            {KINDS_FILTER.map((option) => (
              <Link key={option.id} href={address({ k: option.id === "all" ? null : option.id })} prefetch={false} aria-current={kind === option.id ? "page" : undefined} className={`${link} ${kind === option.id ? linkOn : linkOff}`}>
                {option.label}
              </Link>
            ))}
          </div>
        </div>
        <p className="text-sm text-muted">{periodText}</p>
      </div>

      <ul className="grid gap-px border border-line bg-line sm:grid-cols-3" aria-label="Chiffres de la période">
        <Tile label={KIND_LABEL.download.plural} value={summary.totals.download} delta={<Delta current={summary.totals.download} previous={summary.previous?.download ?? null} name={previousName} />} />
        <Tile label={KIND_LABEL.save.plural} value={summary.totals.save} delta={<Delta current={summary.totals.save} previous={summary.previous?.save ?? null} name={previousName} />} />
        <Tile label="Total" value={total} delta={<Delta current={total} previous={previousTotal} name={previousName} />} />
      </ul>

      <figure className="mt-8 border border-line p-5">
        <figcaption>
          <h2 className="font-serif text-2xl leading-snug">Visuels {GRANULARITY_TITLE[summary.granularity]}</h2>
          <ul className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm" aria-label="Légende">
            {(["download", "save"] as const).map((series) => (
              <li key={series} className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-3 ${series === "download" ? "bg-(--chart-download)" : "bg-(--chart-save)"}`} />
                {KIND_LABEL[series].plural}
              </li>
            ))}
            {peak.value > 0 ? (
              <li className="text-muted">
                Pic : <span className="font-semibold text-fg">{number.format(peak.value)}</span> · {labels.long(summary.buckets[peak.index].start)}
              </li>
            ) : null}
          </ul>
        </figcaption>
        <div className="mt-4">
          {total === 0 ? (
            <p className="border border-dashed border-line p-10 text-center text-muted">Aucun visuel téléchargé ni enregistré sur cette période.</p>
          ) : (
            <ActivityChart
              buckets={chartBuckets}
              labels={{ download: KIND_LABEL.download.plural.toLowerCase(), save: KIND_LABEL.save.plural.toLowerCase(), title: `Visuels ${GRANULARITY_TITLE[summary.granularity]}`, total: `${number.format(total)} visuels sur la période` }}
            />
          )}
        </div>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold underline-offset-4 hover:underline">Voir les valeurs dans un tableau</summary>
          <div className="mt-3 max-h-96 overflow-auto border border-line">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Visuels {GRANULARITY_TITLE[summary.granularity]}, du {dayFormat.format(summary.from)} au {dayFormat.format(new Date(summary.to.getTime() - 1))}</caption>
              <thead className="sticky top-0 bg-sunken">
                <tr>
                  <th scope="col" className="px-3 py-2 font-semibold">
                    {summary.granularity === "day" ? "Jour" : summary.granularity === "week" ? "Semaine" : "Mois"}
                  </th>
                  <th scope="col" className="px-3 py-2 text-end font-semibold">
                    {KIND_LABEL.download.plural}
                  </th>
                  <th scope="col" className="px-3 py-2 text-end font-semibold">
                    {KIND_LABEL.save.plural}
                  </th>
                  <th scope="col" className="px-3 py-2 text-end font-semibold">
                    Total
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {chartBuckets.map((bucket, index) => (
                  <tr key={index}>
                    <th scope="row" className="px-3 py-1.5 font-normal">
                      {bucket.long}
                    </th>
                    <td className="px-3 py-1.5 text-end tabular-nums">{number.format(bucket.download)}</td>
                    <td className="px-3 py-1.5 text-end tabular-nums">{number.format(bucket.save)}</td>
                    <td className="px-3 py-1.5 text-end tabular-nums">{number.format(bucket.download + bucket.save)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-line bg-sunken font-semibold">
                <tr>
                  <th scope="row" className="px-3 py-2">
                    Total
                  </th>
                  <td className="px-3 py-2 text-end tabular-nums">{number.format(summary.totals.download)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{number.format(summary.totals.save)}</td>
                  <td className="px-3 py-2 text-end tabular-nums">{number.format(total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </details>
      </figure>

      <section aria-labelledby="how" className="mt-10">
        <h2 id="how" className="font-serif text-2xl leading-snug">
          Comment sont faits les visuels
        </h2>
        <p className="mt-1 text-sm text-muted">
          {kind === "all" ? "Téléchargés et enregistrés ensemble" : kind === "download" ? "Seulement les téléchargés" : "Seulement les enregistrés"}, sur la même période : {number.format(counted)} visuel{counted > 1 ? "s" : ""}.
        </p>
        <div className="mt-4 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {DIMENSIONS.map((dimension) => (
            <Ranking key={dimension} dimension={dimension} rows={summary.breakdown[dimension]} color={rankingColor} />
          ))}
        </div>
      </section>

      <section aria-labelledby="feed" className="mt-10">
        <h2 id="feed" className="font-serif text-2xl leading-snug">
          Derniers visuels
        </h2>
        {events.length === 0 ? (
          <p className="mt-4 border border-line p-8 text-center text-muted">Rien pour le moment. Le premier visuel téléchargé ou enregistré apparaîtra ici.</p>
        ) : (
          <ol className="mt-4 divide-y divide-line border border-line">
            {events.map((event) => (
              <li key={event.id} className={`flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-[0.9375rem] ${event.isNew ? "bg-sunken" : ""}`}>
                <span aria-hidden="true" className={`h-1 w-4 shrink-0 ${event.kind === "download" ? "bg-(--chart-download)" : "bg-(--chart-save)"}`} />
                <span className="font-semibold">{KIND_LABEL[event.kind].event}</span>
                {event.isNew ? <span className="border border-accent px-1.5 py-0.5 text-xs font-semibold text-accent">Nouveau</span> : null}
                <span className="min-w-0 flex-1 basis-60 break-words text-muted">
                  {[valueLabel("format", event.format), `fond ${valueLabel("background", event.background).toLowerCase()}`, valueLabel("font", event.font).toLowerCase(), valueLabel("textSource", event.textSource).toLowerCase(), valueLabel("locale", event.locale), valueLabel("audience", event.signedIn ? "account" : "anonymous").toLowerCase()].join(" · ")}
                </span>
                <time dateTime={event.at.toISOString()} title={exact.format(event.at)} className="text-sm text-muted">
                  {agoLabel(event.at, now)}
                </time>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-sm text-muted">
          <Link href="/admin" prefetch={false} className={`${secondaryButton} !h-9 text-sm`}>
            Tableau de bord
          </Link>
        </p>
      </section>
    </>
  );
}
