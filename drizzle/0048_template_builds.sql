CREATE TYPE "public"."template_build_stage" AS ENUM('verifying', 'downloading', 'creating', 'converting', 'switching', 'cleaning');--> statement-breakpoint
CREATE TYPE "public"."template_build_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TABLE "template_build" (
	"activate" boolean DEFAULT true NOT NULL,
	"checksum" text,
	"checksum_algorithm" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"delete_previous" boolean DEFAULT true NOT NULL,
	"disk_storage" text NOT NULL,
	"error" text,
	"finished_at" timestamp,
	"id" text PRIMARY KEY NOT NULL,
	"image_url" text NOT NULL,
	"import_storage" text NOT NULL,
	"import_volume" text,
	"operating_system_id" text NOT NULL,
	"previous_vmid" integer,
	"stage" "template_build_stage",
	"started_at" timestamp,
	"started_by" text,
	"status" "template_build_status" DEFAULT 'queued' NOT NULL,
	"target_vmid" integer NOT NULL,
	"vm_created_at" timestamp,
	"warning" text
);
--> statement-breakpoint
ALTER TABLE "operating_system" ADD COLUMN "image_url" text;--> statement-breakpoint
ALTER TABLE "template_build" ADD CONSTRAINT "template_build_operating_system_id_operating_system_id_fk" FOREIGN KEY ("operating_system_id") REFERENCES "public"."operating_system"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template_build" ADD CONSTRAINT "template_build_started_by_user_id_fk" FOREIGN KEY ("started_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "template_build_os_created_idx" ON "template_build" USING btree ("operating_system_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "template_build_active_os_uniq" ON "template_build" USING btree ("operating_system_id") WHERE "template_build"."status" in ('queued', 'running');--> statement-breakpoint
CREATE UNIQUE INDEX "template_build_active_vmid_uniq" ON "template_build" USING btree ("target_vmid") WHERE "template_build"."status" in ('queued', 'running');