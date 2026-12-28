ALTER TABLE "chore" ADD COLUMN "repeat_week" integer;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "repeat_every" integer;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "repeat_unit" "chore_repeat_unit";--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "repeat_kind" "chore_repeat_kind" DEFAULT 'rolling'::"chore_repeat_kind" NOT NULL;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "repeat_days" integer[];--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "repeat_week" integer;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "repeat_anchor" date;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "last_done_on" date;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "moved_on" date;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "moved_at" timestamp;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "moved_by_skip" boolean;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "moved_from_due_on" date;--> statement-breakpoint
ALTER TABLE "todo" ADD COLUMN "moved_from_done_on" date;--> statement-breakpoint
ALTER TABLE "chore" ADD CONSTRAINT "chore_repeat_week_check" CHECK ("repeat_week" is null or ("repeat_week" in (1, 2, 3, 4, -1) and "repeat_unit"::text is not distinct from 'month' and "repeat_days"[1] between 1 and 7));--> statement-breakpoint
ALTER TABLE "todo" ADD CONSTRAINT "todo_repeat_check" CHECK (("repeat_every" is null and "repeat_unit" is null) or ("repeat_every" > 0 and "repeat_unit" is not null and "due_on" is not null));--> statement-breakpoint
ALTER TABLE "todo" ADD CONSTRAINT "todo_repeat_kind_check" CHECK (case when "repeat_kind" = 'fixed' then "repeat_every" is not null and "repeat_anchor" is not null and cardinality("repeat_days") between 1 and 7 and ("repeat_unit"::text = 'week' or ("repeat_unit"::text = 'month' and cardinality("repeat_days") = 1)) else "repeat_days" is null and "repeat_anchor" is null and "repeat_unit"::text is distinct from 'month' end);--> statement-breakpoint
ALTER TABLE "todo" ADD CONSTRAINT "todo_repeat_week_check" CHECK ("repeat_week" is null or ("repeat_week" in (1, 2, 3, 4, -1) and "repeat_unit"::text is not distinct from 'month' and "repeat_days"[1] between 1 and 7));--> statement-breakpoint
ALTER TABLE "todo" ADD CONSTRAINT "todo_repeat_done_check" CHECK (case when "repeat_every" is null then "last_done_on" is null and "moved_on" is null else "done_at" is null end);--> statement-breakpoint
ALTER TABLE "todo" ADD CONSTRAINT "todo_moved_check" CHECK (num_nulls("moved_on", "moved_at", "moved_by_skip", "moved_from_due_on") in (0, 4));--> statement-breakpoint
ALTER TABLE "chore" DROP CONSTRAINT "chore_repeat_kind_check", ADD CONSTRAINT "chore_repeat_kind_check" CHECK (case when "repeat_kind" = 'fixed' then "repeat_every" is not null and "repeat_anchor" is not null and cardinality("repeat_days") between 1 and 7 and ("repeat_unit"::text = 'week' or ("repeat_unit"::text = 'month' and cardinality("repeat_days") = 1)) else "repeat_days" is null and "repeat_anchor" is null and "repeat_unit"::text is distinct from 'month' end);