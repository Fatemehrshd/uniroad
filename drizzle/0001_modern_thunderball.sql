ALTER TABLE "universities" ADD COLUMN "wikidata_id" text;--> statement-breakpoint
ALTER TABLE "universities" ADD CONSTRAINT "universities_wikidata_id_unique" UNIQUE("wikidata_id");