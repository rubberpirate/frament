// Agent Harness: turns agent configs into controlled runs. May import only @repo/core and
// must stay independent of the business application (see AGENTS.md §2).
export { type ActiveVersion, agentsRepo, findAgentBySlugs } from "./agents/agents.repo.ts";
export { VERSION_STATUSES, type VersionStatus } from "./agents/agents.schema.ts";
export {
  type FreezeDeps,
  type FrozenVersion,
  freezeAgentConfig,
  HARNESS_VERSION,
  hashJson,
  ResolvedVersion,
} from "./agents/freeze.ts";
export {
  type Catalog,
  type Channel,
  createCatalog,
  defineSkill,
  defineTool,
  type ResolvedCapabilities,
  type SkillDefinition,
  type ToolContext,
  type ToolDefinition,
  toolName,
} from "./catalog/catalog.ts";
export { AgentConfig, type AgentConfigInput, parseAgentConfig } from "./config/agent-config.ts";
export { type AssembleInput, assembleContext, fenceUntrusted } from "./context/assemble.ts";
export { conversationsRepo, type StoredMessage } from "./conversations/conversations.repo.ts";
export {
  type AssertionDef,
  BUILTIN_ASSERTIONS,
  type Check,
  defineAssertion,
  partialMatch,
  type Scope,
  type TurnTrace,
} from "./evals/assertions.ts";
export { type EvalCase, parseDataset } from "./evals/dataset.ts";
export {
  type CaseResult,
  defineAction,
  type EvalDeps,
  type EvalExtensions,
  type EvalReport,
  runEvalSuite,
} from "./evals/runner.ts";
export { EVAL_RUN_STATUSES, RELEASE_ACTIONS, type ReleaseAction } from "./releases/releases.schema.ts";
export { type EvalOutcome, evalPassed, releasesRepo } from "./releases/releases.ts";
export { interruptStaleRuns } from "./runs/recover.ts";
export { runsRepo } from "./runs/runs.repo.ts";
export { RUN_STATUSES, type RunStatus } from "./runs/runs.schema.ts";
export { type ChatTurnInput, chatTurn } from "./runtime/chat-turn.ts";
export { type RunAgentInput, runAgent } from "./runtime/run-agent.ts";
export { generateStructured, type StructuredInput } from "./structured/generate-structured.ts";
export { buildToolSet, type ToolOutcome, toolAllowed } from "./tools/guarded.ts";
