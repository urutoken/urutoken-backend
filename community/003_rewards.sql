BEGIN;
CREATE TABLE community_reward_config (
 key text PRIMARY KEY CHECK(key IN ('daily','streak','daily_challenge','weekly_challenge','referral')),
 points integer NOT NULL CHECK(points BETWEEN 0 AND 1000),
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO community_reward_config(key,points) VALUES ('daily',50),('streak',100),('daily_challenge',20),('weekly_challenge',100),('referral',100);
CREATE TABLE community_reward_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 admin_id uuid NOT NULL REFERENCES community_members(id),
 key text NOT NULL, old_points integer NOT NULL,new_points integer NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX community_points_history_idx ON community_points(member_id,id DESC);
CREATE INDEX community_referrals_referrer_idx ON community_referrals(referrer_id);
COMMIT;
