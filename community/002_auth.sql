BEGIN;
CREATE TABLE community_auth_tokens (
 token_hash text PRIMARY KEY,
 member_id uuid NOT NULL REFERENCES community_members(id) ON DELETE CASCADE,
 purpose text NOT NULL CHECK (purpose IN ('verify','reset')),
 expires_at timestamptz NOT NULL,
 UNIQUE(member_id,purpose)
);
CREATE TABLE community_auth_limits (
 key text PRIMARY KEY,
 hits integer NOT NULL,
 expires_at timestamptz NOT NULL
);
COMMIT;
