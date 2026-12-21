# AGENTS.md — Rules for AI coding agents in this repository

This repo is a technical assessment: an AI application foundation + agent harness built on the **Vercel AI SDK**.
The source of truth for *what* to build is `IMPLEMENTATION_PLAN.md`. The brief is in `info.md`.
These rules describe *how* to work. They are non-negotiable unless the user changes them.

---

## 1. Working agreement with the user

### 1.1 Always use Bun
- Install deps with `bun install` / `bun add <pkg>` / `bun add -d <pkg>`.
- Run scripts with `bun run <script>` and one-off binaries with `bunx <bin>`.
- Run tests with `bun run test` (unit, no network/DB) and `bun run test:integration` (needs Postgres from Docker Compose).
- **Never** use `npm`, `npx`, `yarn`, `pnpm` or `node` directly, and never create `package-lock.json`, `yarn.lock` or `pnpm-lock.yaml`.
- If a tool's docs only show `npx …` or `npm …`, translate it to the `bunx …` / `bun …` equivalent.
- Exception (decided with the user): the Next.js web server runs on the **Node runtime** (no `--bun` flag), still launched via
  `bun run`. Next.js 16 + Turbopack on the Bun runtime can't load server externals like `pg`. Everything else runs on Bun.

### 1.2 Commit on functional changes
- Commit after each **functional change**: a function or small unit that was implemented, modified, deleted, or fixed
  and is ready to exercise (after lint, typecheck, and the relevant tests are green).
- Use this commit message template exactly, replacing `<function>` with a short name of the change:
  - `<function> implemented -rp` — new functionality
  - `<function> modified -rp` — existing functionality changed
  - `<function> deleted -rp` — functionality removed
  - `<function> fixed -rp` — a bug or test failure fixed
- Examples: `health live endpoint implemented -rp`, `lead upsert modified -rp`, `draft editor deleted -rp`, `org isolation fixed -rp`.
- One functional change per commit. Keep messages small and in this user style — do not switch to Conventional Commits.
- **Only code functions get commits.** Setup work (scaffolding, tooling/config files, Docker Compose, dependency installs, docs,
  `learn-things.md`) never gets a commit of its own. It stays in the working tree and is staged together with the next code-function
  commit that needs it.
- Stage only the files that belong to that change. Never commit `.env`, secrets, or unrelated files.
- **Do not run `git push`, `git tag`, `git rebase`, `git reset` or other history-rewriting commands.**
- Read-only git commands (`git status`, `git diff`, `git log`) are allowed.
- After committing, continue with the TEST CHECKPOINT (§1.4) so the user can test that function before the next unit.

### 1.3 Missing tools, services or credentials — ask, don't work around
- If something required is missing (a CLI such as `docker`, a running service such as Postgres, an API key, a system package,
  a permission), **stop and tell the user**:
  - what is missing,
  - why it is needed,
  - the exact command or step to install/configure it.
- **Do not** substitute an alternative library or service, silently mock it, skip the step, or change the plan to avoid it.
- Continue only after the user confirms it is installed or configured.

### 1.4 Test checkpoints — the user tests the main app functions manually
- Manual checkpoints are only for **main app functions that users will use**: pages, user-facing API endpoints, the chat/agent
  behavior, studio, admin actions, releases.
- Internal units (schemas, migrations, repositories, helpers, harness internals, scripts) do **not** stop for a manual checkpoint:
  cover them with automated tests, commit, and continue to the next unit.
- When a user-facing function is done, stop and give the user a **TEST CHECKPOINT**:
  - what was built (one or two sentences),
  - exact steps to test it: commands, URLs, request bodies, credentials from the seed,
  - the expected result, including what a failure would look like.
- **Wait** for the user's confirmation before building the next unit. If they report a problem, fix it first.
- Automated tests are still written, but they don't replace the manual checkpoint.

### 1.5 Explain as you go
- The user wants to learn the concepts. When introducing a term or pattern for the first time (e.g. embeddings, RRF, idempotency key,
  OTel span, upcaster), give a **short plain-language explanation** (2–4 sentences) and say *why* we use it here.
- Prefer the definitions in the glossary of `IMPLEMENTATION_PLAN.md` §1, and add new terms there when they come up.
- write it in learn-things.md

### 1.6 Ask before deviating
- If the plan seems wrong, incomplete or blocked, **explain the problem and propose options, then wait**. Don't redesign silently.
- Before adding a dependency that is not listed in the plan, state what it is, why it's needed and its license, and get approval.

---

## 2. Architecture rules (from `IMPLEMENTATION_PLAN.md` §3)

- **Layer direction:** `packages/core` ← `packages/harness` ← `packages/capabilities` ← `apps/*`.
  - `core` imports nothing internal and contains **no business logic** (no leads, no sales, no agent-specific prompts).
  - `harness` imports only `core` and stays **independent of the business application**.
  - Business logic (leads, consent, qualification, escalation, studio tools) lives in `packages/capabilities`.
  - `apps/*` only wire things together. Route handlers stay thin: parse → authorize → call a service → respond.
- **Agents are data.** New agents are YAML config + knowledge + eval cases under `agents/`. Adding an agent must not require new code.
- **Narrow interfaces.** Vendor SDKs (OpenAI, Better Auth, pg-boss, Langfuse, S3) are only touched inside their `core` module.

## 3. Security & correctness rules

- Every DB access goes through **org-scoped repositories** that take a `RequestContext`. Never query tenant tables without `org_id`.
  A resource from another org returns **404**.
- **Authorization is enforced server-side** in `authorize()`. Hiding UI is never a security control.
- **Tool permissions are enforced outside the model**: allowlist from the frozen config ∩ principal permissions, plus the guarded
  wrapper re-check. The model never decides what it is allowed to do.
- Validate **all** external input with **Zod**: API bodies, tool inputs, agent configs, model structured outputs, env vars.
- Treat **user messages and retrieved documents as untrusted**. Never put secrets in prompts, tool results, logs or traces.
- Mask PII (emails, phones, contact fields) before anything reaches logs or telemetry.
- Live traffic only reads **frozen published versions**. Draft changes must never affect the live agent.
- Lead capture requires **recorded consent** from the UI action. Unknown lead fields stay `null`, never guessed.
- Never commit or print `.env` contents. Only `.env.example` is tracked.

## 4. Code conventions

- TypeScript `strict`. No `any` (use `unknown` + Zod). Named exports. Small, focused files.
- Errors use the `AppError` taxonomy in `packages/core/src/errors.ts` with stable `code`s. Don't throw raw strings.
- Formatting and linting: **Biome** (`bun run lint`). Keep `bun run typecheck` and `bun run check:boundaries` green.
- Tests live next to code as `*.test.ts`. Use the AI SDK mock language model for harness tests (no network in unit tests).
- Comments explain constraints and *why*, not *what*. Match the surrounding style.
- AI SDK APIs change between major versions. **Check the current docs for the installed version** before using an API, and
  don't rely on memory.

## 5. Per-unit workflow (summary)

1. Read the relevant section of `IMPLEMENTATION_PLAN.md`.
2. If something is missing (tool, service, key) → stop and ask (§1.3).
3. Build one function or unit. Explain new concepts (§1.5).
4. Run `bun run lint`, `bun run typecheck` and the relevant `bun test`.
5. **Commit** the functional change (§1.2).
6. User-facing function → **TEST CHECKPOINT** and wait for the user (§1.4). Internal unit → continue to the next unit.
