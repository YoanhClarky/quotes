-- Visitor accounts: people who sign up to save what they create in the visual creator, sort it into
-- collections of their own, and share it. Not the administrators (those are in 005, apart on purpose:
-- a different door, different rules, never mixed).

CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(email) AND length(email) BETWEEN 3 AND 254),
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 60),
  -- scrypt$log2(N)$r$p$salt$hash, see lib/admin/password.ts. Never the password itself.
  password_hash text NOT NULL,
  -- The language of the e-mails sent to this person.
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'fr', 'es', 'pt', 'de', 'it', 'ar', 'zh')),
  -- NULL until the code sent to this address has been typed in.
  email_verified_at timestamptz,
  failed_logins integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  disabled_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- A session is a random 256-bit token in a cookie; only its SHA-256 is stored.
CREATE TABLE IF NOT EXISTS user_sessions (
  token_hash char(64) PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS user_sessions_expiry_idx ON user_sessions (expires_at);

-- The 6-digit codes sent by e-mail (confirm an address, reset a password). Stored as an HMAC with a
-- key only the server has, so a copy of this table does not give the codes away.
CREATE TABLE IF NOT EXISTS user_codes (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('email_verification', 'password_reset')),
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz
);

CREATE INDEX IF NOT EXISTS user_codes_lookup_idx ON user_codes (user_id, purpose, created_at DESC);

-- A person's own categories for their creations.
CREATE TABLE IF NOT EXISTS collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS collections_user_name_idx ON collections (user_id, lower(name));

-- A saved creation: the settings of the creator (`design`, validated by lib/account/design.ts), not
-- the picture. The picture is drawn again from the settings, so a photo chosen as a background is
-- never stored. `thumbnail` is a small JPEG of the creation for the gallery. `public_*` exist only
-- while the person has chosen to share a public link.
CREATE TABLE IF NOT EXISTS creations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  collection_id uuid REFERENCES collections(id) ON DELETE SET NULL,
  title text CHECK (title IS NULL OR length(btrim(title)) BETWEEN 1 AND 80),
  design jsonb NOT NULL,
  thumbnail bytea,
  public_slug text UNIQUE CHECK (public_slug ~ '^[a-z0-9]{10}$'),
  public_image bytea,
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((public_slug IS NULL) = (public_image IS NULL))
);

CREATE INDEX IF NOT EXISTS creations_user_idx ON creations (user_id, updated_at DESC);
CREATE INDEX IF NOT EXISTS creations_collection_idx ON creations (collection_id);
CREATE INDEX IF NOT EXISTS creations_public_idx ON creations (published_at DESC) WHERE public_slug IS NOT NULL;
