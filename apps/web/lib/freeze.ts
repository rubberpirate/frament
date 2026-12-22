import { createFsBlobStore, knowledgeRepo } from "@repo/core";
import type { FreezeDeps } from "@repo/harness";
import { server } from "./server";

/** What freezing a draft needs: the catalog, concrete model ids, and the org's ready knowledge versions. */
export function freezeDeps(ctx: Parameters<typeof knowledgeRepo>[1]): FreezeDeps {
  const kb = knowledgeRepo(
    { db: server.db, blobs: createFsBlobStore(server.env.BLOB_DIR), embedder: server.models.embedder() },
    ctx,
  );
  return {
    catalog: server.catalog,
    resolveModelId: server.models.resolveChatId,
    readyVersionIds: async (slugs) => kb.readyVersionIds(await kb.collectionIdsBySlug(slugs)),
  };
}
