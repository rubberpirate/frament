import { sql } from "drizzle-orm";
import type { Db } from "../data/db.ts";
import type { RequestContext } from "../identity/authorize.ts";
import type { Embedder } from "../inference/embeddings.ts";

export type RetrievedChunk = {
  chunkId: string;
  documentVersionId: string;
  docTitle: string;
  sourcePath: string;
  headingPath: string;
  content: string;
  /** RRF score: higher is better; only meaningful relative to other results of the same query. */
  score: number;
};

export type RetrieveInput = {
  /** Frozen document versions the agent may read; nothing outside this list is ever searched. */
  documentVersionIds: string[];
  query: string;
  topK: number;
  /** Cosine similarity below which a chunk without keyword overlap is treated as irrelevant. */
  minSimilarity?: number;
};

const RRF_K = 60;
const CANDIDATES = 20;

/**
 * "Is Orbitly SOC 2 compliant?" → "orbitly | soc | compliant". Postgres drops stop words and stems the rest;
 * one-character tokens like "2" match numbered lists everywhere, so they are left to the vector search.
 */
function orQuery(query: string): string {
  const words = (query.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1);
  return [...new Set(words)].join(" | ");
}

/**
 * Hybrid search: vector similarity (meaning) and full-text rank (exact terms like "SOC 2") each produce a ranked
 * list; Reciprocal Rank Fusion merges them so a chunk that ranks well in either list surfaces.
 */
export async function retrieve(
  db: Db,
  ctx: RequestContext,
  embedder: Embedder,
  input: RetrieveInput,
): Promise<RetrievedChunk[]> {
  const ids = input.documentVersionIds;
  const tsQuery = orQuery(input.query);
  if (ids.length === 0 || !input.query.trim()) return [];

  const vector = JSON.stringify(await embedder.embedQuery(input.query));
  const scope = sql`c.org_id = ${ctx.principal.orgId} and c.document_version_id in ${ids}`;

  const [byVector, byKeyword] = await Promise.all([
    db.execute<{ id: string; similarity: number }>(sql`
      select c.id, 1 - (c.embedding <=> ${vector}::vector) as similarity
      from chunk c where ${scope}
      order by c.embedding <=> ${vector}::vector
      limit ${CANDIDATES}`),
    tsQuery
      ? db.execute<{ id: string }>(sql`
          select c.id from chunk c
          where ${scope} and c.tsv @@ to_tsquery('english', ${tsQuery})
          order by ts_rank_cd(c.tsv, to_tsquery('english', ${tsQuery})) desc
          limit ${CANDIDATES}`)
      : Promise.resolve({ rows: [] as { id: string }[] }),
  ]);

  const minSimilarity = input.minSimilarity ?? 0.6;
  const scores = new Map<string, number>();
  byVector.rows.forEach((row, rank) => {
    if (row.similarity >= minSimilarity)
      scores.set(row.id, (scores.get(row.id) ?? 0) + 1 / (RRF_K + rank + 1));
  });
  byKeyword.rows.forEach((row, rank) => {
    scores.set(row.id, (scores.get(row.id) ?? 0) + 1 / (RRF_K + rank + 1));
  });

  const top = [...scores.entries()].sort((a, b) => b[1] - a[1]).slice(0, input.topK);
  if (top.length === 0) return [];

  const details = await db.execute<Omit<RetrievedChunk, "score" | "chunkId"> & { id: string }>(sql`
    select c.id, c.document_version_id as "documentVersionId", d.title as "docTitle", d.source_path as "sourcePath",
           c.heading_path as "headingPath", c.content
    from chunk c
    join document_version v on v.id = c.document_version_id
    join document d on d.id = v.document_id
    where c.org_id = ${ctx.principal.orgId} and c.id in ${top.map(([id]) => id)}`);
  const byId = new Map(details.rows.map((r) => [r.id, r]));

  return top.flatMap(([chunkId, score]) => {
    const row = byId.get(chunkId);
    if (!row) return [];
    const { id: _id, ...rest } = row;
    return [{ ...rest, chunkId, score }];
  });
}
