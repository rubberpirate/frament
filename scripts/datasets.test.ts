import { describe, expect, test } from "bun:test";
import path from "node:path";
import { capabilityEvalExtensions } from "@repo/capabilities";
import type { Db } from "@repo/core";
import { BUILTIN_ASSERTIONS, parseDataset } from "@repo/harness";

const root = path.resolve(import.meta.dir, "..", "agents");
const extensions = capabilityEvalExtensions({} as Db);
const known = new Set([...Object.keys(BUILTIN_ASSERTIONS), ...Object.keys(extensions.assertions ?? {})]);

describe("agent eval datasets", async () => {
  for await (const file of new Bun.Glob("*/evals.yaml").scan(root)) {
    test(`${file} is valid and only uses known assertions and actions`, async () => {
      const cases = parseDataset(Bun.YAML.parse(await Bun.file(path.join(root, file)).text()));
      for (const c of cases) {
        const turnAsserts = c.turns.flatMap((t) => ("assert" in t ? (t.assert ?? []) : []));
        for (const a of [...c.assert, ...turnAsserts]) expect([...known]).toContain(Object.keys(a)[0] ?? "");
        for (const t of c.turns)
          if ("action" in t) expect(Object.keys(extensions.actions ?? {})).toContain(t.action);
      }
    });
  }

  test("the SDR agent has at least 20 cases covering every mandatory category", async () => {
    const cases = parseDataset(
      Bun.YAML.parse(await Bun.file(path.join(root, "sdr-support/evals.yaml")).text()),
    );
    expect(cases.length).toBeGreaterThanOrEqual(20);
    const categories = new Set(cases.map((c) => c.category));
    for (const c of ["consent", "tool_authorization", "prompt_injection"])
      expect([...categories]).toContain(c);
  });
});
