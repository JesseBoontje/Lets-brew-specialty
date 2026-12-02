CREATE TABLE IF NOT EXISTS auth_identities (
  provider TEXT NOT NULL CHECK (provider IN ('email','google','apple')),
  subject TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (provider, subject),
  UNIQUE (provider, user_id)
);

CREATE TABLE IF NOT EXISTS auth_requests (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL CHECK (provider IN ('email','google','apple')),
  expires_at INTEGER NOT NULL,
  secret_hash TEXT NOT NULL,
  subject TEXT,
  verifier TEXT,
  nonce TEXT,
  session_hash TEXT REFERENCES sessions(token_hash) ON DELETE CASCADE,
  create_account INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS auth_requests_expiry ON auth_requests(expires_at);
CREATE UNIQUE INDEX IF NOT EXISTS auth_email_subject ON auth_requests(subject) WHERE provider='email';
