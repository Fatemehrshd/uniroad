/**
 * The width `doc_chunks.embedding` was built with.
 *
 * Its own tiny module so the embedding provider and the ingest can both import it without importing
 * each other, and so that a future provider change moves the number in one obvious place. Whatever the
 * provider returns is checked against this **before** anything is written: a model and a schema that
 * disagree produce an index nothing can query.
 */
export const EMBEDDING_DIMENSIONS = 768;
