CREATE TABLE "instance_security_group" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"instance_id" text NOT NULL,
	"organization_id" text NOT NULL,
	"security_group_id" text NOT NULL,
	CONSTRAINT "instance_security_group_instance_id_security_group_id_pk" PRIMARY KEY("instance_id","security_group_id")
);
--> statement-breakpoint
CREATE TABLE "security_group_rule" (
	"action" "firewall_rule_action" NOT NULL,
	"comment" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"id" text PRIMARY KEY NOT NULL,
	"port_range" text,
	"priority" integer NOT NULL,
	"protocol" "firewall_rule_protocol" NOT NULL,
	"source_cidr" text,
	"source_type" "firewall_rule_source_type" NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"security_group_id" text NOT NULL,
	CONSTRAINT "source_cidr_matches_source_type" CHECK (("security_group_rule"."source_type" = 'cidr' AND "security_group_rule"."source_cidr" IS NOT NULL) OR ("security_group_rule"."source_type" != 'cidr' AND "security_group_rule"."source_cidr" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "security_group" (
	"created_at" timestamp DEFAULT now() NOT NULL,
	"description" text,
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"organization_id" text NOT NULL,
	"pve_name" text NOT NULL,
	"synced_at" timestamp,
	"sync_error" text,
	"sync_status" "firewall_sync_status" DEFAULT 'pending' NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "security_group_id_organizationId_unique" UNIQUE("id","organization_id")
);
--> statement-breakpoint
ALTER TABLE "instance_security_group" ADD CONSTRAINT "instance_security_group_instance_fk" FOREIGN KEY ("instance_id","organization_id") REFERENCES "public"."instance"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instance_security_group" ADD CONSTRAINT "instance_security_group_security_group_fk" FOREIGN KEY ("security_group_id","organization_id") REFERENCES "public"."security_group"("id","organization_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_group_rule" ADD CONSTRAINT "security_group_rule_security_group_id_security_group_id_fk" FOREIGN KEY ("security_group_id") REFERENCES "public"."security_group"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "security_group" ADD CONSTRAINT "security_group_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "instance_security_group_securityGroupId_idx" ON "instance_security_group" USING btree ("security_group_id");--> statement-breakpoint
CREATE INDEX "security_group_rule_securityGroupId_idx" ON "security_group_rule" USING btree ("security_group_id");--> statement-breakpoint
CREATE UNIQUE INDEX "security_group_rule_securityGroupId_priority_idx" ON "security_group_rule" USING btree ("security_group_id","priority");--> statement-breakpoint
CREATE INDEX "security_group_organizationId_idx" ON "security_group" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "security_group_pveName_idx" ON "security_group" USING btree ("pve_name");--> statement-breakpoint
CREATE UNIQUE INDEX "security_group_name_idx" ON "security_group" USING btree ("organization_id","name");