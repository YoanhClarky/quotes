-- What people do with the visual creator, one row each time: a visual is saved to an account (a new
-- creation, not an edit) or downloaded. It feeds the back office: a notification for each, and the
-- statistics by period (/admin/activity).
--
-- Nothing in a row says who: no user id, no address, no browser, no text, no image. Only what is needed
-- to count and to describe: when, which kind, and the settings of the visual (format, background, typeface,
-- library quote or own text, language of the page, whether the person had an account). That is why it
-- can be kept without asking anyone: it is a count, not a record of a person.

CREATE TABLE IF NOT EXISTS visual_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('save', 'download')),
  format text NOT NULL CHECK (format ~ '^[a-z]{3,12}$'),
  background text NOT NULL CHECK (background ~ '^[a-z]{3,12}$'),
  font text NOT NULL CHECK (font ~ '^[a-z]{3,12}$'),
  text_source text NOT NULL CHECK (text_source IN ('library', 'own')),
  locale text NOT NULL CHECK (locale IN ('en', 'fr', 'es', 'pt', 'de', 'it', 'ar', 'zh')),
  signed_in boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS visual_events_at_idx ON visual_events (at DESC);
CREATE INDEX IF NOT EXISTS visual_events_kind_at_idx ON visual_events (kind, at DESC);

-- How far each administrator has read the notifications: the number of events with a larger id is what is new for them.
ALTER TABLE admin_users ADD COLUMN IF NOT EXISTS events_seen_id bigint NOT NULL DEFAULT 0;
