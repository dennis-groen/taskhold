CREATE TYPE "chore_repeat_kind" AS ENUM('rolling', 'fixed');--> statement-breakpoint
ALTER TYPE "chore_repeat_unit" ADD VALUE 'month';--> statement-breakpoint
ALTER TABLE "chore" ADD COLUMN "repeat_kind" "chore_repeat_kind" DEFAULT 'rolling'::"chore_repeat_kind" NOT NULL;--> statement-breakpoint
ALTER TABLE "chore" ADD COLUMN "repeat_days" integer[];--> statement-breakpoint
ALTER TABLE "chore" ADD COLUMN "repeat_anchor" date;--> statement-breakpoint
ALTER TABLE "chore" ADD CONSTRAINT "chore_repeat_kind_check" CHECK (case when "repeat_kind" = 'fixed' then "repeat_every" is not null and "repeat_anchor" is not null and cardinality("repeat_days") between 1 and 7 and ("repeat_unit"::text = 'week' or ("repeat_unit"::text = 'month' and "repeat_every" = 1 and cardinality("repeat_days") = 1)) else "repeat_days" is null and "repeat_anchor" is null and "repeat_unit"::text is distinct from 'month' end);