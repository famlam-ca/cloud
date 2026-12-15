ALTER TABLE "operating_system_release" DROP CONSTRAINT "os_release_category_fk";
--> statement-breakpoint
DROP INDEX "os_release_category_idx";--> statement-breakpoint
ALTER TABLE "operating_system_category" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "operating_system_release" ALTER COLUMN "family_id" SET NOT NULL;--> statement-breakpoint
CREATE INDEX "os_release_family_idx" ON "operating_system_release" USING btree ("family_id");--> statement-breakpoint
ALTER TABLE "operating_system_release" DROP COLUMN "category_id";--> statement-breakpoint
ALTER TABLE "operating_system_category" ADD CONSTRAINT "operating_system_category_slug_unique" UNIQUE("slug");--> statement-breakpoint
ALTER TABLE "operating_system_release" ADD CONSTRAINT "os_release_family_id_version_uniq" UNIQUE("family_id","version");