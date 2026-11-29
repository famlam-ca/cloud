CREATE TABLE "access_binding" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by_user_id" text,
	"id" text PRIMARY KEY NOT NULL,
	"instance_id" text,
	"member_id" text NOT NULL,
	"role" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "access_override" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"created_by_user_id" text,
	"effect" text NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"instance_id" text,
	"member_id" text NOT NULL,
	"permission" text NOT NULL,
	"reason" text,
	CONSTRAINT "access_override_effect_check" CHECK ("access_override"."effect" in ('allow', 'deny'))
);
--> statement-breakpoint
ALTER TABLE "access_binding" ADD CONSTRAINT "access_binding_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_binding" ADD CONSTRAINT "access_binding_instance_id_instance_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."instance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_binding" ADD CONSTRAINT "access_binding_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_override" ADD CONSTRAINT "access_override_created_by_user_id_user_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_override" ADD CONSTRAINT "access_override_instance_id_instance_id_fk" FOREIGN KEY ("instance_id") REFERENCES "public"."instance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "access_override" ADD CONSTRAINT "access_override_member_id_member_id_fk" FOREIGN KEY ("member_id") REFERENCES "public"."member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "access_binding_instanceId_idx" ON "access_binding" USING btree ("instance_id");--> statement-breakpoint
CREATE INDEX "access_binding_memberId_idx" ON "access_binding" USING btree ("member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "access_binding_instance_unique_idx" ON "access_binding" USING btree ("member_id","role","instance_id") WHERE "access_binding"."instance_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "access_binding_org_unique_idx" ON "access_binding" USING btree ("member_id","role") WHERE "access_binding"."instance_id" is null;--> statement-breakpoint
CREATE INDEX "access_override_instanceId_idx" ON "access_override" USING btree ("instance_id");--> statement-breakpoint
CREATE INDEX "access_override_memberId_idx" ON "access_override" USING btree ("member_id");--> statement-breakpoint
CREATE UNIQUE INDEX "access_override_instance_unique_idx" ON "access_override" USING btree ("member_id","permission","instance_id") WHERE "access_override"."instance_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "access_override_org_unique_idx" ON "access_override" USING btree ("member_id","permission") WHERE "access_override"."instance_id" is null;