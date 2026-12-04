-- What admins did, and to whom (#297). Names are copied at write time, so an
-- entry about a deleted user still reads. No foreign keys for the same reason.
-- Never holds a password or token.
CREATE TABLE IF NOT EXISTS admin_audit (
	id TEXT PRIMARY KEY,
	actor_id TEXT NOT NULL,
	actor_email TEXT NOT NULL,
	action TEXT NOT NULL,
	target_id TEXT,
	target_label TEXT,
	detail TEXT,
	created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Newest-first paging and the trim of rows past the retention window.
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit (created_at);
