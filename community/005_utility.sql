BEGIN;
CREATE TABLE community_utility_events (
 member_id uuid NOT NULL REFERENCES community_members(id) ON DELETE CASCADE,
 service text NOT NULL CHECK(service IN ('kunju','maths')),
 event_type text NOT NULL CHECK(event_type='outbound_launch'),
 event_date date NOT NULL DEFAULT ((now() AT TIME ZONE 'UTC')::date),
 PRIMARY KEY(member_id,service,event_type,event_date)
);
COMMIT;
