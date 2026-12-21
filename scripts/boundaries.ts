import path from "node:path";

/** Internal packages each layer may depend on. Apps are wiring code and may import any layer. */
export const ALLOWED_INTERNAL_DEPS: Record<string, readonly string[]> = {
  "@repo/core": [],
  "@repo/harness": ["@repo/core"],
  "@repo/capabilities": ["@repo/core", "@repo/harness"],
};

const INTERNAL_SCOPE = "@repo/";

export type Violation = {
  pkg: string;
  file: string;
  specifier: string;
  reason: string;
};

const IMPORT_PATTERNS = [
  /\bimport\s+(?:type\s+)?[^'"]*?\s+from\s+["']([^"']+)["']/g,
  /\bexport\s+(?:type\s+)?[^'"]*?\s+from\s+["']([^"']+)["']/g,
  /\bimport\s+["']([^"']+)["']/g,
  /\bimport\(\s*["']([^"']+)["']\s*\)/g,
  /\brequire\(\s*["']([^"']+)["']\s*\)/g,
];

export function extractImportSpecifiers(source: string): string[] {
  const found = new Set<string>();
  for (const pattern of IMPORT_PATTERNS) {
    for (const match of source.matchAll(pattern)) {
      if (match[1]) found.add(match[1]);
    }
  }
  return [...found];
}

function internalPackageOf(specifier: string): string | null {
  if (!specifier.startsWith(INTERNAL_SCOPE)) return null;
  const [scope, name] = specifier.split("/");
  return `${scope}/${name}`;
}

/**
 * Checks one source file of a layered package. Relative imports must stay inside the package root,
 * otherwise a layer could reach into another layer's files and bypass the dependency rule.
 */
export function checkSourceFile(input: {
  pkg: string;
  pkgRoot: string;
  file: string;
  source: string;
}): Violation[] {
  const allowed = ALLOWED_INTERNAL_DEPS[input.pkg];
  if (!allowed) return [];

  const violations: Violation[] = [];
  for (const specifier of extractImportSpecifiers(input.source)) {
    const target = internalPackageOf(specifier);
    if (target && target !== input.pkg && !allowed.includes(target)) {
      violations.push({
        pkg: input.pkg,
        file: input.file,
        specifier,
        reason: `${input.pkg} may not import ${target}`,
      });
      continue;
    }
    if (specifier.startsWith(".")) {
      const resolved = path.resolve(path.dirname(input.file), specifier);
      const relative = path.relative(input.pkgRoot, resolved);
      if (relative.startsWith("..") || path.isAbsolute(relative)) {
        violations.push({
          pkg: input.pkg,
          file: input.file,
          specifier,
          reason: "relative import escapes the package root",
        });
      }
    }
  }
  return violations;
}

export function checkManifest(input: {
  pkg: string;
  file: string;
  dependencies: Record<string, string>;
}): Violation[] {
  const allowed = ALLOWED_INTERNAL_DEPS[input.pkg];
  if (!allowed) return [];
  return Object.keys(input.dependencies)
    .filter((dep) => dep.startsWith(INTERNAL_SCOPE) && !allowed.includes(dep))
    .map((dep) => ({
      pkg: input.pkg,
      file: input.file,
      specifier: dep,
      reason: `${input.pkg} may not depend on ${dep}`,
    }));
}
