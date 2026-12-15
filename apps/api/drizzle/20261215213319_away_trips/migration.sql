CREATE TABLE "away_member" (
	"trip_id" text,
	"member_id" text,
	CONSTRAINT "away_member_pkey" PRIMARY KEY("trip_id","member_id")
);
--> statement-breakpoint
CREATE TABLE "away_trip" (
	"id" text PRIMARY KEY,
	"household_id" text NOT NULL,
	"first_day" date NOT NULL,
	"last_day" date NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "away_trip_days_check" CHECK ("first_day" <= "last_day")
);
--> statement-breakpoint
CREATE INDEX "away_member_memberId_idx" ON "away_member" ("member_id");--> statement-breakpoint
CREATE INDEX "away_trip_householdId_idx" ON "away_trip" ("household_id");--> statement-breakpoint
ALTER TABLE "away_member" ADD CONSTRAINT "away_member_trip_id_away_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "away_trip"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "away_member" ADD CONSTRAINT "away_member_member_id_household_member_id_fkey" FOREIGN KEY ("member_id") REFERENCES "household_member"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "away_trip" ADD CONSTRAINT "away_trip_household_id_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "household"("id") ON DELETE CASCADE;