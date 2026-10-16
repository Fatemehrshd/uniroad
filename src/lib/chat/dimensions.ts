/**
 * The width `doc_chunks.embedding` was built with.
 *
 * Its own tiny module so the embedding provider and the ingest can both import it without importing
 * each other, and so that a future provider change moves the number in one obvious place. Whatever the
 * provider returns is checked against this **before** anything is written: a model and a schema that
 * disagree produce an index nothing can query.
 *
 * **1024, migrated from 768 on 2026-10-16.** The original 768 was chosen for Gemini's
 * `text-embedding-004`, which never ran here (see `embed.ts`). The provider the phase actually uses,
 * Voyage, publishes no 768-wide model — its `output_dimension` accepts `[256, 512, 1024, 2048]` and
 * refuses 768 outright (`Value '768' supplied for argument 'output_dimension' is not valid`) — so the
 * column had to follow the model rather than the other way round. The HNSW index is rebuilt by
 * migration `0006`.
 */
export const EMBEDDING_DIMENSIONS = 1024;
