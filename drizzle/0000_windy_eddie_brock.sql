-- pgvector: required by doc_chunks.embedding and its HNSW index.
-- The pgvector image (docker-compose.yml) ships the extension; enable it here so a fresh database is complete.
CREATE EXTENSION IF NOT EXISTS vector;
--> statement-breakpoint
CREATE TYPE "public"."audience" AS ENUM('domestic', 'international');--> statement-breakpoint
CREATE TYPE "public"."cost_category" AS ENUM('tuition', 'living', 'insurance', 'application_fee', 'other');--> statement-breakpoint
CREATE TYPE "public"."cost_period" AS ENUM('year', 'semester', 'month', 'one_time');--> statement-breakpoint
CREATE TYPE "public"."degree_level" AS ENUM('bachelor', 'master', 'phd');--> statement-breakpoint
CREATE TYPE "public"."doc_type" AS ENUM('official_page', 'wikipedia', 'wikidata', 'commons', 'other');--> statement-breakpoint
CREATE TYPE "public"."feedback_rating" AS ENUM('helpful', 'not_helpful');--> statement-breakpoint
CREATE TABLE "admission_requirements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"program_id" uuid,
	"audience" "audience" NOT NULL,
	"degree_level" "degree_level",
	"title_en" text NOT NULL,
	"title_fa" text NOT NULL,
	"description_en" text NOT NULL,
	"description_fa" text NOT NULL,
	"is_required" boolean DEFAULT false NOT NULL,
	"min_gpa" numeric(4, 2),
	"language_test" text,
	"min_language_score" numeric(4, 1),
	"sort_order" integer DEFAULT 0 NOT NULL,
	"source_url" text NOT NULL,
	"last_verified" date,
	"verified" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "chat_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid,
	"question" text NOT NULL,
	"answer_excerpt" text,
	"rating" "feedback_rating" NOT NULL,
	"comment" text,
	"locale" char(2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "countries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" char(2) NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fa" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "countries_code_unique" UNIQUE("code"),
	CONSTRAINT "countries_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "doc_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"university_id" uuid NOT NULL,
	"program_id" uuid,
	"chunk_index" integer NOT NULL,
	"content" text NOT NULL,
	"token_count" integer,
	"embedding" vector(768),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "program_deadlines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"program_id" uuid,
	"audience" "audience" NOT NULL,
	"term_label" text NOT NULL,
	"opens_on" date,
	"closes_on" date,
	"notes_en" text,
	"notes_fa" text,
	"source_url" text NOT NULL,
	"last_verified" date,
	"verified" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "programs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"field_id" uuid NOT NULL,
	"degree_level" "degree_level" NOT NULL,
	"name_en" text NOT NULL,
	"name_fa" text NOT NULL,
	"duration_months" integer,
	"languages" text[] DEFAULT ARRAY[]::text[] NOT NULL,
	"tuition_amount" numeric(10, 2),
	"tuition_currency" char(3),
	"tuition_period" "cost_period",
	"official_url" text NOT NULL,
	"description_en" text,
	"description_fa" text,
	"source_url" text NOT NULL,
	"last_verified" date,
	"verified" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rankings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"rank" integer NOT NULL,
	"year" integer NOT NULL,
	"source_name" text NOT NULL,
	"source_url" text NOT NULL,
	"notes" text,
	"verified" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"publisher" text,
	"doc_type" "doc_type" NOT NULL,
	"language" char(2) NOT NULL,
	"text_content" text NOT NULL,
	"content_hash" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "sources_url_unique" UNIQUE("url")
);
--> statement-breakpoint
CREATE TABLE "study_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fa" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "study_fields_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "universities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name_en" text NOT NULL,
	"name_fa" text NOT NULL,
	"country_id" uuid NOT NULL,
	"city_en" text NOT NULL,
	"city_fa" text NOT NULL,
	"website_url" text NOT NULL,
	"institution_type" text,
	"founded_year" integer,
	"student_count" integer,
	"summary_en" text,
	"summary_fa" text,
	"description_en" text,
	"description_fa" text,
	"logo_url" text,
	"source_url" text NOT NULL,
	"last_verified" date,
	"verified" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "universities_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "university_costs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"audience" "audience",
	"category" "cost_category" NOT NULL,
	"label_en" text NOT NULL,
	"label_fa" text NOT NULL,
	"amount" numeric(12, 2),
	"currency" char(3),
	"period" "cost_period",
	"notes_en" text,
	"notes_fa" text,
	"source_url" text NOT NULL,
	"last_verified" date,
	"verified" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "university_images" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"university_id" uuid NOT NULL,
	"storage_path" text NOT NULL,
	"alt_en" text NOT NULL,
	"alt_fa" text NOT NULL,
	"credit_author" text NOT NULL,
	"credit_license" text NOT NULL,
	"credit_url" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"source_url" text NOT NULL,
	"last_verified" date,
	"verified" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
ALTER TABLE "admission_requirements" ADD CONSTRAINT "admission_requirements_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admission_requirements" ADD CONSTRAINT "admission_requirements_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chat_feedback" ADD CONSTRAINT "chat_feedback_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_chunks" ADD CONSTRAINT "doc_chunks_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_chunks" ADD CONSTRAINT "doc_chunks_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "doc_chunks" ADD CONSTRAINT "doc_chunks_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_deadlines" ADD CONSTRAINT "program_deadlines_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "program_deadlines" ADD CONSTRAINT "program_deadlines_program_id_programs_id_fk" FOREIGN KEY ("program_id") REFERENCES "public"."programs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "programs" ADD CONSTRAINT "programs_field_id_study_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."study_fields"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rankings" ADD CONSTRAINT "rankings_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "universities" ADD CONSTRAINT "universities_country_id_countries_id_fk" FOREIGN KEY ("country_id") REFERENCES "public"."countries"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "university_costs" ADD CONSTRAINT "university_costs_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "university_images" ADD CONSTRAINT "university_images_university_id_universities_id_fk" FOREIGN KEY ("university_id") REFERENCES "public"."universities"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admission_requirements_university_audience_idx" ON "admission_requirements" USING btree ("university_id","audience");--> statement-breakpoint
CREATE INDEX "chat_feedback_university_id_idx" ON "chat_feedback" USING btree ("university_id");--> statement-breakpoint
CREATE INDEX "doc_chunks_university_id_idx" ON "doc_chunks" USING btree ("university_id");--> statement-breakpoint
CREATE INDEX "doc_chunks_embedding_hnsw_idx" ON "doc_chunks" USING hnsw ("embedding" vector_cosine_ops);--> statement-breakpoint
CREATE INDEX "program_deadlines_university_id_idx" ON "program_deadlines" USING btree ("university_id");--> statement-breakpoint
CREATE INDEX "programs_university_id_idx" ON "programs" USING btree ("university_id");--> statement-breakpoint
CREATE INDEX "programs_field_degree_idx" ON "programs" USING btree ("field_id","degree_level");--> statement-breakpoint
CREATE UNIQUE INDEX "rankings_university_source_year_idx" ON "rankings" USING btree ("university_id","source_name","year");--> statement-breakpoint
CREATE INDEX "universities_country_id_idx" ON "universities" USING btree ("country_id");--> statement-breakpoint
CREATE INDEX "university_costs_university_id_idx" ON "university_costs" USING btree ("university_id");--> statement-breakpoint
CREATE INDEX "university_images_university_id_idx" ON "university_images" USING btree ("university_id");