BEGIN;
CREATE TABLE community_member_proofs (
 member_id uuid PRIMARY KEY REFERENCES community_members(id) ON DELETE CASCADE,
 token_hash text UNIQUE NOT NULL CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 expires_at timestamptz NOT NULL
);
COMMIT;
