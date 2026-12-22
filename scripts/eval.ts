// Evaluates one frozen version against its dataset and records the verdict in the release gate.
//   bun run eval <agent> [version]       (default: the newest version)
//   bun run eval <agent> [version] --only id1,id2   dry run of some cases; never recorded in the release gate
// Mandatory cases run first and the run stops at the first mandatory failure (--no-fail-fast runs everything).
// Exit code 1 when the version fails (mandatory failure or pass rate below threshold), so CI can use it.
import path from "node:path";
import { parseArgs } from "node:util";
import { capabilityEvalExtensions, createCapabilityCatalog, stateForPrompt } from "@repo/capabilities";
import { AppError, createDb, createModels, loadEnv, retrieve } from "@repo/core";
import { agentsRepo, findAgentBySlugs, parseDataset, releasesRepo, runEvalSuite } from "@repo/harness";
import { orbitlyAdmin } from "./admin-context.ts";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { only: { type: "string" }, "no-fail-fast": { type: "boolean" } },
});
const [slug, versionArg] = positionals;
const only = values.only?.split(",").map((s) => s.trim());
const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);
const models = createModels(env);
let evalRunId: string | null = null;
let skippedCount = 0;

try {
  if (!slug) throw new Error("usage: bun run eval <agent> [version]");
  const ctx = await orbitlyAdmin(db, "eval-cli");
  const agent = await findAgentBySlugs(db, "orbitly", slug);
  if (!agent) throw new Error(`agent "${slug}" not found; run \`bun run agents:seed\``);
  const versions = await agentsRepo(db, ctx).versions(agent.agentId);
  const target = versionArg ? versions.find((v) => String(v.number) === versionArg) : versions[0];
  if (!target) throw new Error(`version ${versionArg ?? "(none)"} not found`);
  const { version } = await agentsRepo(db, ctx).getVersion(agent.agentId, target.id);
  const datasetId = version.config.evaluation.datasetId;
  if (!datasetId) throw new Error("this version has no evaluation.datasetId");
  const file = path.resolve(import.meta.dir, "..", "agents", datasetId, "evals.yaml");
  const all = parseDataset(Bun.YAML.parse(await Bun.file(file).text()));
  const cases = only ? all.filter((c) => only.includes(c.id)) : all;
  if (cases.length === 0) throw new Error(`no cases match --only ${values.only}`);

  const embedder = models.embedder();
  const releases = releasesRepo(db, ctx);
  if (!only) evalRunId = await releases.startEval(target.id);
  console.log(
    `${slug} v${target.number}: ${cases.length} cases from agents/${datasetId}/evals.yaml (${version.resolved.modelId})`,
  );

  const outcome = await runEvalSuite(
    {
      db,
      ctx,
      catalog: createCapabilityCatalog({ db, search: (c, input) => retrieve(db, c, embedder, input) }),
      chatModel: models.chat,
      judge: models.chat("chat-fast").model,
      extensions: capabilityEvalExtensions(db),
      renderState: stateForPrompt,
      onCase: (c) => {
        if (c.skipped) return void skippedCount++;
        const mark = c.passed ? "PASS" : c.mandatory ? "FAIL (mandatory)" : "FAIL";
        console.log(
          `${mark.padEnd(16)} ${c.category.padEnd(20)} ${c.id}  ${(c.durationMs / 1000).toFixed(1)}s`,
        );
        for (const check of c.checks.filter((x) => !x.ok))
          console.log(`    ✗ ${check.name}: ${check.message}`);
      },
    },
    { agentId: agent.agentId, versionId: target.id, cases, failFast: !values["no-fail-fast"] },
  );
  if (skippedCount > 0)
    console.log(`SKIP             ${skippedCount} cases not run: a mandatory case failed (fail-fast)`);
  if (evalRunId) {
    const verdict = await releases.finishEval(evalRunId, outcome);
    evalRunId = null;
    console.log(
      `\n${outcome.passed}/${outcome.total} passed (${(verdict.passRate * 100).toFixed(0)}%, threshold ` +
        `${version.config.evaluation.passThreshold * 100}%), mandatory failures: ${outcome.mandatoryFailed} → ` +
        (verdict.ok
          ? `eval_passed. Next: bun run release ${slug} approve ${target.number}`
          : "eval_failed (cannot be published)"),
    );
    if (!verdict.ok) process.exitCode = 1;
  } else {
    console.log(`\n${outcome.passed}/${outcome.total} passed (dry run with --only: not recorded)`);
    if (outcome.passed < outcome.total) process.exitCode = 1;
  }
} catch (error) {
  console.error(
    error instanceof AppError
      ? `${error.code}: ${error.message} ${JSON.stringify(error.details ?? "")}`
      : String(error),
  );
  process.exitCode = 1;
} finally {
  // A crashed run must not leave the version stuck in "evaluating".
  if (evalRunId) {
    await releasesRepo(db, await orbitlyAdmin(db, "eval-cli"))
      .finishEval(evalRunId, null)
      .catch(() => undefined);
  }
  await pool.end();
}
