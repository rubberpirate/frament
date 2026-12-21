# Learn things

Plain-language notes on concepts as we build them. Newest phase at the bottom.
For the full glossary, see `IMPLEMENTATION_PLAN.md` §1.

---

## Phase 0: Scaffold

### Monorepo
One git repository that holds several packages (here: `core`, `harness`, `capabilities`, and later the `web` and `worker` apps).
We use it so the layers can be developed and tested together while still being separate units with clear APIs.

### Bun workspaces
The `"workspaces": ["apps/*", "packages/*"]` field in the root `package.json` tells Bun that every folder there is its own package.
`bun install` links them together, so `import { x } from "@repo/core"` resolves to `packages/core/src/index.ts` without publishing anything.
A dependency written as `"@repo/core": "workspace:*"` means "use the local copy from this repo".

### Layered architecture and dependency direction
Each layer may only import the layers *below* it: `core ← harness ← capabilities ← apps`.
This keeps `core` reusable (it knows nothing about leads or sales) and keeps the agent runtime independent of the business.
If the arrows ever pointed both ways, a change in business code could break the platform, which is exactly what the brief asks us to avoid.

### Boundary check (`bun run check:boundaries`)
A small script that reads every package's source imports and `package.json` dependencies and fails if a layer imports something it
shouldn't, for example `core` importing `harness`, or a relative path like `../../harness/src` sneaking around the rule.
It runs in CI, so the architecture is **enforced by a tool** rather than just described in a document.

### TypeScript strict mode
`strict: true` (plus `noUncheckedIndexedAccess`) makes the compiler reject code that might be `undefined`/`null` or implicitly `any`.
We use it because most production bugs in TS code come from values that "should never be undefined".
Note: we are on **TypeScript 7**, the natively compiled (Go) version of the compiler, which is much faster but behaves the same.

### Biome
A single, fast tool that does both **formatting** (consistent code style) and **linting** (catching suspicious code, such as `any`).
It replaces the usual ESLint + Prettier pair. `bun run lint` checks the code, and `bun run format` fixes what it can automatically.

### Lockfile (`bun.lock`)
Records the exact version of every installed dependency, so every machine (and CI) installs the same thing.
It is committed to git. `bun install --frozen-lockfile` in CI fails if the lockfile is out of date.
