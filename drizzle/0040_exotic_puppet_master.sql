ALTER TYPE "public"."activity_reference_type" ADD VALUE 'organization';
--> statement-breakpoint
ALTER TYPE "public"."activity_reference_type" ADD VALUE 'platform';
--> statement-breakpoint
CREATE TABLE "platform_setting" (
    "key" text PRIMARY KEY NOT NULL,
    "updated_at" timestamp DEFAULT now() NOT NULL,
    "updated_by" text,
    "value" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "platform_setting" ADD CONSTRAINT "platform_setting_updated_by_user_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;