ALTER TABLE "blocks" ADD COLUMN "repeat_weeks" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "blocks" ADD COLUMN "anchor_date" date;--> statement-breakpoint
ALTER TABLE "blocks" ADD CONSTRAINT "blocks_repeat_check" CHECK ("blocks"."repeat_weeks" between 1 and 3);