import { AppError, authorize, type Db, type RequestContext } from "@repo/core";
import { organization } from "@repo/core/schema";
import { and, desc, eq, max } from "drizzle-orm";
import { type AgentConfig, parseAgentConfig } from "../config/agent-config.ts";
import { agent, agentVersion, deployment } from "./agents.schema.ts";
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

  return {
    /** Creates the agent or replaces its draft. Never touches published versions. */
    async saveDraft(slug: string, draft: unknown): Promise<string> {
      authorize(ctx, "agents:write");
      const config = parseAgentConfig(draft);
      const values = {
        name: config.name,
        audience: config.audience,
        draftConfig: draft,
        updatedAt: new Date(),
      };
      const [row] = await db
        .insert(agent)
        .values({ orgId, slug, ...values })
        .onConflictDoUpdate({ target: [agent.orgId, agent.slug], set: values })
        .returning({ id: agent.id });
      if (!row) throw new Error("agent upsert returned no row");
      return row.id;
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
