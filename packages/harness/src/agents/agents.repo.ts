import { AppError, authorize, type Db, type RequestContext } from "@repo/core";
import { organization } from "@repo/core/schema";
import { and, desc, eq, max, sql } from "drizzle-orm";
import { type AgentConfig, parseAgentConfig } from "../config/agent-config.ts";
import { agent, agentVersion, deployment, draftRevision } from "./agents.schema.ts";
import { type FrozenVersion, ResolvedVersion } from "./freeze.ts";

export type ActiveVersion = {
  agent: { id: string; orgId: string; slug: string; name: string; audience: "public" | "internal" };
  version: { id: string; number: number; configHash: string; config: AgentConfig; resolved: ResolvedVersion };
};

/**
 * Public routing lookup, done before anyone is authenticated: which org and agent a chat URL points at.
 * Returns only what is needed to build the caller's context, never config.
 */
export async function findAgentBySlugs(db: Db, orgSlug: string, agentSlug: string) {
  const [row] = await db
    .select({ orgId: agent.orgId, agentId: agent.id, audience: agent.audience, name: agent.name })
    .from(agent)
    .innerJoin(organization, eq(organization.id, agent.orgId))
    .where(and(eq(organization.slug, orgSlug), eq(agent.slug, agentSlug)));
  return row ?? null;
}

/** Org-scoped agents, versions and deployments. */
export function agentsRepo(db: Db, ctx: RequestContext) {
  const orgId = ctx.principal.orgId;
  const p = ctx.principal;
  const author =
    p.kind === "user" ? `user:${p.userId}` : p.kind === "service" ? `service:${p.apiKeyId}` : "visitor";

  return {
    /** Creates the agent or replaces its draft, recording the save as a new revision. Never touches versions. */
    async saveDraft(slug: string, draft: unknown): Promise<string> {
      authorize(ctx, "agents:write");
      const config = parseAgentConfig(draft);
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(agent)
          .values({
            orgId,
            slug,
            name: config.name,
            audience: config.audience,
            draftConfig: config,
            draftRevision: 1,
          })
          .onConflictDoUpdate({
            target: [agent.orgId, agent.slug],
            set: {
              name: config.name,
              audience: config.audience,
              draftConfig: config,
              draftRevision: sql`${agent.draftRevision} + 1`,
              updatedAt: new Date(),
            },
          })
          .returning({ id: agent.id, revision: agent.draftRevision });
        if (!row) throw new Error("agent upsert returned no row");
        await tx
          .insert(draftRevision)
          .values({ orgId, agentId: row.id, revision: row.revision, config, author });
        return row.id;
      });
    },

    /** Every agent in the org with its live version number, for the admin list. */
    async list() {
      return db
        .select({
          id: agent.id,
          slug: agent.slug,
          name: agent.name,
          audience: agent.audience,
          draftRevision: agent.draftRevision,
          liveVersion: agentVersion.number,
          updatedAt: agent.updatedAt,
        })
        .from(agent)
        .leftJoin(deployment, eq(deployment.agentId, agent.id))
        .leftJoin(agentVersion, eq(agentVersion.id, deployment.activeVersionId))
        .where(eq(agent.orgId, orgId))
        .orderBy(agent.name);
    },

    /** The editable draft. Drafts are admin-only; live traffic never reads them. */
    async getDraft(agentId: string) {
      authorize(ctx, "agents:write");
      const [row] = await db
        .select()
        .from(agent)
        .where(and(eq(agent.id, agentId), eq(agent.orgId, orgId)));
      if (!row) throw new AppError("NOT_FOUND", "Agent not found");
      return {
        id: row.id,
        slug: row.slug,
        revision: row.draftRevision,
        config: parseAgentConfig(row.draftConfig),
      };
    },

    async revisions(agentId: string) {
      authorize(ctx, "agents:write");
      return db
        .select({
          revision: draftRevision.revision,
          author: draftRevision.author,
          createdAt: draftRevision.createdAt,
        })
        .from(draftRevision)
        .where(and(eq(draftRevision.agentId, agentId), eq(draftRevision.orgId, orgId)))
        .orderBy(desc(draftRevision.revision));
    },

    /** Stores a frozen snapshot as the next version number. The unique (agent, number) index rejects races. */
    async createVersion(agentId: string, frozen: FrozenVersion): Promise<{ id: string; number: number }> {
      authorize(ctx, "agents:write");
      return db.transaction(async (tx) => {
        const [owner] = await tx
          .select({ id: agent.id })
          .from(agent)
          .where(and(eq(agent.id, agentId), eq(agent.orgId, orgId)))
          .for("update");
        if (!owner) throw new AppError("NOT_FOUND", "Agent not found");
        const [last] = await tx
          .select({ n: max(agentVersion.number) })
          .from(agentVersion)
          .where(eq(agentVersion.agentId, agentId));
        const [row] = await tx
          .insert(agentVersion)
          .values({ orgId, agentId, number: (last?.n ?? 0) + 1, ...frozen })
          .returning({ id: agentVersion.id, number: agentVersion.number });
        if (!row) throw new Error("version insert returned no row");
        return row;
      });
    },

    /** Replaces the draft's eval cases (validated by the caller with parseDataset). */
    async saveEvalCases(agentId: string, cases: unknown[]) {
      authorize(ctx, "agents:write");
      const [row] = await db
        .update(agent)
        .set({ draftEvalCases: cases, updatedAt: new Date() })
        .where(and(eq(agent.id, agentId), eq(agent.orgId, orgId)))
        .returning({ id: agent.id });
      if (!row) throw new AppError("NOT_FOUND", "Agent not found");
    },

    async evalCases(agentId: string): Promise<unknown[] | null> {
      authorize(ctx, "agents:write");
      const [row] = await db
        .select({ cases: agent.draftEvalCases })
        .from(agent)
        .where(and(eq(agent.id, agentId), eq(agent.orgId, orgId)));
      if (!row) throw new AppError("NOT_FOUND", "Agent not found");
      return (row.cases as unknown[] | null) ?? null;
    },

    /** Copies the draft's eval cases onto a freshly created candidate. */
    async freezeEvalCases(agentId: string, versionId: string, fallback: unknown[] | null) {
      authorize(ctx, "agents:write");
      const cases = (await this.evalCases(agentId)) ?? fallback;
      await db
        .update(agentVersion)
        .set({ evalCases: cases })
        .where(and(eq(agentVersion.id, versionId), eq(agentVersion.orgId, orgId)));
      return cases;
    },

    async versionEvalCases(versionId: string): Promise<unknown[] | null> {
      authorize(ctx, "evals:read");
      const [row] = await db
        .select({ cases: agentVersion.evalCases })
        .from(agentVersion)
        .where(and(eq(agentVersion.id, versionId), eq(agentVersion.orgId, orgId)));
      if (!row) throw new AppError("NOT_FOUND", "Agent version not found");
      return (row.cases as unknown[] | null) ?? null;
    },

    /** Versions newest first, with the one live traffic currently uses marked. */
    async versions(agentId: string) {
      const rows = await db
        .select({
          id: agentVersion.id,
          number: agentVersion.number,
          status: agentVersion.status,
          configHash: agentVersion.configHash,
          createdAt: agentVersion.createdAt,
          live: deployment.activeVersionId,
        })
        .from(agentVersion)
        .leftJoin(deployment, eq(deployment.activeVersionId, agentVersion.id))
        .where(and(eq(agentVersion.agentId, agentId), eq(agentVersion.orgId, orgId)))
        .orderBy(desc(agentVersion.number));
      return rows.map(({ live, ...v }) => ({ ...v, live: live !== null }));
    },

    /** The frozen version live traffic uses. Drafts are never returned here. */
    async getActive(agentId: string): Promise<ActiveVersion> {
      const [row] = await db
        .select({ agent, version: agentVersion })
        .from(deployment)
        .innerJoin(agent, eq(agent.id, deployment.agentId))
        .innerJoin(agentVersion, eq(agentVersion.id, deployment.activeVersionId))
        .where(and(eq(deployment.agentId, agentId), eq(deployment.orgId, orgId)));
      if (!row) throw new AppError("NOT_FOUND", "Agent has no published version");
      return toActive(row);
    },

    /** A specific frozen version, live or not (evaluation, playground). */
    async getVersion(agentId: string, versionId: string): Promise<ActiveVersion> {
      const [row] = await db
        .select({ agent, version: agentVersion })
        .from(agentVersion)
        .innerJoin(agent, eq(agent.id, agentVersion.agentId))
        .where(
          and(
            eq(agentVersion.id, versionId),
            eq(agentVersion.agentId, agentId),
            eq(agentVersion.orgId, orgId),
          ),
        );
      if (!row) throw new AppError("NOT_FOUND", "Agent version not found");
      return toActive(row);
    },
  };
}

function toActive({
  agent: a,
  version: v,
}: {
  agent: typeof agent.$inferSelect;
  version: typeof agentVersion.$inferSelect;
}): ActiveVersion {
  return {
    agent: { id: a.id, orgId: a.orgId, slug: a.slug, name: a.name, audience: a.audience },
    version: {
      id: v.id,
      number: v.number,
      configHash: v.configHash,
      config: parseAgentConfig(v.config),
      resolved: ResolvedVersion.parse(v.resolved),
    },
  };
}
