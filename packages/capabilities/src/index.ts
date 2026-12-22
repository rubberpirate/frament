// Capabilities: approved tools and skills. Business logic (leads, consent, escalation,
// studio tools) lives here, never in core or harness (see AGENTS.md §2).
export { createCapabilityCatalog } from "./catalog.ts";
export { casesForVersion, defineEvalJob, EvalPayload, handleEval } from "./eval-job.ts";
export { capabilityEvalExtensions } from "./evals.ts";
export {
  groundedAnswering,
  type KnowledgeResult,
  knowledgeSearchTool,
  type SearchFn,
} from "./knowledge/search.ts";
export { ConsentRequest, recordConsent } from "./sales/consent.ts";
export type { Consent } from "./sales/leads.schema.ts";
export { ContactForm, leadsRepo, mergeLead, Qualification } from "./sales/leads.ts";
export {
  CONSENT_TEXT,
  CONSENT_TEXT_VERSION,
  type ConsentDecision,
  consentPatch,
  SalesState,
  stateForPrompt,
} from "./sales/state.ts";
export {
  ConversationSummary,
  defineSummarizeJob,
  handleSummarize,
  SummarizePayload,
  summarizeConversation,
  transcript,
} from "./sales/summarize.ts";
export { qualificationSkill, salesTools } from "./sales/tools.ts";
export { builderSkill, openStudioConversation, studioTools } from "./studio/tools.ts";
export { escalationSkill, supportTools } from "./support/escalate.ts";
