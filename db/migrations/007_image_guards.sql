-- A second lock on the pictures visitors send, under the one in the code (lib/account/image-safety.ts).
-- The code rebuilds every image before it is stored; these constraints make sure that nothing can
-- store anything else in these columns, whichever way a future change writes to them: a thumbnail
-- is a JPEG of at most 80 KB, a public image is a PNG of at most 2 MB.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creations_thumbnail_is_small_jpeg' AND conrelid = 'creations'::regclass) THEN
    ALTER TABLE creations ADD CONSTRAINT creations_thumbnail_is_small_jpeg
      CHECK (thumbnail IS NULL OR (octet_length(thumbnail) BETWEEN 4 AND 81920 AND substring(thumbnail FROM 1 FOR 2) = '\xffd8'::bytea));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'creations_public_image_is_png' AND conrelid = 'creations'::regclass) THEN
    ALTER TABLE creations ADD CONSTRAINT creations_public_image_is_png
      CHECK (public_image IS NULL OR (octet_length(public_image) BETWEEN 8 AND 2000000 AND substring(public_image FROM 1 FOR 8) = '\x89504e470d0a1a0a'::bytea));
  END IF;
END
$$;
