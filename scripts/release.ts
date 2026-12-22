// Release lifecycle from the terminal, acting as the Orbitly admin (same checks as the admin UI):
//   bun run release <agent> status
//   bun run release <agent> approve <n> | publish <n> | rollback [n] | artifact <n>
import {
  AppError,
  createDb,
  createFsBlobStore,
  loadEnv,
  recordPromptVersion,
  startTelemetry,
} from "@repo/core";
import { agentsRepo, findAgentBySlugs, releasesRepo } from "@repo/harness";
import { orbitlyAdmin } from "./admin-context.ts";

const [slug, command = "status", arg] = process.argv.slice(2);
const env = loadEnv();
await startTelemetry(env);
const { db, pool } = createDb(env.DATABASE_URL);

try {
  if (!slug)
    throw new Error(
      "usage: bun run release <agent> status|approve <n>|publish <n>|rollback [n]|artifact <n>",
    );
  const ctx = await orbitlyAdmin(db, `release-cli:${command}`);
  const agent = await findAgentBySlugs(db, "orbitly", slug);
  if (!agent) throw new Error(`agent "${slug}" not found; run \`bun run agents:seed\``);
  const agents = agentsRepo(db, ctx);
  const releases = releasesRepo(db, ctx, { blobs: createFsBlobStore(env.BLOB_DIR) });
  const versions = await agents.versions(agent.agentId);
  const versionId = (n: string | undefined) => {
    const found = versions.find((v) => String(v.number) === n);
    if (!found)
      throw new Error(`version ${n ?? "(missing)"} not found; see \`bun run release ${slug} status\``);
    return found.id;
  };

  switch (command) {
    case "status":
      break;
    case "approve":
      await releases.approve(versionId(arg));
      break;
    case "publish": {
      const id = versionId(arg);
      await releases.publish(id);
      const published = await agents.getVersion(agent.agentId, id);
      await recordPromptVersion({
        name: published.agent.slug,
        prompt: published.version.config.instructions,
        labels: [`v${published.version.number}`, published.version.configHash.slice(0, 12)],
      });
      break;
    }
    case "artifact": {
      const bytes = await releases.artifact(versionId(arg));
      console.log(bytes ? new TextDecoder().decode(bytes) : "no artifact (version was never published)");
      break;
    }
    case "rollback":
      await releases.rollback(agent.agentId, arg ? versionId(arg) : undefined);
      break;
    default:
      throw new Error(`unknown command "${command}"`);
  }
  if (command !== "artifact") {
    if (command !== "status") console.log(`${command} ok`);
    for (const v of await agents.versions(agent.agentId)) {
      console.log(
        `v${v.number}  ${v.status.padEnd(12)} ${v.configHash.slice(0, 12)}  ${v.live ? "← live" : ""}`,
      );
    }
  }
} catch (error) {
  console.error(error instanceof AppError ? `${error.code}: ${error.message}` : String(error));
  process.exitCode = 1;
}
await pool.end();
