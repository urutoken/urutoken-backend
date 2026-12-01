BEGIN;
CREATE TABLE community_admin_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 admin_id uuid NOT NULL REFERENCES community_members(id),
 action text NOT NULL,
 target_id uuid REFERENCES community_members(id),
 detail jsonb NOT NULL DEFAULT '{}',
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE community_announcements (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 120),
 body text NOT NULL CHECK(char_length(body) BETWEEN 1 AND 2000),
 author_id uuid NOT NULL REFERENCES community_members(id),
 published_at timestamptz NOT NULL DEFAULT now(),
 archived_at timestamptz
);
CREATE INDEX community_members_created_idx ON community_members(created_at DESC);
CREATE INDEX community_points_created_idx ON community_points(created_at DESC);
CREATE INDEX community_sessions_member_idx ON community_sessions(member_id,expires_at);
COMMIT;
