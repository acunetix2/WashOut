-- Better Auth owns users, sessions, passwords and email codes. Column names stay in our own style.
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;
ALTER TABLE users
  ADD COLUMN phone_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN name text NOT NULL DEFAULT '',
  -- Better Auth needs an email for everyone. Phone-only accounts get a placeholder that can never receive mail.
  ADD COLUMN email text NOT NULL UNIQUE DEFAULT gen_random_uuid()::text || '@phone.washout.invalid' CHECK (email = lower(email)),
  ADD COLUMN email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN image text,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE users SET phone_verified = true;
UPDATE users u SET name = p.full_name FROM customer_profiles p WHERE p.user_id = u.id;

CREATE TABLE auth_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip_address text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON auth_sessions (user_id);
CREATE TABLE auth_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  account_id text NOT NULL,
  provider_id text NOT NULL,
  password text,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider_id, account_id)
);
CREATE INDEX ON auth_accounts (user_id);
CREATE TABLE auth_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  identifier text NOT NULL,
  value text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON auth_verifications (identifier);

-- Refresh tokens now belong to a Better Auth session, so ending the session ends them too.
-- Older sign-ins have no such session: those phones sign in once more.
DELETE FROM refresh_tokens;
ALTER TABLE refresh_tokens RENAME COLUMN family_id TO session_id;
ALTER TABLE refresh_tokens DROP COLUMN revoked_at,
  ADD FOREIGN KEY (session_id) REFERENCES auth_sessions(id) ON DELETE CASCADE;
