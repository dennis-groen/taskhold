CREATE TABLE "meal" (
	"id" text PRIMARY KEY,
	"household_id" text NOT NULL,
	"name" text NOT NULL,
	"name_key" text NOT NULL,
	"ingredients" text[] DEFAULT '{}'::text[] NOT NULL,
	"note" text,
	"forgotten_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "planned_meal" (
	"id" text PRIMARY KEY,
	"household_id" text NOT NULL,
	"meal_id" text NOT NULL,
	"day" date NOT NULL,
	"cook_id" text,
	"cook_set_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "meal_householdId_nameKey_idx" ON "meal" ("household_id","name_key");--> statement-breakpoint
CREATE UNIQUE INDEX "planned_meal_householdId_day_idx" ON "planned_meal" ("household_id","day");--> statement-breakpoint
CREATE INDEX "planned_meal_mealId_idx" ON "planned_meal" ("meal_id");--> statement-breakpoint
ALTER TABLE "meal" ADD CONSTRAINT "meal_household_id_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "household"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "planned_meal" ADD CONSTRAINT "planned_meal_household_id_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "household"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "planned_meal" ADD CONSTRAINT "planned_meal_meal_id_meal_id_fkey" FOREIGN KEY ("meal_id") REFERENCES "meal"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "planned_meal" ADD CONSTRAINT "planned_meal_cook_id_user_id_fkey" FOREIGN KEY ("cook_id") REFERENCES "user"("id") ON DELETE SET NULL;