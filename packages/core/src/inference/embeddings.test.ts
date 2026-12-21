import { expect, test } from "bun:test";
import { createLocalEmbedder, EMBED_DIMS } from "./embeddings.ts";

// Uses the real local model (downloaded once, then cached); no network calls after that.
test("embeds passages and queries so that relevant text scores higher", async () => {
  const embedder = createLocalEmbedder("Xenova/bge-small-en-v1.5");
  const [soc2, pto] = await embedder.embedDocuments([
    "Orbitly holds a SOC 2 Type II report, renewed every year.",
    "Employees get 25 days of paid time off per year.",
  ]);
  const query = await embedder.embedQuery("Is Orbitly SOC 2 compliant?");
  const dot = (a: number[] = [], b: number[] = []) => a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0);

  expect(query).toHaveLength(EMBED_DIMS);
  expect(dot(query, soc2)).toBeGreaterThan(dot(query, pto) + 0.1);
  expect(await embedder.embedDocuments([])).toEqual([]);
}, 120_000);
