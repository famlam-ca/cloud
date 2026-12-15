-- OS families move from the "operating_system_family" enum into a table of the
-- same name. Postgres gives every table a row type named after it, so the enum
-- has to be dropped before that table can be created. Keep each release's
-- family here until 0046 has created the families; 0046 drops this table.
-- Hand-written: drizzle-kit cannot move data.
CREATE TABLE "_os_release_family_backfill" AS
SELECT
	r."id" AS "release_id",
	r."family"::text AS "family",
	r."category_id" AS "category_id"
FROM "operating_system_release" r;
