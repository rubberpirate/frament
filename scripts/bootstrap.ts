// One-shot Compose setup: migrate, seed, ingest knowledge, freeze agents, and publish when a model key exists.
import { spawn } from "bun";

async function run(command: string[], capture = false) {
  const proc = spawn({
    cmd: command,
    stdout: capture ? "pipe" : "inherit",
    stderr: "inherit",
    stdin: "inherit",
  });
  const output = capture ? await new Response(proc.stdout).text() : "";
  const code = await proc.exited;
  if (code !== 0) throw new Error(`${command.join(" ")} failed with ${code}`);
  if (capture) process.stdout.write(output);
  return output;
}

async function publishLatest(slug: string) {
  const status = await run(["bun", "run", "release", slug, "status"], true);
  if (status.includes("← live")) {
    console.log(`${slug}: already live`);
    return;
  }
  const candidate = [...status.matchAll(/v(\d+)\s+(candidate|eval_passed|approved)/g)].at(-1);
  const version = candidate?.[1];
  if (!version) throw new Error(`${slug}: no candidate to publish`);
  if (candidate?.[2] === "candidate") await run(["bun", "run", "eval", slug, version]);
  if (candidate?.[2] !== "approved") await run(["bun", "run", "release", slug, "approve", version]);
  await run(["bun", "run", "release", slug, "publish", version]);
}

await run(["bun", "run", "db:migrate"]);
await run(["bun", "run", "seed"]);
await run(["bun", "run", "kb:seed"]);
await run(["bun", "run", "scripts/ingest-pending.ts"]);
await run(["bun", "run", "agents:seed"]);

if (process.env.GROQ_API_KEY || process.env.OPENROUTER_API_KEY || process.env.TOKENROUTER_API_KEY) {
  await publishLatest("sdr-support");
  await publishLatest("employee-knowledge");
} else {
  console.log("No model provider key set; agents stay unpublished until eval + publish.");
}
