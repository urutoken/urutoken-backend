BEGIN;
CREATE TABLE IF NOT EXISTS community_wallet_challenges (
 member_id uuid PRIMARY KEY REFERENCES community_members(id) ON DELETE CASCADE,
 session_hash text NOT NULL REFERENCES community_sessions(token_hash) ON DELETE CASCADE,
 wallet text NOT NULL CHECK(wallet ~ '^0x[0-9a-f]{40}$'),
 nonce text NOT NULL UNIQUE CHECK(nonce ~ '^[0-9a-f]{64}$'),
 message text NOT NULL,
 expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS community_wallet_links (
 member_id uuid PRIMARY KEY REFERENCES community_members(id) ON DELETE CASCADE,
 wallet text NOT NULL UNIQUE CHECK(wallet ~ '^0x[0-9a-f]{40}$'),
 verified_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
