CREATE TABLE "shopping_trip_stay" (
	"id" text PRIMARY KEY,
	"trip_id" text NOT NULL,
	"user_id" text NOT NULL,
	"joined_at" timestamp DEFAULT now() NOT NULL,
	"left_at" timestamp,
	"told_until" timestamp
);
--> statement-breakpoint
ALTER TABLE "shopping_trip" ADD COLUMN "cleared_item_ids" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
CREATE INDEX "shopping_trip_stay_tripId_idx" ON "shopping_trip_stay" ("trip_id");--> statement-breakpoint
CREATE UNIQUE INDEX "shopping_trip_stay_one_per_person" ON "shopping_trip_stay" ("trip_id","user_id") WHERE "left_at" is null;--> statement-breakpoint
ALTER TABLE "shopping_trip_stay" ADD CONSTRAINT "shopping_trip_stay_trip_id_shopping_trip_id_fkey" FOREIGN KEY ("trip_id") REFERENCES "shopping_trip"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shopping_trip_stay" ADD CONSTRAINT "shopping_trip_stay_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;