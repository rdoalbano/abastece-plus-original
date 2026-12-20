-- Existing users remain active. Policies and administrative events never contain credentials.
CREATE TABLE account_moderation (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('active','warned','suspended','banned')),
  reason TEXT NOT NULL CHECK(length(reason)<=500),
  suspended_until BIGINT,
  updated_at BIGINT NOT NULL,
  CHECK((status='suspended' AND suspended_until IS NOT NULL) OR (status<>'suspended' AND suspended_until IS NULL))
);
CREATE INDEX account_moderation_status ON account_moderation(status,suspended_until);
CREATE TABLE moderation_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK(action IN ('warn','suspend','ban','restore')),
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500),
  suspended_until BIGINT,
  created_at BIGINT NOT NULL,
  CHECK((action='suspend' AND suspended_until IS NOT NULL) OR (action<>'suspend' AND suspended_until IS NULL))
);
CREATE INDEX moderation_events_user_date ON moderation_events(user_id,created_at DESC,id DESC);
-- Deletion removes the account and its linked history. Only a minimal operational receipt
-- remains (internal UUID, operator, reason, date); no username or contact is retained here.
CREATE TABLE moderation_deletions (
  id TEXT PRIMARY KEY,
  target_id TEXT NOT NULL,
  actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  reason TEXT NOT NULL CHECK(length(reason) BETWEEN 5 AND 500),
  created_at BIGINT NOT NULL
);
CREATE INDEX moderation_deletions_date ON moderation_deletions(created_at DESC,id DESC);
