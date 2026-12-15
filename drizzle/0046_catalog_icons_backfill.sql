-- Fills the OS family table from the values 0043 saved, gives categories a
-- slug and a display name, and sets the icons the catalog used to hardcode.
-- Hand-written: drizzle-kit cannot move data.

-- Categories: the old enum value becomes the slug, the name gets capitalised.
UPDATE "operating_system_category"
SET
	"slug" = lower(replace("name", ' ', '-')),
	"name" = CASE "name"
		WHEN 'linux' THEN 'Linux'
		WHEN 'windows' THEN 'Windows'
		ELSE initcap("name")
	END,
	"icon" = CASE "name"
		WHEN 'linux' THEN 'logo:linux'
		WHEN 'windows' THEN 'logo:windows'
		ELSE NULL
	END;
--> statement-breakpoint

-- One family per old enum value a release used, in the category of its
-- releases (the first one, should they disagree).
INSERT INTO "operating_system_family" ("id", "slug", "name", "category_id", "icon")
SELECT
	gen_random_uuid()::text,
	replace(b."family", ' ', '-'),
	CASE b."family"
		WHEN 'ubuntu' THEN 'Ubuntu'
		WHEN 'debian' THEN 'Debian'
		WHEN 'fedora' THEN 'Fedora'
		WHEN 'centos' THEN 'CentOS'
		WHEN 'windows' THEN 'Windows'
		WHEN 'windows server' THEN 'Windows Server'
		ELSE initcap(b."family")
	END,
	min(b."category_id"),
	CASE b."family"
		WHEN 'ubuntu' THEN 'logo:ubuntu'
		WHEN 'debian' THEN 'logo:debian'
		WHEN 'fedora' THEN 'logo:fedora'
		WHEN 'centos' THEN 'logo:centos'
		WHEN 'windows' THEN 'logo:windows'
		WHEN 'windows server' THEN 'logo:windows'
		ELSE NULL
	END
FROM "_os_release_family_backfill" b
GROUP BY b."family";
--> statement-breakpoint

UPDATE "operating_system_release" r
SET "family_id" = f."id"
FROM "_os_release_family_backfill" b
JOIN "operating_system_family" f ON f."slug" = replace(b."family", ' ', '-')
WHERE b."release_id" = r."id";
--> statement-breakpoint

DROP TABLE "_os_release_family_backfill";
--> statement-breakpoint

-- Plans used to get a stack icon by slug; give the known ones the new set.
UPDATE "resource_plan"
SET "icon" = CASE "slug"
	WHEN 'micro' THEN 'glyph:feather'
	WHEN 'small' THEN 'glyph:box'
	WHEN 'medium' THEN 'glyph:server'
	WHEN 'large' THEN 'glyph:server-2'
	WHEN 'xlarge' THEN 'glyph:server-bolt'
	WHEN '2xlarge' THEN 'glyph:rocket'
	ELSE NULL
END;
