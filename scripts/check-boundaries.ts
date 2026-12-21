import path from "node:path";
import { z } from "zod";
import { checkManifest, checkSourceFile, type Violation } from "./boundaries.ts";

const Manifest = z.object({
  name: z.string(),
  dependencies: z.record(z.string(), z.string()).default({}),
  devDependencies: z.record(z.string(), z.string()).default({}),
  peerDependencies: z.record(z.string(), z.string()).default({}),
});

const repoRoot = path.resolve(import.meta.dir, "..");
const violations: Violation[] = [];
let filesChecked = 0;

for await (const manifestPath of new Bun.Glob("packages/*/package.json").scan({
  cwd: repoRoot,
  absolute: true,
})) {
  const manifest = Manifest.parse(await Bun.file(manifestPath).json());
  const pkgRoot = path.dirname(manifestPath);

  violations.push(
    ...checkManifest({
      pkg: manifest.name,
      file: manifestPath,
      dependencies: { ...manifest.dependencies, ...manifest.devDependencies, ...manifest.peerDependencies },
    }),
  );

  for await (const file of new Bun.Glob("src/**/*.{ts,tsx}").scan({ cwd: pkgRoot, absolute: true })) {
    filesChecked++;
    violations.push(
      ...checkSourceFile({ pkg: manifest.name, pkgRoot, file, source: await Bun.file(file).text() }),
    );
  }
}

if (violations.length > 0) {
  console.error(`Layer boundary violations (${violations.length}):`);
  for (const v of violations) {
    console.error(`  ${path.relative(repoRoot, v.file)}: "${v.specifier}" (${v.reason})`);
  }
  process.exit(1);
}

console.log(`Layer boundaries OK (${filesChecked} source files checked).`);
