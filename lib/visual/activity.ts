import type { Db } from "../admin/store.ts";
import { isLocale, type Locale } from "../i18n/config.ts";
import { isVisualFormat, type VisualFormat } from "./formats.ts";
import { isBackgroundChoice, isFontChoice, type BackgroundChoice, type FontChoice } from "./options.ts";

/**
 * What people do with the visual creator, counted for the back office: a visual saved to an account, a
 * visual downloaded. Each is one anonymous row (db/migrations/010_visual_events.sql): the settings of the
 * visual, never who, never what it says. The back office shows each as a notification and as figures by
 * period (`activitySummary`).
 */

export const ACTIVITY_KINDS = ["save", "download"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

export function isActivityKind(value: unknown): value is ActivityKind {
  return typeof value === "string" && (ACTIVITY_KINDS as readonly string[]).includes(value);
}

export interface VisualEvent {
  kind: ActivityKind;
  format: VisualFormat;
  background: BackgroundChoice;
  font: FontChoice;
  /** A quote from the library, or the person's own words. */
  textSource: "library" | "own";
  /** The language of the page it was made on. */
  locale: Locale;
  signedIn: boolean;
}

/**
 * An event as a browser reports it (a download). Anything that is not exactly what the creator can
 * produce gives null and is not counted: the endpoint is open to everybody, so everything is checked.
 */
export function parseVisualEvent(input: { kind: unknown; format: unknown; background: unknown; font: unknown; textSource: unknown; locale: unknown }, signedIn: boolean): VisualEvent | null {
  const { kind, format, background, font, textSource, locale } = input;
  if (!isActivityKind(kind) || !isVisualFormat(format) || !isBackgroundChoice(background) || !isFontChoice(font)) return null;
  if (textSource !== "library" && textSource !== "own") return null;
  if (!isLocale(locale)) return null;
  return { kind, format, background, font, textSource, locale, signedIn };
}

export async function recordVisualEvent(db: Db, event: VisualEvent): Promise<void> {
  await db.query("INSERT INTO visual_events (kind, format, background, font, text_source, locale, signed_in) VALUES ($1, $2, $3, $4, $5, $6, $7)", [
    event.kind,
    event.format,
    event.background,
    event.font,
    event.textSource,
    event.locale,
    event.signedIn,
  ]);
}

/** Whether the table exists: before migration 010 has been run, the statistics say so rather than fail. */
export async function activityReady(db: Db): Promise<boolean> {
  const result = await db.query<{ ok: boolean }>("SELECT to_regclass('visual_events') IS NOT NULL AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'admin_users' AND column_name = 'events_seen_id' AND table_schema = current_schema()) AS ok");
  return result.rows[0].ok;
}

// ---------------------------------------------------------------------------------------------
// Time zone and periods

/** The time zone in which a "day" starts and ends for the figures: STATS_TIME_ZONE, else Paris. */
export function statsTimeZone(env: Record<string, string | undefined> = process.env): string {
  const requested = env.STATS_TIME_ZONE?.trim();
  if (requested) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: requested });
      return requested;
    } catch {
      // Not a time zone: the default is used rather than failing every page of the back office.
    }
  }
  return "Europe/Paris";
}

export const PRESETS = ["today", "7d", "30d", "90d", "12m", "all"] as const;
export type Preset = (typeof PRESETS)[number];
export const GRANULARITIES = ["day", "week", "month"] as const;
export type Granularity = (typeof GRANULARITIES)[number];

export interface PeriodRequest {
  preset: Preset | "custom";
  /** For "custom": the first and the last day included, as YYYY-MM-DD. */
  from: string | null;
  to: string | null;
  /** What the administrator asked for, null for "as suits the length". */
  granularity: Granularity | null;
}

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day written YYYY-MM-DD (no 2026-02-30). */
function isDay(value: string): boolean {
  const match = DAY.exec(value);
  if (!match) return false;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toISOString().slice(0, 10) === value;
}

const LONGEST_CUSTOM_DAYS = 3660;

/**
 * The period a page was asked for, from its address: `period` is a preset, or `from` and `to` are two days
 * (the last one included). Anything wrong or missing gives the default, the last 30 days: a link someone
 * edits by hand never breaks the page.
 */
export function parsePeriodRequest(params: { period?: string; from?: string; to?: string; by?: string }): PeriodRequest {
  const granularity = (GRANULARITIES as readonly string[]).includes(params.by ?? "") ? (params.by as Granularity) : null;
  const { from, to } = params;
  if (from !== undefined && to !== undefined && isDay(from) && isDay(to) && from <= to) {
    const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
    if (days <= LONGEST_CUSTOM_DAYS) return { preset: "custom", from, to, granularity };
  }
  const preset = (PRESETS as readonly string[]).includes(params.period ?? "") ? (params.period as Preset) : "30d";
  return { preset, from: null, to: null, granularity };
}

/**
 * The size of the columns of the chart. Left to itself it follows the length: days up to a month and a
 * half, weeks up to about half a year, months beyond. A choice is kept unless it would make a chart that
 * cannot be read (more than 120 days or 160 weeks in one chart): then the next coarser size is used.
 */
export function chooseGranularity(spanDays: number, requested: Granularity | null): Granularity {
  if (requested === null) return spanDays <= 45 ? "day" : spanDays <= 200 ? "week" : "month";
  if (requested === "day" && spanDays > 120) return chooseGranularity(spanDays, "week");
  if (requested === "week" && spanDays > 160 * 7) return "month";
  return requested;
}

// ---------------------------------------------------------------------------------------------
// The figures

export interface Counts {
  save: number;
  download: number;
}

export interface Bucket extends Counts {
  /** The first instant of the day, week or month, in the statistics' time zone. */
  start: Date;
}

export type Dimension = "format" | "background" | "font" | "textSource" | "audience" | "locale";
export const DIMENSIONS: readonly Dimension[] = ["format", "background", "font", "textSource", "audience", "locale"];

export interface ActivitySummary {
  /** The period, `to` excluded. */
  from: Date;
  to: Date;
  granularity: Granularity;
  timeZone: string;
  totals: Counts;
  /** The period of the same length just before, null when there is none to compare with ("all"). */
  previous: Counts | null;
  buckets: Bucket[];
  /** For the kinds asked for: how the visuals of the period are made, each dimension largest first. */
  breakdown: Record<Dimension, Array<{ value: string; count: number }>>;
}

interface Resolved {
  from: Date;
  to: Date;
  previous_from: Date | null;
  previous_to: Date | null;
  span_days: number;
}

/** The instants a request means, worked out by the database in the statistics' time zone (so a day is that zone's day, daylight saving included). */
async function resolve(db: Db, zone: string, request: PeriodRequest): Promise<Resolved> {
  let from: string;
  let to = "d + interval '1 day'";
  let compare = true;
  const values: unknown[] = [zone];
  switch (request.preset) {
    case "today":
      from = "d";
      break;
    case "7d":
      from = "d - interval '6 days'";
      break;
    case "30d":
      from = "d - interval '29 days'";
      break;
    case "90d":
      from = "d - interval '89 days'";
      break;
    case "12m":
      from = "date_trunc('month', d) - interval '11 months'";
      break;
    case "all":
      from = "COALESCE(date_trunc('day', (SELECT min(at) FROM visual_events) AT TIME ZONE $1), d)";
      compare = false;
      break;
    case "custom":
      from = "$2::date::timestamp";
      to = "($3::date + 1)::timestamp";
      values.push(request.from, request.to);
      break;
  }
  const result = await db.query<Resolved>(
    `WITH t AS (SELECT date_trunc('day', now() AT TIME ZONE $1) AS d),
          r AS (SELECT ${from} AS f, ${to} AS u FROM t)
     SELECT f AT TIME ZONE $1 AS "from", u AT TIME ZONE $1 AS "to",
            ${compare ? "(f - (u - f)) AT TIME ZONE $1" : "NULL::timestamptz"} AS previous_from,
            ${compare ? "f AT TIME ZONE $1" : "NULL::timestamptz"} AS previous_to,
            GREATEST(1, CEIL(EXTRACT(EPOCH FROM (u - f)) / 86400))::int AS span_days
     FROM r`,
    values,
  );
  return result.rows[0];
}

const countsOf = (row: { save: string | number; download: string | number }): Counts => ({ save: Number(row.save), download: Number(row.download) });

/**
 * The figures of a period: totals (and the period before it, to compare), the columns of the chart, and how
 * the visuals are made (format, background, typeface, library quote or own words, account or not, language),
 * for the kinds asked for. The same slice for all of it, so the figures always agree with each other.
 */
export async function activitySummary(db: Db, request: PeriodRequest, { kinds = ACTIVITY_KINDS, zone = statsTimeZone() }: { kinds?: readonly ActivityKind[]; zone?: string } = {}): Promise<ActivitySummary> {
  const period = await resolve(db, zone, request);
  const granularity = chooseGranularity(period.span_days, request.granularity);

  const buckets = await db.query<{ start: Date; save: string; download: string }>(
    `SELECT (b.bucket AT TIME ZONE $1) AS start,
            count(e.id) FILTER (WHERE e.kind = 'save') AS save,
            count(e.id) FILTER (WHERE e.kind = 'download') AS download
     FROM generate_series(date_trunc($4, $2::timestamptz AT TIME ZONE $1), date_trunc($4, ($3::timestamptz - interval '1 microsecond') AT TIME ZONE $1), ('1 ' || $4)::interval) AS b(bucket)
     LEFT JOIN visual_events e ON e.at >= $2 AND e.at < $3 AND date_trunc($4, e.at AT TIME ZONE $1) = b.bucket
     GROUP BY b.bucket ORDER BY b.bucket`,
    [zone, period.from, period.to, granularity],
  );

  let previous: Counts | null = null;
  if (period.previous_from !== null && period.previous_to !== null) {
    const row = await db.query<{ save: string; download: string }>(
      `SELECT count(*) FILTER (WHERE kind = 'save') AS save, count(*) FILTER (WHERE kind = 'download') AS download FROM visual_events WHERE at >= $1 AND at < $2`,
      [period.previous_from, period.previous_to],
    );
    previous = countsOf(row.rows[0]);
  }

  const rows = await db.query<{ dimension: Dimension; value: string; total: string }>(
    `SELECT dimension, value, count(*) AS total FROM (
       SELECT 'format' AS dimension, format AS value FROM visual_events WHERE at >= $1 AND at < $2 AND kind = ANY($3)
       UNION ALL SELECT 'background', background FROM visual_events WHERE at >= $1 AND at < $2 AND kind = ANY($3)
       UNION ALL SELECT 'font', font FROM visual_events WHERE at >= $1 AND at < $2 AND kind = ANY($3)
       UNION ALL SELECT 'textSource', text_source FROM visual_events WHERE at >= $1 AND at < $2 AND kind = ANY($3)
       UNION ALL SELECT 'audience', CASE WHEN signed_in THEN 'account' ELSE 'anonymous' END FROM visual_events WHERE at >= $1 AND at < $2 AND kind = ANY($3)
       UNION ALL SELECT 'locale', locale FROM visual_events WHERE at >= $1 AND at < $2 AND kind = ANY($3)
     ) all_events GROUP BY dimension, value ORDER BY total DESC, value`,
    [period.from, period.to, [...kinds]],
  );
  const breakdown = Object.fromEntries(DIMENSIONS.map((dimension) => [dimension, [] as Array<{ value: string; count: number }>])) as ActivitySummary["breakdown"];
  for (const row of rows.rows) breakdown[row.dimension].push({ value: row.value, count: Number(row.total) });

  const columns = buckets.rows.map((row) => ({ start: row.start, ...countsOf(row) }));
  const totals = columns.reduce<Counts>((sum, column) => ({ save: sum.save + column.save, download: sum.download + column.download }), { save: 0, download: 0 });
  return { from: period.from, to: period.to, granularity, timeZone: zone, totals, previous, buckets: columns, breakdown };
}

// ---------------------------------------------------------------------------------------------
// Notifications

export interface RecentEvent extends VisualEvent {
  id: number;
  at: Date;
  /** Arrived since the administrator last looked. */
  isNew: boolean;
}

/** The latest events, newest first, with which of them the administrator has not seen yet. */
export async function recentEvents(db: Db, adminEmail: string, limit: number): Promise<RecentEvent[]> {
  const seen = await seenId(db, adminEmail);
  const result = await db.query<{ id: string; at: Date; kind: ActivityKind; format: VisualFormat; background: BackgroundChoice; font: FontChoice; text_source: "library" | "own"; locale: Locale; signed_in: boolean }>(
    "SELECT id, at, kind, format, background, font, text_source, locale, signed_in FROM visual_events ORDER BY id DESC LIMIT $1",
    [limit],
  );
  return result.rows.map((row) => ({
    id: Number(row.id),
    at: row.at,
    kind: row.kind,
    format: row.format,
    background: row.background,
    font: row.font,
    textSource: row.text_source,
    locale: row.locale,
    signedIn: row.signed_in,
    isNew: Number(row.id) > seen,
  }));
}

async function seenId(db: Db, adminEmail: string): Promise<number> {
  const result = await db.query<{ seen: string }>("SELECT events_seen_id AS seen FROM admin_users WHERE email = lower($1)", [adminEmail]);
  return Number(result.rows[0]?.seen ?? 0);
}

/** How many events the administrator has not seen yet. */
export async function unseenCount(db: Db, adminEmail: string): Promise<number> {
  const result = await db.query<{ total: string }>("SELECT count(*) AS total FROM visual_events WHERE id > (SELECT COALESCE((SELECT events_seen_id FROM admin_users WHERE email = lower($1)), 0))", [adminEmail]);
  return Number(result.rows[0].total);
}

/** Marks everything so far as seen, for this administrator only. */
export async function markEventsSeen(db: Db, adminEmail: string): Promise<void> {
  await db.query("UPDATE admin_users SET events_seen_id = COALESCE((SELECT max(id) FROM visual_events), 0) WHERE email = lower($1)", [adminEmail]);
}
