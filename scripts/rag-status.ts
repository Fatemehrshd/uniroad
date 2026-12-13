/**
 * `npm run db:rag-status` — is every university ready for the assistant?
 *
 *   npm run db:rag-status            # one line per university, then totals
 *   npm run db:rag-status -- --gaps  # only the universities that are not fully ready
 *
 * For each university it counts what the chat depends on, in pipeline order:
 *
 *   data    programmes / costs / admission rules / deadlines imported from `data/staged`
 *   pages   active official pages in `sources` (the corpus from `data/raw/sources.json`)
 *   chunks  rows in `doc_chunks` for those pages
 *   embedded  chunks that carry a vector (what retrieval can actually find)
 *
 * A university with pages but no embedded chunks means `npm run db:embed` has not reached it yet; one
 * with no pages means the crawl found nothing for it. Read-only: it writes nothing.
 */
import postgres from "postgres";

const url = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!url) {
  console.error("DIRECT_URL (or DATABASE_URL) is not set. Copy .env.example to .env and run `docker compose up -d`.");
  process.exit(1);
}
const gapsOnly = process.argv.includes("--gaps");

type Row = {
  slug: string;
  country: string;
  programs: number;
  costs: number;
  admission: number;
  deadlines: number;
  pages: number;
  chunks: number;
  embedded: number;
};

async function main() {
  const sql = postgres(url!, { max: 1, onnotice: () => {} });
  try {
    const rows = await sql<Row[]>`
      select
        u.slug,
        c.code as country,
        (select count(*)::int from programs p where p.university_id = u.id) as programs,
        (select count(*)::int from university_costs x where x.university_id = u.id) as costs,
        (select count(*)::int from admission_requirements a where a.university_id = u.id) as admission,
        (select count(*)::int from program_deadlines d where d.university_id = u.id) as deadlines,
        (select count(*)::int from sources s where s.publisher = u.name_en and s.is_active) as pages,
        (select count(*)::int from doc_chunks k join sources s on s.id = k.source_id
           where k.university_id = u.id and s.is_active) as chunks,
        (select count(*)::int from doc_chunks k join sources s on s.id = k.source_id
           where k.university_id = u.id and s.is_active and k.embedding is not null) as embedded
      from universities u
      join countries c on c.id = u.country_id
      order by c.code, u.slug`;

    const models = await sql<{ model: string | null; count: number }[]>`
      select embedding_model as model, count(*)::int as count from doc_chunks
      where embedding is not null group by embedding_model`;

    const ready = (row: Row) => row.pages > 0 && row.embedded > 0 && row.embedded === row.chunks;
    const shown = gapsOnly ? rows.filter((row) => !ready(row)) : rows;

    console.log("country  slug                                              data(p/c/a/d)   pages  chunks  embedded");
    for (const row of shown) {
      const data = `${row.programs}/${row.costs}/${row.admission}/${row.deadlines}`;
      const flag = row.pages === 0 ? "  ← no pages" : row.embedded < row.chunks || row.chunks === 0 ? "  ← not embedded" : "";
      console.log(
        `${row.country.padEnd(8)} ${row.slug.padEnd(50)} ${data.padEnd(15)} ${String(row.pages).padStart(5)} ${String(row.chunks).padStart(7)} ${String(row.embedded).padStart(9)}${flag}`,
      );
    }

    const sum = (key: keyof Row) => rows.reduce((total, row) => total + (row[key] as number), 0);
    console.log("");
    console.log(`universities: ${rows.length}`);
    console.log(`  with any structured data: ${rows.filter((r) => r.programs + r.costs + r.admission + r.deadlines > 0).length}`);
    console.log(`  with official pages:      ${rows.filter((r) => r.pages > 0).length}`);
    console.log(`  fully embedded:           ${rows.filter(ready).length}`);
    console.log(`pages: ${sum("pages")} · chunks: ${sum("chunks")} · embedded: ${sum("embedded")}`);
    console.log(
      `embedding models in doc_chunks: ${models.length === 0 ? "none" : models.map((m) => `${m.model ?? "?"} (${m.count})`).join(", ")}`,
    );
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
