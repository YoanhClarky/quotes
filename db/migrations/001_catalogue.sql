CREATE TABLE IF NOT EXISTS themes (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 60 AND slug NOT IN ('constructor', 'prototype')),
  name jsonb NOT NULL CHECK (name ? 'en'),
  description jsonb NOT NULL CHECK (description ? 'en'),
  category text NOT NULL DEFAULT 'general',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS authors (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length(slug) <= 60 AND slug NOT IN ('constructor', 'prototype')),
  name jsonb NOT NULL CHECK (name ? 'en'),
  years jsonb NOT NULL CHECK (years ? 'en'),
  description jsonb NOT NULL CHECK (description ? 'en'),
  category text NOT NULL CHECK (category IN ('fiction', 'philosophy', 'science', 'literature', 'history', 'art', 'entertainment', 'music', 'leadership', 'sports')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS quotes (
  id text PRIMARY KEY CHECK (id ~ '^q_[a-z0-9]{10}$'),
  original_text text NOT NULL CHECK (length(btrim(original_text)) BETWEEN 1 AND 10000),
  original_language text NOT NULL CHECK (original_language ~ '^[a-z]{2,3}(-[A-Za-z0-9]+)*$'),
  author_slug text NOT NULL REFERENCES authors(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  theme_slug text NOT NULL REFERENCES themes(slug) ON UPDATE CASCADE ON DELETE RESTRICT,
  translations jsonb NOT NULL DEFAULT '{}'::jsonb,
  source jsonb,
  added_at date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'archived')),
  is_demo boolean NOT NULL DEFAULT false,
  content_hash char(64) NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quotes_publication_idx ON quotes (status, added_at DESC, id);
CREATE INDEX IF NOT EXISTS quotes_author_idx ON quotes (author_slug, status);
CREATE INDEX IF NOT EXISTS quotes_theme_idx ON quotes (theme_slug, status);
