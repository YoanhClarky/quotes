-- Reviews of the site: a signed-in visitor gives stars and, if they want, a comment. It reaches the
-- back office first and is private: nothing of it is shown anywhere until an administrator publishes
-- it, and only then on the home page. One review per person (they can change or delete it).
--
-- `author_name` is the name the person had when they sent it: that is what would be shown, so a later
-- change of name does not change a published review. `locale` is the language of the page it was
-- written on, used to show reviews in the visitor's language first.
--
-- status: pending (waiting for a decision), published (on the home page), hidden (an administrator
-- chose not to show it). The person is never told which of pending and hidden it is.

CREATE TABLE IF NOT EXISTS reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text CHECK (comment IS NULL OR length(btrim(comment)) BETWEEN 1 AND 2400),
  author_name text NOT NULL CHECK (length(btrim(author_name)) BETWEEN 1 AND 60),
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'fr', 'es', 'pt', 'de', 'it', 'ar', 'zh')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'hidden')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  -- Only what has words can be shown, and what is published has the date it was.
  CHECK (status <> 'published' OR (comment IS NOT NULL AND published_at IS NOT NULL)),
  CHECK (status = 'published' OR published_at IS NULL)
);

CREATE INDEX IF NOT EXISTS reviews_status_idx ON reviews (status, published_at DESC);
CREATE INDEX IF NOT EXISTS reviews_created_idx ON reviews (created_at DESC);
