CREATE TYPE "public"."tuition_scope" AS ENUM('programme', 'university');--> statement-breakpoint
ALTER TABLE "programs" ADD COLUMN "tuition_scope" "tuition_scope";