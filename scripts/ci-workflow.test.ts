import { expect, test } from "bun:test";

test("workflow if conditions do not reference secrets", async () => {
  const yaml = await Bun.file(".github/workflows/ci.yml").text();
  for (const line of yaml.split("\n")) {
    if (line.trim().startsWith("if:")) expect(line).not.toContain("secrets.");
  }
});
