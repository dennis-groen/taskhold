CREATE TABLE "shopping_photo" (
	"id" text PRIMARY KEY,
	"household_id" text NOT NULL,
	"added_by_id" text,
	"content_type" text NOT NULL,
	"size" integer NOT NULL,
	"sealed" bytea NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"unlinked_at" timestamp
);
--> statement-breakpoint
ALTER TABLE "shopping_item" ADD COLUMN "photo_id" text;--> statement-breakpoint
CREATE UNIQUE INDEX "shopping_item_photoId_idx" ON "shopping_item" ("photo_id");--> statement-breakpoint
CREATE INDEX "shopping_photo_householdId_idx" ON "shopping_photo" ("household_id");--> statement-breakpoint
ALTER TABLE "shopping_item" ADD CONSTRAINT "shopping_item_photo_id_shopping_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "shopping_photo"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "shopping_photo" ADD CONSTRAINT "shopping_photo_household_id_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "household"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "shopping_photo" ADD CONSTRAINT "shopping_photo_added_by_id_user_id_fkey" FOREIGN KEY ("added_by_id") REFERENCES "user"("id") ON DELETE SET NULL;