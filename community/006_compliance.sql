BEGIN;
CREATE TABLE community_compliance (
 member_id uuid PRIMARY KEY REFERENCES community_members(id) ON DELETE CASCADE,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','rejected','withdrawn')),
 updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE community_compliance_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor_id uuid NOT NULL REFERENCES community_members(id),
 member_id uuid NOT NULL REFERENCES community_members(id),
 action text NOT NULL CHECK(action IN ('request','withdraw','reject','reopen')),
 created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
