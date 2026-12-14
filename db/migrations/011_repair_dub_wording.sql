-- Corrects the source line of 14 manga lines of the seventh catalogue file (data/catalogue-quotes.v7.json).
-- Their reference said "anime, English dub, ..." but the Wikiquote pages of JoJo's Bizarre Adventure,
-- Neon Genesis Evangelion and Dragon Ball do not say that the lines come from the English dub, so the
-- reference now says only "anime, ...". The file is corrected; this corrects the rows imported from it.
--
-- Safe to run anywhere, and again: a source is changed only while its reference is still exactly the
-- text the first import wrote (it starts with "anime, English dub, " and ends with the Wikiquote check
-- of that work), so nothing edited since is touched and a database that never had v7 is left as it is.

UPDATE quotes
SET source = jsonb_set(source, '{reference}', to_jsonb(replace(source ->> 'reference', 'anime, English dub, ', 'anime, ')))
WHERE source -> 'title' ->> 'en' IN ('Dragon Ball', 'Neon Genesis Evangelion', 'JoJo''s Bizarre Adventure')
  AND source ->> 'reference' LIKE 'anime, English dub, %(numbering of the Wikiquote page). Checked on https://en.wikiquote.org/wiki/%';
