import { AppError, authorize, type Db, type RequestContext } from "@repo/core";
import { organization } from "@repo/core/schema";
import { and, eq, max } from "drizzle-orm";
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

    /**
     * Points live traffic at a version in one transaction, keeping the previous one for rollback.
     * The release gate (approved + evals passed) is enforced by the caller in Phase 5's publish service.
     */
    async activate(agentId: string, versionId: string): Promise<void> {
      authorize(ctx, "releases:manage");
      await db.transaction(async (tx) => {
        const [version] = await tx
          .select({ id: agentVersion.id })
          .from(agentVersion)
          .where(
            and(
              eq(agentVersion.id, versionId),
              eq(agentVersion.agentId, agentId),
              eq(agentVersion.orgId, orgId),
            ),
          );
        if (!version) throw new AppError("NOT_FOUND", "Agent version not found");
        const [current] = await tx
          .select({ active: deployment.activeVersionId })
          .from(deployment)
          .where(eq(deployment.agentId, agentId))
          .for("update");
        if (current?.active === versionId) return;
        await tx.update(agentVersion).set({ status: "published" }).where(eq(agentVersion.id, versionId));
        await tx
          .insert(deployment)
          .values({ agentId, orgId, activeVersionId: versionId })
          .onConflictDoUpdate({
            target: deployment.agentId,
            set: {
              activeVersionId: versionId,
              previousVersionId: current?.active ?? null,
              updatedAt: new Date(),
            },
          });
      });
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
      const { agent: a, version: v } = row;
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
    },
  };
}
