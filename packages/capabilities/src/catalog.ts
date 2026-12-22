import type { Db } from "@repo/core";
import { createCatalog } from "@repo/harness";
import {
  groundedAnswering,
  groundedAnsweringV1,
  knowledgeSearchTool,
  type SearchFn,
} from "./knowledge/search.ts";
import { qualificationSkill, qualificationSkillV1, salesTools } from "./sales/tools.ts";
import { escalationSkill, supportTools } from "./support/escalate.ts";

/** Every approved tool and skill. Agent configs and the Studio can only reference what is listed here. */
export function createCapabilityCatalog(deps: { db: Db; search: SearchFn }) {
  return createCatalog({
    tools: [knowledgeSearchTool(deps.search), ...salesTools(deps.db), ...supportTools(deps.db)],
    skills: [
      groundedAnsweringV1,
      groundedAnswering,
      qualificationSkillV1,
      qualificationSkill,
      escalationSkill,
    ],
  });
}
