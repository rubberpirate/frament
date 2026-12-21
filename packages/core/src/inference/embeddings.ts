import { AppError } from "../errors.ts";

/** Vector size of the chunk.embedding column. Changing the embedding model to another size needs a migration + re-ingest. */
export const EMBED_DIMS = 384;

export type Embedder = {
  modelId: string;
  /** Passages to store. */
  embedDocuments(texts: string[]): Promise<number[][]>;
  /** A search query. Retrieval models embed queries slightly differently from passages. */
  embedQuery(text: string): Promise<number[]>;
};

// bge models are trained with this instruction in front of queries (not passages).
const BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";

type Extractor = (
  texts: string[],
  opts: { pooling: "cls"; normalize: true },
) => Promise<{ tolist(): unknown }>;

/**
 * Runs a small sentence-embedding model in-process (ONNX via transformers.js). Free and offline after the first
 * download (~35 MB, cached). The model loads lazily on first use and is shared by all callers in the process.
 */
export function createLocalEmbedder(modelName: string): Embedder {
  let extractor: Promise<Extractor> | undefined;
  const load = () => {
    extractor ??= import("@huggingface/transformers").then(
      ({ pipeline }) =>
        pipeline("feature-extraction", modelName, { dtype: "q8" }) as unknown as Promise<Extractor>,
    );
    return extractor;
  };

  async function run(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];
    const output = await (await load())(texts, { pooling: "cls", normalize: true });
    const vectors = output.tolist() as number[][];
    if (vectors[0]?.length !== EMBED_DIMS) {
      throw new AppError(
        "CONFIG_INVALID",
        `Embedding model ${modelName} must produce ${EMBED_DIMS} dimensions`,
      );
    }
    return vectors;
  }

  return {
    modelId: `local:${modelName}`,
    embedDocuments: run,
    async embedQuery(text) {
      const [vector] = await run([BGE_QUERY_PREFIX + text]);
      return vector ?? [];
    },
  };
}
