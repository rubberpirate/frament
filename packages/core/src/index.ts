// Application Core: reusable platform services. Must not import other workspace packages
// and must not contain business logic (see AGENTS.md §2).
export { type Env, EnvSchema, loadEnv, redactUrl } from "./config/env.ts";
export { createDb, type Db } from "./data/db.ts";
export { AppError, type ErrorCode, isAppError } from "./errors.ts";
export { type Auth, createAuth, ORG_ROLES, type OrgRole } from "./identity/auth.ts";
export {
  ACTIONS,
  type Action,
  authorize,
  can,
  type Principal,
  type RequestContext,
  SERVICE_SCOPES,
  type ServiceScope,
} from "./identity/authorize.ts";
export { resolvePrincipal } from "./identity/principal.ts";
export { createLocalEmbedder, EMBED_DIMS, type Embedder } from "./inference/embeddings.ts";
export { createModels, type ModelEnv, type Models, PROVIDERS } from "./inference/models.ts";
export { createJobQueue, type JobOptions, type JobQueue } from "./jobs/queue.ts";
export { type Chunk, chunkMarkdown } from "./knowledge/chunk.ts";
export { defineIngestJob, handleIngest } from "./knowledge/ingest-job.ts";
export { type KnowledgeDeps, knowledgeRepo } from "./knowledge/knowledge.repo.ts";
export {
  mimeTypeFor,
  type ParsedDocument,
  parseDocument,
  SUPPORTED_TYPES,
  type SupportedType,
} from "./knowledge/parse.ts";
export { type RetrievedChunk, type RetrieveInput, retrieve } from "./knowledge/retrieve.ts";
export { logger } from "./observability/logger.ts";
export {
  currentTraceId,
  flushTelemetry,
  langfuseTraceUrl,
  recordEvalScore,
  recordPromptVersion,
  shutdownTelemetry,
  startTelemetry,
  type TraceAttrs,
  withTraceContext,
} from "./observability/telemetry.ts";
export { beatWorker, checkReady, MIGRATION_COUNT, type ReadyReport } from "./ops/health.ts";
export { decrypt, type Encrypted, encrypt, importMasterKey } from "./security/crypto.ts";
export { maskPii, maskSpanAttributes } from "./security/mask.ts";
export { createRateLimiter } from "./security/rate-limit.ts";
export { secretsRepo } from "./security/secrets.repo.ts";
export { type BlobStore, createFsBlobStore } from "./storage/blob-store.ts";
