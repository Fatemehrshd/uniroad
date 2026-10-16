-- The embedding column follows the model: 768 → 1024.
--
-- 768 was chosen for Gemini's `text-embedding-004`, which never ran on this machine (the model was
-- retired, and its successor refuses inference from this location). The provider phase 3 actually uses,
-- Voyage, publishes no 768-wide model: its `output_dimension` argument accepts [256, 512, 1024, 2048]
-- and answers *"Value '768' supplied for argument 'output_dimension' is not valid"* for anything else.
-- So the column changes rather than the model.
--
-- The HNSW index has to be dropped first: Postgres refuses to change the type of a column an index
-- depends on. Rebuilding it on an empty table costs nothing.
DROP INDEX IF EXISTS "doc_chunks_embedding_hnsw_idx";--> statement-breakpoint
ALTER TABLE "doc_chunks" ALTER COLUMN "embedding" SET DATA TYPE vector(1024);--> statement-breakpoint
CREATE INDEX "doc_chunks_embedding_hnsw_idx" ON "doc_chunks" USING hnsw ("embedding" vector_cosine_ops);
