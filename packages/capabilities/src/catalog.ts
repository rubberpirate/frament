import type { Db } from "@repo/core";
import { createCatalog } from "@repo/harness";
import {
  groundedAnswering,
  groundedAnsweringV1,
  knowledgeSearchTool,
  type SearchFn,
} from "./knowledge/search.ts";
import { qualificationSkill, qualificationSkillV1, salesTools } from "./sales/tools.ts";
import { builderSkill, type StudioDeps, studioTools } from "./studio/tools.ts";
import { escalationSkill, supportTools } from "./support/escalate.ts";

export type CatalogDeps = {
  db: Db;
  search: SearchFn;
  /** Enables the Studio builder tools; without it the catalog has no studio.* capabilities. */
  studio?: { collections: StudioDeps["collections"] };
};

/** Every approved tool and skill. Agent configs and the Studio can only reference what is listed here. */
export function createCapabilityCatalog(deps: CatalogDeps) {
  const customer = {
    tools: [knowledgeSearchTool(deps.search), ...salesTools(deps.db), ...supportTools(deps.db)],
    skills: [
      groundedAnsweringV1,
      groundedAnswering,
      qualificationSkillV1,
      qualificationSkill,
      escalationSkill,
    ],
  };
  if (!deps.studio) return createCatalog(customer);
  // Drafts may only use customer capabilities: the builder cannot give an agent the Studio's own tools.
  const customerCatalog = createCatalog(customer);
  const studio = studioTools({
    db: deps.db,
    catalog: customerCatalog,
    collections: deps.studio.collections,
  });
  return createCatalog({ tools: [...customer.tools, ...studio], skills: [...customer.skills, builderSkill] });
}
