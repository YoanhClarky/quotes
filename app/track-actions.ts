"use server";

import { currentUser, requestAddress } from "@/lib/account/auth";
import { allow } from "@/lib/account/limits";
import { databaseConfigured, getPool } from "@/lib/db/pool";
import { parseVisualEvent, recordVisualEvent } from "@/lib/visual/activity";

function field(form: FormData, name: string): unknown {
  const value = form.get(name);
  return typeof value === "string" ? value : null;
}

/**
 * The visual creator reports a download. It is for the back office's figures: the settings of the
 * visual (format, background, typeface, library quote or own words, language of the page), never the text,
 * never the image, never who. Anybody can call it, so everything is checked (`parseVisualEvent`), one
 * address can only report so many in an hour, and a refusal is silent: counting is never a reason to
 * show a visitor an error, or to hold up the download that has already happened.
 */
export async function trackDownloadAction(form: FormData): Promise<void> {
  if (!databaseConfigured()) return;
  if (!allow("track", await requestAddress()).allowed) return;
  const event = parseVisualEvent(
    {
      kind: "download",
      format: field(form, "format"),
      background: field(form, "background"),
      font: field(form, "font"),
      textSource: field(form, "textSource"),
      locale: field(form, "locale"),
    },
    (await currentUser()) !== null,
  );
  if (event === null) return;
  try {
    await recordVisualEvent(getPool(), event);
  } catch (error) {
    // Before migration 010 is run there is no table: not worth a line in the log at every download.
    if ((error as { code?: string }).code !== "42P01") console.error(JSON.stringify({ type: "activity", event: "record_failed", error: error instanceof Error ? error.message : "unknown" }));
  }
}
