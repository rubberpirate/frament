import { describe, expect, test } from "bun:test";
import { checkManifest, checkSourceFile, extractImportSpecifiers } from "./boundaries.ts";

const root = "/repo/packages";

describe("extractImportSpecifiers", () => {
  test("finds static, type-only, re-export, side-effect, dynamic and require imports", () => {
    const source = `
      import { a } from "@repo/core";
      import type { B } from "./types.ts";
      export { c } from "@repo/harness/runtime";
      import "./side-effect.ts";
      const d = await import("@repo/capabilities");
      const e = require("zod");
    `;
    expect(extractImportSpecifiers(source).sort()).toEqual(
      [
        "./side-effect.ts",
        "./types.ts",
        "@repo/capabilities",
        "@repo/core",
        "@repo/harness/runtime",
        "zod",
      ].sort(),
    );
  });
});

describe("checkSourceFile", () => {
  const check = (pkg: string, dir: string, source: string) =>
    checkSourceFile({ pkg, pkgRoot: `${root}/${dir}`, file: `${root}/${dir}/src/index.ts`, source });

  test("core may not import harness or capabilities", () => {
    expect(check("@repo/core", "core", `import { x } from "@repo/harness";`)).toHaveLength(1);
    expect(check("@repo/core", "core", `import { x } from "@repo/capabilities/sales";`)).toHaveLength(1);
  });

  test("harness may import core but not capabilities", () => {
    expect(check("@repo/harness", "harness", `import { x } from "@repo/core";`)).toEqual([]);
    expect(check("@repo/harness", "harness", `import { x } from "@repo/capabilities";`)).toHaveLength(1);
  });

  test("capabilities may import core and harness", () => {
    const source = `import { a } from "@repo/core"; import { b } from "@repo/harness";`;
    expect(check("@repo/capabilities", "capabilities", source)).toEqual([]);
  });

  test("relative imports may not escape the package root", () => {
    const [violation] = check("@repo/core", "core", `import { x } from "../../harness/src/index.ts";`);
    expect(violation?.reason).toBe("relative import escapes the package root");
    expect(check("@repo/core", "core", `import { x } from "./errors.ts";`)).toEqual([]);
  });

  test("unknown packages (apps) are not restricted", () => {
    expect(check("@repo/web", "web", `import { x } from "@repo/capabilities";`)).toEqual([]);
  });
});

describe("checkManifest", () => {
  test("flags internal dependencies that the layer may not declare", () => {
    const violations = checkManifest({
      pkg: "@repo/harness",
      file: "package.json",
      dependencies: { "@repo/core": "workspace:*", "@repo/capabilities": "workspace:*", zod: "^4" },
    });
    expect(violations.map((v) => v.specifier)).toEqual(["@repo/capabilities"]);
  });
});
