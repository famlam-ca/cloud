CREATE TABLE "access_role" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by_user_id" text,
	"description" text,
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"organization_id" text NOT NULL,
	"permissions" jsonb NOT NULL,
	"system_key" text,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "access_role" ADD CONSTRAINT "access_role_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_role" ADD CONSTRAINT "access_role_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_role_organizationId_idx" ON "access_role" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "access_role_system_unique_idx" ON "access_role" USING btree ("organization_id","system_key") WHERE "access_role"."system_key" is not null;