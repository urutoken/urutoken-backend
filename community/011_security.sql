BEGIN;
CREATE INDEX community_auth_limits_expiry_idx ON community_auth_limits(expires_at);
CREATE INDEX community_proofs_expiry_idx ON community_member_proofs(expires_at);
COMMIT;
