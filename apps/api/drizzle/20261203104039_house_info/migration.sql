CREATE TABLE "household_departure" (
	"id" text PRIMARY KEY,
	"household_id" text NOT NULL,
	"name" text NOT NULL,
	"left_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "house_info_entry" (
	"id" text PRIMARY KEY,
	"household_id" text NOT NULL,
	"kind" text NOT NULL,
	"sealed_fields" text NOT NULL,
	"sensitive" boolean DEFAULT false NOT NULL,
	"updated_by" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "household_departure_householdId_idx" ON "household_departure" ("household_id");--> statement-breakpoint
CREATE INDEX "house_info_entry_householdId_idx" ON "house_info_entry" ("household_id");--> statement-breakpoint
ALTER TABLE "household_departure" ADD CONSTRAINT "household_departure_household_id_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "household"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "house_info_entry" ADD CONSTRAINT "house_info_entry_household_id_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "household"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "house_info_entry" ADD CONSTRAINT "house_info_entry_updated_by_user_id_fkey" FOREIGN KEY ("updated_by") REFERENCES "user"("id") ON DELETE SET NULL;