ALTER TABLE "doc_chunks" ADD COLUMN "embedding_model" text;--> statement-breakpoint
CREATE UNIQUE INDEX "doc_chunks_source_chunk_idx" ON "doc_chunks" USING btree ("source_id","chunk_index");