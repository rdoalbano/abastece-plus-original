-- Existing accounts and reports are preserved; no account is promoted automatically.
CREATE TABLE admin_users (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE feedback_reports
  ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewing','resolved')),
  ADD COLUMN priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('low','normal','high')),
  ADD COLUMN admin_note TEXT NOT NULL DEFAULT '' CHECK(length(admin_note)<=4000),
  ADD COLUMN reviewed_at TIMESTAMPTZ;
CREATE INDEX feedback_reports_status_date ON feedback_reports(status,created_at DESC,id DESC);
CREATE INDEX station_reports_admin_date ON station_price_reports(updated_at DESC,id DESC);
