BEGIN;
ALTER TABLE community_sessions ADD COLUMN last_seen_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE community_sessions ADD COLUMN admin_mfa_verified boolean NOT NULL DEFAULT false;
CREATE TABLE community_admin_mfa (
 member_id uuid PRIMARY KEY REFERENCES community_members(id) ON DELETE CASCADE,
 encrypted_secret text NOT NULL,
 last_counter bigint NOT NULL DEFAULT -1
);
COMMIT;
