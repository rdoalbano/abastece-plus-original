-- Recovery methods are separate from users so existing accounts and admin permissions are preserved.
CREATE TABLE recovery_contacts (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  channel TEXT NOT NULL CHECK(channel IN ('email','sms')),
  destination TEXT NOT NULL CHECK(length(destination) BETWEEN 5 AND 254),
  verified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,channel),
  UNIQUE(channel,destination)
);
CREATE TABLE recovery_challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')),
  channel TEXT NOT NULL CHECK(channel IN ('email','sms')),
  destination TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  session_hash TEXT,
  expires_at BIGINT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 5),
  CHECK((purpose='verify' AND session_hash IS NOT NULL) OR (purpose='reset' AND session_hash IS NULL))
);
CREATE INDEX recovery_challenges_user ON recovery_challenges(user_id,purpose,channel);
CREATE INDEX recovery_challenges_expiry ON recovery_challenges(expires_at);
-- Durable quotas contain keyed digests instead of identifiable contact information.
CREATE TABLE recovery_limits (
  bucket TEXT PRIMARY KEY,
  count INTEGER NOT NULL CHECK(count>0),
  expires_at BIGINT NOT NULL
);
CREATE INDEX recovery_limits_expiry ON recovery_limits(expires_at);
