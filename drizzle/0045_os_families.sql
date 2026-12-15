CREATE TABLE "operating_system_family" (
	"category_id" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"icon" text,
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "operating_system_family_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "operating_system_release" ADD COLUMN "family_id" text;--> statement-breakpoint
ALTER TABLE "operating_system_family" ADD CONSTRAINT "os_family_category_fk" FOREIGN KEY ("category_id") REFERENCES "public"."operating_system_category"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "os_family_category_idx" ON "operating_system_family" USING btree ("category_id");--> statement-breakpoint
ALTER TABLE "operating_system_release" ADD CONSTRAINT "os_release_family_fk" FOREIGN KEY ("family_id") REFERENCES "public"."operating_system_family"("id") ON DELETE restrict ON UPDATE no action;