-- TripSphere PostgreSQL first-boot initialisation.
-- Runs once, only when the pgdata volume is empty (docker-entrypoint-initdb.d).
-- If the volume already exists, run these manually or via a Prisma migration.

-- btree_gist lets an exclusion constraint mix equality (room_type_id) with a
-- range overlap check (stay dates), which is how double-booking of the same
-- room type for overlapping nights is prevented at the database layer, e.g.:
--   EXCLUDE USING gist (
--     room_type_id WITH =,
--     daterange(check_in, check_out, '[)') WITH &&
--   ) WHERE (status IN ('HELD', 'CONFIRMED'))
-- Half-open [checkIn, checkOut) matches CONTRACT.md night semantics, so a
-- checkout morning and the next guest's check-in afternoon never conflict.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- pgcrypto: gen_random_uuid() for ids where the app does not mint them.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Helpful for case-insensitive destination/property name search (ILIKE).
CREATE EXTENSION IF NOT EXISTS pg_trgm;
