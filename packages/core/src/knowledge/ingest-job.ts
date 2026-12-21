import { z } from "zod";
import type { RequestContext } from "../identity/authorize.ts";
import type { JobQueue } from "../jobs/queue.ts";
import { type KnowledgeDeps, knowledgeRepo } from "./knowledge.repo.ts";

const IngestPayload = z.object({ orgId: z.string().min(1), versionId: z.string().min(1) });

export function defineIngestJob(queue: JobQueue) {
  return queue.define("knowledge.ingest", IngestPayload, { retryLimit: 3, expireInSeconds: 900 });
}

/** Job handler. The caller was authorized when the job was enqueued; the worker acts as an org-scoped service. */
export function handleIngest(deps: KnowledgeDeps) {
  return async ({ orgId, versionId }: z.infer<typeof IngestPayload>) => {
    const ctx: RequestContext = {
      principal: { kind: "service", apiKeyId: "worker", orgId, scopes: [] },
      requestId: `job:knowledge.ingest:${versionId}`,
    };
    await knowledgeRepo(deps, ctx).ingest(versionId);
  };
}
