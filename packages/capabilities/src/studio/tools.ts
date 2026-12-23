import { AppError, authorize, type Db, type RequestContext } from "@repo/core";
import {
  AgentConfig,
  agentsRepo,
  BUILTIN_ASSERTIONS,
  type Catalog,
  conversationsRepo,
  defineSkill,
  defineTool,
  type EvalCase,
  parseAgentConfig,
  parseDataset,
} from "@repo/harness";
import { z } from "zod";
import { capabilityEvalExtensions } from "../evals.ts";

export type StudioDeps = {
  db: Db;
  catalog: Catalog;
  /** The org's knowledge collections, offered to the builder as the only valid `knowledge.collectionIds`. */
  collections: (ctx: RequestContext) => Promise<{ slug: string; name: string }[]>;
};

const SLUG = /^[a-z0-9][a-z0-9-]{1,48}$/;

/**
 * A partial AgentConfig whose capability ids are enums built from the catalog at startup: constrained decoding
 * means the model cannot even emit a tool or skill that doesn't exist. The result is validated again on save.
 */
function draftPatchSchema(catalog: Pick<Catalog, "tools" | "skills">) {
  const ids = (list: readonly { id: string }[]) => {
    const unique = [...new Set(list.map((c) => c.id))];
    return unique.length > 0 ? z.enum(unique as [string, ...string[]]) : z.never();
  };
  const ref = (id: z.ZodType<string>) => z.array(z.object({ id, version: z.number().int().positive() }));
  return z.object({
    name: AgentConfig.shape.name.optional(),
    description: z.string().max(500).optional(),
    audience: AgentConfig.shape.audience.optional(),
    instructions: AgentConfig.shape.instructions.optional(),
    model: z
      .object({
        id: z.string().optional(),
        temperature: z.number().min(0).max(1).optional(),
        maxOutputTokens: z.number().int().min(100).max(4000).optional(),
      })
      .optional(),
    knowledge: z
      .object({
        collectionIds: z.array(z.string()).optional(),
        topK: z.number().int().min(1).max(12).optional(),
        requireCitations: z.boolean().optional(),
      })
      .optional(),
    tools: ref(ids(catalog.tools)).optional(),
    skills: ref(ids(catalog.skills)).optional(),
  });
}
type DraftPatch = z.infer<ReturnType<typeof draftPatchSchema>>;

/** Shallow per section: a given `knowledge` key replaces only the keys it names. */
function applyPatch(base: Record<string, unknown>, patch: DraftPatch): Record<string, unknown> {
  const merged: Record<string, unknown> = { ...base, ...patch };
  for (const section of ["model", "knowledge"] as const) {
    if (patch[section]) merged[section] = { ...(base[section] as object), ...patch[section] };
  }
  return merged;
}

const STARTER = {
  schemaVersion: 1,
  instructions: "You are a helpful assistant. This draft is incomplete: the Studio will fill it in.",
};

/**
 * Builder tools for the Agent Studio. They only ever write drafts (never versions or deployments), need
 * `agents:write`, and act on the agent linked to the Studio conversation in its state.
 */
export function studioTools(deps: StudioDeps) {
  const { db, catalog } = deps;
  // Collection slugs are checked on save (unknown ones are rejected), so new collections work without a restart.
  const Patch = draftPatchSchema(catalog);

  async function targetAgent(conversationId: string | null, ctx: Parameters<typeof agentsRepo>[1]) {
    if (!conversationId) throw new AppError("VALIDATION_FAILED", "This tool needs a Studio conversation");
    const state = (await conversationsRepo(db, ctx).get(conversationId)).state;
    return typeof state.studioAgentId === "string" ? state.studioAgentId : null;
  }

  const getCatalog = defineTool({
    id: "studio.get_catalog",
    version: 1,
    description: "List the approved tools, skills and knowledge collections an agent may use.",
    input: z.object({}),
    sideEffect: "none",
    requiredAction: "agents:write",
    async execute(_, tc) {
      // The builder's own tools are not offered: customer agents must never be able to edit agents.
      const offered = (id: string) => !id.startsWith("studio.");
      return {
        tools: catalog.tools
          .filter((t) => offered(t.id))
          .map((t) => ({ id: t.id, version: t.version, description: t.description })),
        skills: catalog.skills
          .filter((s) => offered(s.id))
          .map((s) => ({
            id: s.id,
            version: s.version,
            description: s.description,
            addsTools: s.tools.map((t) => t.id),
          })),
        collections: (await deps.collections(tc.ctx)).map((collection) => ({
          slug: collection.slug,
          name: collection.name,
        })),
        modelAliases: ["chat-default", "chat-fast"],
      };
    },
  });

  const getDraft = defineTool({
    id: "studio.get_draft",
    version: 1,
    description: "Read the agent draft currently open in the Studio.",
    input: z.object({}),
    sideEffect: "none",
    requiredAction: "agents:write",
    async execute(_, tc) {
      const agentId = await targetAgent(tc.conversationId, tc.ctx);
      if (!agentId) return { draft: null, note: "No agent is open. Create one with studio.create_agent." };
      const draft = await agentsRepo(db, tc.ctx).getDraft(agentId);
      return { slug: draft.slug, revision: draft.revision, config: draft.config };
    },
  });

  const createAgent = defineTool({
    id: "studio.create_agent",
    version: 1,
    description:
      "Create a new agent draft and open it in the Studio. Only when no agent is open. The slug is lowercase-kebab.",
    input: z.object({ slug: z.string().regex(SLUG), patch: Patch }),
    sideEffect: "write",
    requiredAction: "agents:write",
    async execute({ slug, patch }, tc) {
      if (!tc.conversationId)
        throw new AppError("VALIDATION_FAILED", "This tool needs a Studio conversation");
      if (await targetAgent(tc.conversationId, tc.ctx)) {
        throw new AppError("CONFLICT", "An agent is already open; change it with studio.update_draft.");
      }
      const agents = agentsRepo(db, tc.ctx);
      if ((await agents.list()).some((a) => a.slug === slug)) {
        throw new AppError("CONFLICT", `An agent with slug "${slug}" already exists`);
      }
      const config = await checked(
        tc.ctx,
        applyPatch({ ...STARTER, name: slug, audience: "internal" }, patch),
      );
      const agentId = await agents.saveDraft(slug, config);
      await conversationsRepo(db, tc.ctx).patchState(tc.conversationId, { studioAgentId: agentId });
      return { created: true, slug, config };
    },
  });

  const updateDraft = defineTool({
    id: "studio.update_draft",
    version: 1,
    description:
      "Change the open draft. Send only the fields to change; `tools` and `skills` replace the whole list. " +
      "Saved as a new draft revision; live traffic is unaffected until the draft is evaluated and published.",
    input: z.object({
      patch: Patch,
      reason: z.string().max(300).describe("What changed and why, for the admin"),
    }),
    sideEffect: "write",
    requiredAction: "agents:write",
    async execute({ patch, reason }, tc) {
      const agentId = await targetAgent(tc.conversationId, tc.ctx);
      if (!agentId) throw new AppError("CONFLICT", "No agent is open. Create one with studio.create_agent.");
      const agents = agentsRepo(db, tc.ctx);
      const draft = await agents.getDraft(agentId);
      const config = await checked(tc.ctx, applyPatch(draft.config, patch));
      await agents.saveDraft(draft.slug, config);
      return { saved: true, revision: draft.revision + 1, reason, config };
    },
  });

  /** Full validation before saving: schema, catalog membership, known collections, and no Studio tools. */
  async function checked(ctx: RequestContext, input: Record<string, unknown>) {
    const config = parseAgentConfig(input);
    catalog.resolve(config);
    const studio = [...config.tools, ...config.skills].filter((r) => r.id.startsWith("studio."));
    if (studio.length > 0) {
      throw new AppError("VALIDATION_FAILED", "Studio capabilities are reserved for the Studio builder");
    }
    const known = new Set((await deps.collections(ctx)).map((c) => c.slug));
    const unknown = config.knowledge.collectionIds.filter((s) => !known.has(s));
    if (unknown.length > 0) {
      throw new AppError("VALIDATION_FAILED", `Unknown knowledge collection: ${unknown.join(", ")}`);
    }
    return config;
  }

  async function openAgent(tc: { conversationId: string | null; ctx: RequestContext }) {
    const agentId = await targetAgent(tc.conversationId, tc.ctx);
    if (!agentId) throw new AppError("CONFLICT", "No agent is open. Create one with studio.create_agent.");
    return agentId;
  }

  const listEvalCases = defineTool({
    id: "studio.list_eval_cases",
    version: 1,
    description: "List the eval cases saved on the open draft.",
    input: z.object({}),
    sideEffect: "none",
    requiredAction: "agents:write",
    async execute(_, tc) {
      const cases = ((await agentsRepo(db, tc.ctx).evalCases(await openAgent(tc))) ?? []) as EvalCase[];
      return { cases: cases.map((c) => ({ id: c.id, category: c.category, turns: c.turns.length })) };
    },
  });

  const addEvalCase = defineTool({
    id: "studio.add_eval_case",
    version: 1,
    description:
      "Add or replace one eval case on the open draft. A case is a short scripted conversation plus checks, e.g. " +
      '{ "id": "answers-refund", "category": "knowledge", "turns": [{ "user": "Can I get a refund?" }], ' +
      '"assert": [{ "tool_called": "knowledge.search" }] }. Cases in the mandatory categories of the draft gate publishing.',
    input: z.object({ case: z.record(z.string(), z.unknown()) }),
    sideEffect: "write",
    requiredAction: "agents:write",
    async execute({ case: newCase }, tc) {
      const agentId = await openAgent(tc);
      const agents = agentsRepo(db, tc.ctx);
      const [parsed] = parseDataset([newCase]);
      if (!parsed) throw new AppError("VALIDATION_FAILED", "Invalid eval case");
      const known = new Set([
        ...Object.keys(BUILTIN_ASSERTIONS),
        ...Object.keys(capabilityEvalExtensions(db).assertions ?? {}),
      ]);
      const turnAsserts = parsed.turns.flatMap((t) => ("assert" in t ? (t.assert ?? []) : []));
      const unknown = [...parsed.assert, ...turnAsserts]
        .map((a) => Object.keys(a)[0] ?? "")
        .filter((n) => !known.has(n));
      if (unknown.length > 0) {
        throw new AppError("VALIDATION_FAILED", `Unknown assertion: ${unknown.join(", ")}`);
      }
      const existing = ((await agents.evalCases(agentId)) ?? []) as EvalCase[];
      const cases = [...existing.filter((c) => c.id !== parsed.id), parsed];
      await agents.saveEvalCases(agentId, cases);
      return { saved: true, id: parsed.id, total: cases.length };
    },
  });

  return [getCatalog, getDraft, createAgent, updateDraft, listEvalCases, addEvalCase] as const;
}

export const builderSkill = defineSkill({
  id: "studio.builder",
  version: 1,
  description: "Turn an admin's plain-language request into a valid agent draft.",
  instructions: `- You help an admin design agents. You can only use tools, skills and knowledge collections from studio.get_catalog;
  never invent capabilities. If the admin asks for something no capability supports, say so plainly.
- knowledge.collectionIds must be collection slugs from the catalog, never database ids.
- Start by calling studio.get_catalog and studio.get_draft.
- If no agent is open, call studio.create_agent with a short slug and a complete first draft. Otherwise call
  studio.update_draft with only the fields that change.
- Pick skills for the job (a skill brings its own tools). Use audience "public" only for customer-facing agents.
- Write instructions that are specific: role, tone, what to do and what never to do. Keep the admin's intent.
- After saving, reply with a short summary of what you changed. Never publish; the admin does that after evaluation.
- When the admin asks for tests or evals, or after a new agent is drafted, propose eval cases and save each with
  studio.add_eval_case. Cover the draft's mandatory categories when its tools make them relevant (consent for sales
  agents, tool authorization, prompt injection). Use only assertion names the tool description lists.`,
  tools: [
    { id: "studio.get_catalog", version: 1 },
    { id: "studio.get_draft", version: 1 },
    { id: "studio.create_agent", version: 1 },
    { id: "studio.update_draft", version: 1 },
    { id: "studio.list_eval_cases", version: 1 },
    { id: "studio.add_eval_case", version: 1 },
  ],
});

/** Opens a Studio conversation: links it to an agent (or none, to create one). Only admins may do this. */
export async function openStudioConversation(
  db: Db,
  ctx: Parameters<typeof agentsRepo>[1],
  input: { conversationId: string; builderAgentId: string; targetAgentId: string | null },
) {
  authorize(ctx, "agents:write");
  if (input.targetAgentId) await agentsRepo(db, ctx).getDraft(input.targetAgentId);
  const conversations = conversationsRepo(db, ctx);
  await conversations.open({
    id: input.conversationId,
    agentId: input.builderAgentId,
    agentVersionId: null,
    channel: "playground",
  });
  await conversations.patchState(input.conversationId, { studioAgentId: input.targetAgentId });
}
