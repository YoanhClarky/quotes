import { randomBytes } from "node:crypto";

import type { Db } from "../admin/store.ts";
import { MAX_COLLECTIONS, MAX_CREATIONS, MAX_PUBLIC_LINKS } from "./config.ts";
import { cleanTitle, defaultTitle, parseDesign, type CreationDesign } from "./design.ts";
import { ImageRejected, JPEG_LIMITS, PNG_LIMITS, sanitizeJpeg, sanitizePng } from "./image-safety.ts";

/**
 * A person's saved creations and their collections, and the public link of a creation. Every
 * function takes the person's id and only ever touches that person's rows: asking for somebody
 * else's creation is the same as asking for one that does not exist. Failures that a person can
 * act on are an `AccountError` with a code, which the pages turn into a sentence in their language.
 */

export type AccountErrorCode = "limit_creations" | "limit_collections" | "limit_public" | "collection_exists" | "collection_name" | "not_found" | "design" | "image" | "busy";

export class AccountError extends Error {
  readonly code: AccountErrorCode;
  readonly detail: number | null;
  constructor(code: AccountErrorCode, detail: number | null = null) {
    super(code);
    this.code = code;
    this.detail = detail;
  }
}

/** A gallery thumbnail is a small JPEG; a public image is a PNG of the full size. */
export const MAX_THUMBNAIL_BYTES = JPEG_LIMITS.maxInputBytes;
export const MAX_PUBLIC_IMAGE_BYTES = PNG_LIMITS.maxInputBytes;

/**
 * Turns a refusal of the image checks (lib/account/image-safety.ts) into the error the pages
 * know. Why the file was refused goes in `cause`, for the server's log, not for the visitor.
 */
function refuse(error: unknown): never {
  if (error instanceof ImageRejected) {
    const refusal = new AccountError(error.problem === "busy" ? "busy" : "image");
    refusal.cause = error;
    throw refusal;
  }
  throw error;
}

/**
 * A thumbnail as sent by a browser, rebuilt so that only the picture is kept. The bytes are
 * checked, not the name or the type the browser claims.
 */
export function checkThumbnail(bytes: Uint8Array): Buffer {
  try {
    return sanitizeJpeg(bytes);
  } catch (error) {
    return refuse(error);
  }
}

/** The PNG of a public creation, rebuilt from its pixels (the file that was sent is never stored). */
export async function checkPublicImage(bytes: Uint8Array): Promise<Buffer> {
  try {
    return await sanitizePng(bytes);
  } catch (error) {
    return refuse(error);
  }
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Whether a string can be the id of a row here. Anything else is "not found" without asking the database (which would refuse the type). */
export function isRowId(value: unknown): value is string {
  return typeof value === "string" && ID.test(value);
}

function constraint(error: unknown): { code?: string; constraint?: string } {
  return typeof error === "object" && error !== null ? (error as { code?: string; constraint?: string }) : {};
}

// ---------------------------------------------------------------------------------------------
// Collections

export interface CollectionSummary {
  id: string;
  name: string;
  count: number;
}

/** A name as it is kept: spaces collapsed, control characters gone, 1 to 60 characters. Null when nothing is left. */
export function cleanCollectionName(value: string): string | null {
  const cleaned = value.replace(/\p{C}/gu, " ").replace(/\s+/g, " ").trim();
  const length = [...cleaned].length;
  return length >= 1 && length <= 60 ? cleaned : null;
}

export async function listCollections(db: Db, userId: string): Promise<CollectionSummary[]> {
  const result = await db.query<{ id: string; name: string; count: string }>(
    `SELECT c.id, c.name, count(r.id) AS count FROM collections c
     LEFT JOIN creations r ON r.collection_id = c.id
     WHERE c.user_id = $1 GROUP BY c.id ORDER BY lower(c.name)`,
    [userId],
  );
  return result.rows.map((row) => ({ id: row.id, name: row.name, count: Number(row.count) }));
}

export async function createCollection(db: Db, userId: string, name: string): Promise<{ id: string }> {
  const cleaned = cleanCollectionName(name);
  if (cleaned === null) throw new AccountError("collection_name");
  const owned = await db.query<{ total: string }>("SELECT count(*) AS total FROM collections WHERE user_id = $1", [userId]);
  if (Number(owned.rows[0].total) >= MAX_COLLECTIONS) throw new AccountError("limit_collections", MAX_COLLECTIONS);
  try {
    const result = await db.query<{ id: string }>("INSERT INTO collections (user_id, name) VALUES ($1, $2) RETURNING id", [userId, cleaned]);
    return { id: result.rows[0].id };
  } catch (error) {
    if (constraint(error).code === "23505") throw new AccountError("collection_exists");
    throw error;
  }
}

export async function renameCollection(db: Db, userId: string, id: string, name: string): Promise<void> {
  const cleaned = cleanCollectionName(name);
  if (cleaned === null) throw new AccountError("collection_name");
  if (!isRowId(id)) throw new AccountError("not_found");
  try {
    const result = await db.query("UPDATE collections SET name = $3 WHERE id = $1 AND user_id = $2", [id, userId, cleaned]);
    if (result.rowCount === 0) throw new AccountError("not_found");
  } catch (error) {
    if (error instanceof AccountError) throw error;
    if (constraint(error).code === "23505") throw new AccountError("collection_exists");
    throw error;
  }
}

/** Deletes the collection only: the creations in it stay, outside any collection. */
export async function deleteCollection(db: Db, userId: string, id: string): Promise<void> {
  if (!isRowId(id)) throw new AccountError("not_found");
  const result = await db.query("DELETE FROM collections WHERE id = $1 AND user_id = $2", [id, userId]);
  if (result.rowCount === 0) throw new AccountError("not_found");
}

// ---------------------------------------------------------------------------------------------
// Creations

export interface SaveInput {
  /** The creation to update, or nothing to make a new one. */
  id?: string | null;
  /** The settings, as sent by the browser: checked here. */
  design: unknown;
  title?: string | null;
  collectionId?: string | null;
  /** Make a collection with this name and put the creation in it. */
  newCollectionName?: string | null;
  /** A small JPEG of the creation, for the gallery. */
  thumbnail?: Uint8Array | null;
}

export async function saveCreation(db: Db, userId: string, input: SaveInput): Promise<{ id: string; collectionId: string | null }> {
  const design = parseDesign(input.design);
  if (design === null) throw new AccountError("design");
  const title = cleanTitle(input.title);
  const thumbnail = input.thumbnail && input.thumbnail.length > 0 ? checkThumbnail(input.thumbnail) : null;
  const updating = input.id !== undefined && input.id !== null && input.id !== "";
  if (updating && !isRowId(input.id)) throw new AccountError("not_found");

  let collectionId: string | null = null;
  if (input.newCollectionName && input.newCollectionName.trim() !== "") {
    try {
      collectionId = (await createCollection(db, userId, input.newCollectionName)).id;
    } catch (error) {
      // Naming a collection that already exists means "put it there".
      if (!(error instanceof AccountError) || error.code !== "collection_exists") throw error;
      const existing = await db.query<{ id: string }>("SELECT id FROM collections WHERE user_id = $1 AND lower(name) = lower($2)", [userId, cleanCollectionName(input.newCollectionName)]);
      collectionId = existing.rows[0]?.id ?? null;
    }
  } else if (input.collectionId) {
    if (!isRowId(input.collectionId)) throw new AccountError("not_found");
    const owned = await db.query("SELECT 1 FROM collections WHERE id = $1 AND user_id = $2", [input.collectionId, userId]);
    if (owned.rowCount === 0) throw new AccountError("not_found");
    collectionId = input.collectionId;
  }

  if (updating) {
    // The thumbnail is replaced only when a new one came: an edit made without one keeps the old.
    const result = await db.query(
      `UPDATE creations SET design = $3::jsonb, title = $4, collection_id = $5, thumbnail = COALESCE($6, thumbnail), updated_at = now()
       WHERE id = $1 AND user_id = $2`,
      [input.id, userId, JSON.stringify(design), title, collectionId, thumbnail],
    );
    if (result.rowCount === 0) throw new AccountError("not_found");
    return { id: input.id as string, collectionId };
  }

  const owned = await db.query<{ total: string }>("SELECT count(*) AS total FROM creations WHERE user_id = $1", [userId]);
  if (Number(owned.rows[0].total) >= MAX_CREATIONS) throw new AccountError("limit_creations", MAX_CREATIONS);
  const created = await db.query<{ id: string }>(
    "INSERT INTO creations (user_id, collection_id, title, design, thumbnail) VALUES ($1, $2, $3, $4::jsonb, $5) RETURNING id",
    [userId, collectionId, title, JSON.stringify(design), thumbnail],
  );
  return { id: created.rows[0].id, collectionId };
}

export interface CreationRecord {
  id: string;
  title: string | null;
  design: CreationDesign;
  collectionId: string | null;
  updatedAt: Date;
  publicSlug: string | null;
}

/** How many creations a person has in all, and how many are in no collection (the two lines of the gallery's list that are not collections). */
export async function countCreations(db: Db, userId: string): Promise<{ all: number; unsorted: number }> {
  const result = await db.query<{ all: string; unsorted: string }>(
    "SELECT count(*) AS all, count(*) FILTER (WHERE collection_id IS NULL) AS unsorted FROM creations WHERE user_id = $1",
    [userId],
  );
  return { all: Number(result.rows[0].all), unsorted: Number(result.rows[0].unsorted) };
}

export async function getCreation(db: Db, userId: string, id: string): Promise<CreationRecord | null> {
  if (!isRowId(id)) return null;
  const result = await db.query<{ id: string; title: string | null; design: unknown; collection_id: string | null; updated_at: Date; public_slug: string | null }>(
    "SELECT id, title, design, collection_id, updated_at, public_slug FROM creations WHERE id = $1 AND user_id = $2",
    [id, userId],
  );
  const row = result.rows[0];
  if (!row) return null;
  // Stored through the same check, so it passes again; a row from an older version would not, and is treated as gone rather than shown broken.
  const design = parseDesign(row.design);
  return design === null ? null : { id: row.id, title: row.title, design, collectionId: row.collection_id, updatedAt: row.updated_at, publicSlug: row.public_slug };
}

export interface CreationCard {
  id: string;
  /** The title the person gave, else how their own text starts, else null (a library quote: the page says so). */
  title: string | null;
  quoteId: string | null;
  collectionId: string | null;
  updatedAt: Date;
  hasThumbnail: boolean;
  isPublic: boolean;
}

/** `collection`: "all", "none" (not in any collection) or a collection id. */
export async function listCreations(
  db: Db,
  userId: string,
  { collection, page, pageSize }: { collection: "all" | "none" | string; page: number; pageSize: number },
): Promise<{ items: CreationCard[]; total: number }> {
  const params: unknown[] = [userId];
  let filter = "";
  if (collection === "none") filter = "AND collection_id IS NULL";
  else if (collection !== "all") {
    if (!isRowId(collection)) return { items: [], total: 0 };
    params.push(collection);
    filter = "AND collection_id = $2";
  }
  const [rows, count] = await Promise.all([
    db.query<{ id: string; title: string | null; design: unknown; collection_id: string | null; updated_at: Date; has_thumbnail: boolean; is_public: boolean }>(
      `SELECT id, title, design, collection_id, updated_at, (thumbnail IS NOT NULL) AS has_thumbnail, (public_slug IS NOT NULL) AS is_public
       FROM creations WHERE user_id = $1 ${filter}
       ORDER BY updated_at DESC, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, pageSize, (page - 1) * pageSize],
    ),
    db.query<{ total: string }>(`SELECT count(*) AS total FROM creations WHERE user_id = $1 ${filter}`, params),
  ]);
  const items = rows.rows.flatMap((row): CreationCard[] => {
    const design = parseDesign(row.design);
    if (design === null) return [];
    return [
      {
        id: row.id,
        title: row.title ?? defaultTitle(design),
        quoteId: design.quoteId,
        collectionId: row.collection_id,
        updatedAt: row.updated_at,
        hasThumbnail: row.has_thumbnail,
        isPublic: row.is_public,
      },
    ];
  });
  return { items, total: Number(count.rows[0].total) };
}

export async function moveCreation(db: Db, userId: string, id: string, collectionId: string | null): Promise<void> {
  if (!isRowId(id) || (collectionId !== null && !isRowId(collectionId))) throw new AccountError("not_found");
  // The collection must be the person's own: ownership is part of the statement, not a separate check that could be raced.
  const result = await db.query(
    `UPDATE creations SET collection_id = $3, updated_at = now()
     WHERE id = $1 AND user_id = $2 AND ($3::uuid IS NULL OR EXISTS (SELECT 1 FROM collections WHERE id = $3 AND user_id = $2))`,
    [id, userId, collectionId],
  );
  if (result.rowCount === 0) throw new AccountError("not_found");
}

export async function deleteCreation(db: Db, userId: string, id: string): Promise<void> {
  if (!isRowId(id)) throw new AccountError("not_found");
  const result = await db.query("DELETE FROM creations WHERE id = $1 AND user_id = $2", [id, userId]);
  if (result.rowCount === 0) throw new AccountError("not_found");
}

export async function getThumbnail(db: Db, userId: string, id: string): Promise<Buffer | null> {
  if (!isRowId(id)) return null;
  const result = await db.query<{ thumbnail: Buffer | null }>("SELECT thumbnail FROM creations WHERE id = $1 AND user_id = $2", [id, userId]);
  return result.rows[0]?.thumbnail ?? null;
}

// ---------------------------------------------------------------------------------------------
// The public link

const SLUG_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Ten random characters: 3.6 quadrillion links, so one cannot be found by trying others. */
export function newPublicSlug(): string {
  let slug = "";
  while (slug.length < 10) {
    for (const byte of randomBytes(16)) {
      if (byte < 252) slug += SLUG_ALPHABET[byte % SLUG_ALPHABET.length];
      if (slug.length === 10) break;
    }
  }
  return slug;
}

export const PUBLIC_SLUG = /^[a-z0-9]{10}$/;

/**
 * Makes or refreshes the public link of a creation with the PNG the browser drew for it (without
 * any photo from the device). The link keeps its address when the image is refreshed.
 */
export async function publishCreation(db: Db, userId: string, id: string, png: Uint8Array): Promise<{ slug: string }> {
  if (!isRowId(id)) throw new AccountError("not_found");
  const image = await checkPublicImage(png);
  const current = await db.query<{ public_slug: string | null }>("SELECT public_slug FROM creations WHERE id = $1 AND user_id = $2", [id, userId]);
  if (current.rowCount === 0) throw new AccountError("not_found");

  const existing = current.rows[0].public_slug;
  if (existing) {
    // Only while it is still public: a link stopped in the meantime is not brought back by a late refresh.
    const refreshed = await db.query("UPDATE creations SET public_image = $3, published_at = now() WHERE id = $1 AND user_id = $2 AND public_slug = $4", [id, userId, image, existing]);
    if (refreshed.rowCount === 1) return { slug: existing };
  }
  // A new link: what a person may have public at once is limited, so pictures cannot be stored here without end.
  const shared = await db.query<{ total: string }>("SELECT count(*) AS total FROM creations WHERE user_id = $1 AND public_slug IS NOT NULL", [userId]);
  if (Number(shared.rows[0].total) >= MAX_PUBLIC_LINKS) throw new AccountError("limit_public", MAX_PUBLIC_LINKS);
  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = newPublicSlug();
    try {
      await db.query("UPDATE creations SET public_slug = $3, public_image = $4, published_at = now() WHERE id = $1 AND user_id = $2", [id, userId, slug, image]);
      return { slug };
    } catch (error) {
      if (constraint(error).code !== "23505") throw error;
    }
  }
  throw new Error("Could not find a free public address.");
}

export async function unpublishCreation(db: Db, userId: string, id: string): Promise<void> {
  if (!isRowId(id)) throw new AccountError("not_found");
  const result = await db.query("UPDATE creations SET public_slug = NULL, public_image = NULL, published_at = NULL WHERE id = $1 AND user_id = $2", [id, userId]);
  if (result.rowCount === 0) throw new AccountError("not_found");
}

export interface PublicCreation {
  slug: string;
  title: string | null;
  design: CreationDesign;
  publishedAt: Date;
}

/** What a public page shows. Nothing about who made it: the person's name and address stay private. */
export async function getPublicCreation(db: Db, slug: string): Promise<PublicCreation | null> {
  if (!PUBLIC_SLUG.test(slug)) return null;
  const result = await db.query<{ title: string | null; design: unknown; published_at: Date }>(
    `SELECT c.title, c.design, c.published_at FROM creations c JOIN users u ON u.id = c.user_id
     WHERE c.public_slug = $1 AND u.disabled_at IS NULL`,
    [slug],
  );
  const row = result.rows[0];
  const design = row ? parseDesign(row.design) : null;
  return row && design ? { slug, title: row.title, design, publishedAt: row.published_at } : null;
}

export async function getPublicImage(db: Db, slug: string): Promise<{ image: Buffer; publishedAt: Date } | null> {
  if (!PUBLIC_SLUG.test(slug)) return null;
  const result = await db.query<{ public_image: Buffer; published_at: Date }>(
    `SELECT c.public_image, c.published_at FROM creations c JOIN users u ON u.id = c.user_id
     WHERE c.public_slug = $1 AND u.disabled_at IS NULL`,
    [slug],
  );
  const row = result.rows[0];
  return row ? { image: row.public_image, publishedAt: row.published_at } : null;
}

// ---------------------------------------------------------------------------------------------
// For the back office

export interface PublicListing {
  id: string;
  slug: string;
  title: string | null;
  ownerEmail: string;
  publishedAt: Date;
}

export async function listPublicCreations(db: Db, { page, pageSize }: { page: number; pageSize: number }): Promise<{ items: PublicListing[]; total: number }> {
  const [rows, count] = await Promise.all([
    db.query<{ id: string; public_slug: string; title: string | null; email: string; published_at: Date }>(
      `SELECT c.id, c.public_slug, c.title, u.email, c.published_at FROM creations c JOIN users u ON u.id = c.user_id
       WHERE c.public_slug IS NOT NULL ORDER BY c.published_at DESC LIMIT $1 OFFSET $2`,
      [pageSize, (page - 1) * pageSize],
    ),
    db.query<{ total: string }>("SELECT count(*) AS total FROM creations WHERE public_slug IS NOT NULL"),
  ]);
  return {
    items: rows.rows.map((row) => ({ id: row.id, slug: row.public_slug, title: row.title, ownerEmail: row.email, publishedAt: row.published_at })),
    total: Number(count.rows[0].total),
  };
}

/** Takes a public link down whoever made it. Returns whether there was one. */
export async function takeDownPublicCreation(db: Db, id: string): Promise<boolean> {
  if (!isRowId(id)) return false;
  const result = await db.query("UPDATE creations SET public_slug = NULL, public_image = NULL, published_at = NULL WHERE id = $1 AND public_slug IS NOT NULL", [id]);
  return (result.rowCount ?? 0) > 0;
}
