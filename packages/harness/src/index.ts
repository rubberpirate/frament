// Agent Harness: turns agent configs into controlled runs. May import only @repo/core and
// must stay independent of the business application (see AGENTS.md §2).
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
export { buildToolSet, type ToolOutcome, toolAllowed } from "./tools/guarded.ts";
