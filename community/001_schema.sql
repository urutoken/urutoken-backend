-- Staging only. Apply after review; no changes to legacy purchase tables.
BEGIN;
CREATE TABLE IF NOT EXISTS community_members (
 id uuid PRIMARY KEY,
 email text NOT NULL UNIQUE,
 password_hash text NOT NULL,
 display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
 created_at timestamptz NOT NULL DEFAULT now(),
 email_verified_at timestamptz,
 role text NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin')),
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended')),
 CHECK (email = lower(email))
);
CREATE TABLE IF NOT EXISTS community_sessions (
 token_hash text PRIMARY KEY,
 member_id uuid NOT NULL REFERENCES community_members(id) ON DELETE CASCADE,
 expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS community_session_expiry ON community_sessions(expires_at);
CREATE TABLE IF NOT EXISTS community_points (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 member_id uuid NOT NULL REFERENCES community_members(id) ON DELETE CASCADE,
 event_key text NOT NULL,
 points integer NOT NULL CHECK (points BETWEEN 1 AND 1000),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(member_id,event_key)
);
CREATE TABLE IF NOT EXISTS community_referrals (
 referred_id uuid PRIMARY KEY REFERENCES community_members(id),
 referrer_id uuid NOT NULL REFERENCES community_members(id),
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(referred_id <> referrer_id)
);
COMMIT;
