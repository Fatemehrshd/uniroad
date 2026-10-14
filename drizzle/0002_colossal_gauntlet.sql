ALTER TABLE "admission_requirements" ADD COLUMN "text_translated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "admission_requirements" ADD COLUMN "translated_from_hash" text;--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "text_translated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "translated_from_hash" text;--> statement-breakpoint
ALTER TABLE "universities" ADD COLUMN "text_translated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "universities" ADD COLUMN "translated_from_hash" text;--> statement-breakpoint
ALTER TABLE "university_costs" ADD COLUMN "text_translated" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "university_costs" ADD COLUMN "translated_from_hash" text;