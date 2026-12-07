CREATE TYPE "public"."backup_status" AS ENUM('running', 'completed', 'failed');--> statement-breakpoint
ALTER TABLE "instance" ADD COLUMN "backup_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "instance" ADD COLUMN "backup_last_error" text;--> statement-breakpoint
ALTER TABLE "instance" ADD COLUMN "backup_last_run_at" timestamp;--> statement-breakpoint
ALTER TABLE "instance" ADD COLUMN "backup_last_status" "backup_status";--> statement-breakpoint
UPDATE "access_role" SET "permissions" = "permissions" || '["instance:backup"]'::jsonb WHERE "system_key" = 'instance-owner' AND NOT ("permissions" ? 'instance:backup');