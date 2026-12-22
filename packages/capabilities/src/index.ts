// Capabilities: approved tools and skills. Business logic (leads, consent, escalation,
// studio tools) lives here, never in core or harness (see AGENTS.md §2).
export {
  groundedAnswering,
  type KnowledgeResult,
  knowledgeSearchTool,
  type SearchFn,
} from "./knowledge/search.ts";
export type { Consent } from "./sales/leads.schema.ts";
export { ContactForm, leadsRepo, mergeLead, Qualification } from "./sales/leads.ts";
