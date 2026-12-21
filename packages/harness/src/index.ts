// Agent Harness: turns agent configs into controlled runs. May import only @repo/core and
// must stay independent of the business application (see AGENTS.md §2).
export { AgentConfig, type AgentConfigInput, parseAgentConfig } from "./config/agent-config.ts";
