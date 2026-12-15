CREATE TABLE "catalog_image" (
	"content_type" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"data" "bytea" NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"sha256" text NOT NULL,
	"size" integer NOT NULL,
	CONSTRAINT "catalog_image_sha256_unique" UNIQUE("sha256")
);
--> statement-breakpoint
ALTER TABLE "operating_system_release" DROP CONSTRAINT "os_release_family_version_uniq";--> statement-breakpoint
DROP INDEX "os_release_family_version_idx";--> statement-breakpoint
ALTER TABLE "operating_system_category" ALTER COLUMN "name" SET DATA TYPE text;--> statement-breakpoint
ALTER TABLE "operating_system_category" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "operating_system_category" ADD COLUMN "slug" text;--> statement-breakpoint
ALTER TABLE "resource_plan" ADD COLUMN "icon" text;--> statement-breakpoint
ALTER TABLE "operating_system_release" DROP COLUMN "family";--> statement-breakpoint
DROP TYPE "public"."operating_system_category_name";--> statement-breakpoint
DROP TYPE "public"."operating_system_family";