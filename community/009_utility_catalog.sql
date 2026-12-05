BEGIN;
CREATE TABLE community_utility_catalog (
 service text PRIMARY KEY CHECK(service IN ('kunju','maths','radar','retail','marketplace','partners')),
 status text NOT NULL CHECK(status IN ('available','coming_soon','disabled')),
 CHECK(service IN ('kunju','maths') OR status <> 'available')
);
INSERT INTO community_utility_catalog VALUES ('kunju','available'),('maths','available'),('radar','coming_soon'),('retail','coming_soon'),('marketplace','coming_soon'),('partners','coming_soon');
COMMIT;
