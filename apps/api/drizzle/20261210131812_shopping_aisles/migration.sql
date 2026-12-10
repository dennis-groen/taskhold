CREATE TABLE "shopping_aisle_choice" (
	"household_id" text,
	"name" text,
	"aisle" text NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "shopping_aisle_choice_pkey" PRIMARY KEY("household_id","name")
);
--> statement-breakpoint
ALTER TABLE "shopping_list" ADD COLUMN "aisle_order" text[];--> statement-breakpoint
ALTER TABLE "shopping_aisle_choice" ADD CONSTRAINT "shopping_aisle_choice_household_id_household_id_fkey" FOREIGN KEY ("household_id") REFERENCES "household"("id") ON DELETE CASCADE;