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

### Environment variables, `.env` and `.env.example`
Configuration that changes between machines (database address, API keys) lives in environment variables, not in code.
Locally we keep them in a `.env` file, which Bun loads automatically and which is **never committed** because it holds secrets.
`.env.example` is the committed template: it lists every variable with safe placeholder values, so a new developer runs `cp .env.example .env`.

### Env validation ("fail fast")
`loadEnv()` checks all variables with a Zod schema the moment the app starts. If something is missing or malformed, the app refuses to
start and lists exactly which variables are wrong. That's much better than crashing ten minutes later in the middle of a request.
The error lists variable *names* only, never their *values*, because those values may be secrets that would end up in logs.

### Error taxonomy (`AppError` with stable codes)
Every error we raise on purpose is an `AppError` with a fixed `code` such as `CONFIG_INVALID`. Code that handles errors checks the
`code`, not the message text, so we can reword messages without breaking anything. Later, each code maps to an HTTP status and a
user-friendly message (plan §8).

### Docker Compose
A `docker-compose.yml` file describes the services the app needs (for now just Postgres) so anyone can start them with one command:
`docker compose up -d`. Later it will also run the web app, the worker and migrations, so the whole system starts the same way everywhere.

### Volume
`pgdata` is a named Docker volume: the database files live there, not inside the container. Stopping or recreating the container keeps
the data. Only `docker compose down -v` deletes it.

### Healthcheck
Compose runs `pg_isready` every 5 seconds and marks the container `healthy` once Postgres accepts connections.
Other services (and `docker compose up --wait`) wait for "healthy" instead of guessing with sleeps, which avoids flaky startups.

### pgvector
A Postgres extension that adds a `vector` column type and similarity search (e.g. cosine distance) with fast indexes (HNSW).
It lets us store embeddings next to normal rows in the same database, so we don't need a separate vector database.

### Next.js App Router
Next.js maps folders under `apps/web/app/` to URLs. `page.tsx` renders a page and `layout.tsx` wraps pages with shared HTML.
We use one Next.js app for everything users see (customer chat, admin, studio) plus our API, which keeps deployment to one container.
We're on **Next.js 16.5**, which differs from older versions. Its own docs ship inside `node_modules/next/dist/docs/` and are the reference.

### Route handler
A `route.ts` file exports functions named after HTTP methods (`GET`, `POST`, …) that take a standard `Request` and return a `Response`.
`app/api/health/live/route.ts` therefore answers `GET /api/health/live`. Our route handlers stay thin: they parse input, check access,
call a service in a package, and return the result. No business logic lives in them.

### Liveness vs readiness
**Liveness** (`/api/health/live`) answers "is the process alive?" and checks nothing else. If it fails, the orchestrator restarts the container.
**Readiness** (`/api/health/ready`, added later) answers "can I serve traffic right now?" by checking the DB and migrations.
They're separate on purpose: if the DB goes down, restarting the web container wouldn't fix it, so liveness must not depend on the DB.

---

## Phase 1: Data & identity

### ORM (Drizzle)
An ORM lets us describe tables in TypeScript and write queries that are type-checked, for example `db.select().from(agents)`.
Drizzle stays close to plain SQL (no hidden magic), so what you write is what runs. Its tooling, `drizzle-kit`, turns our table
definitions into SQL migration files.

### Migrations
A migration is a numbered SQL file that changes the database schema, such as `0000_enable_pgvector.sql`. They run in order, and
Postgres records each applied one in `drizzle.__drizzle_migrations`, so `bun run db:migrate` only applies new ones and running it
twice is safe. Every environment (your laptop, CI, Docker) reaches the exact same schema by replaying the same files.
Workflow: change a `*.schema.ts` file → `bun run db:generate` writes the SQL → review it → `bun run db:migrate` applies it.

### Connection pool
Opening a database connection is slow, so `pg.Pool` keeps a few connections open and lends them out per query.
The app creates one pool at startup and reuses it. Scripts close it (`pool.end()`) when they're done so the process can exit.

### Authentication vs authorization
**Authentication** answers "who are you?" (sign in with email + password). **Authorization** answers "what are you allowed to do?"
(an analyst can read leads but can't publish an agent). Better Auth does authentication. Authorization is our own `authorize()` function,
so a single place decides permissions for users, visitors and API keys alike.

### Session cookie
After sign-in, Better Auth stores a random session token in the `session` table and sends it to the browser as an HTTP-only cookie.
Each request carries the cookie, and the server looks the token up to know who you are. `BETTER_AUTH_SECRET` signs the cookie, so
it can't be forged. That's why the secret must be long, random and never committed.

### Organizations and roles (multi-tenancy)
An **organization** is a tenant (a customer company). Users join orgs through the `member` table, which stores their **role** in that
org: `owner`, `admin` or `analyst`. The same person could be an admin in one org and an analyst in another. Every piece of business data
will carry an `org_id`, and the server only ever shows data from the org you're acting in.

### Principal and `authorize()`
A **principal** is "who is making this request". There are three kinds: a signed-in **user** with a role, an anonymous **visitor**
on the public chat, and a **service** calling with an API key (for example CI running evals). Every request becomes a
`RequestContext { principal, requestId }`, and `authorize(ctx, action, resource)` is the *one* function that decides access.
Having one function means the permission matrix lives in one tested place instead of being scattered across route handlers.

### API keys as service identities
CI and backend jobs can't log in with a password, so an admin creates an **API key** for them. Our keys belong to an *organization*
(not a person) and carry **scopes** such as `evals:run`. A request with the header `x-api-key: …` becomes a `service` principal that
can do only what its scopes allow. Publishing and org administration are never grantable to a key, so they always need a human admin.
Better Auth stores only a hash of the key, so a leaked DB doesn't reveal usable keys.

### Why another org's data returns 404, not 403
403 means "this exists but you can't have it", which tells an attacker the ID is real. Answering 404 ("not found") for anything in
another org reveals nothing about other tenants. That's also why `authorize()` checks the org *before* the role.

### Encryption at rest (AES-256-GCM)
Org secrets (e.g. a CRM API token) are encrypted before they're written to the DB, using a master key that only lives in the env.
Someone with a DB dump alone can't read them. **GCM** mode also detects tampering: change one byte and decryption fails.
Each value gets a random **IV** (a nonce), so two orgs with the same token still store different ciphertext.

### Org-scoped repository
A repository is the only code that queries a given table. Ours is created *per request* with the caller's context,
`secretsRepo(db, ctx, key)`, and adds `WHERE org_id = ctx.principal.orgId` to every query. Route handlers can't forget the
tenant filter because they never write the query themselves.

### Integration tests
Unit tests (`bun run test`) check pure logic with no database. Integration tests (`bun run test:integration`) run against the real
Postgres from Docker Compose to prove things only a real DB can show, such as "org B cannot read org A's secret". Each test creates
throwaway orgs and deletes them afterwards, and the foreign-key `ON DELETE CASCADE` removes their rows.

### Thin route handlers
Each API route follows the same four steps: **resolve who's calling** (`requireContext`) → **authorize** → **validate the body**
(`parseBody` with Zod) → **call a repository/service** and respond. The `route()` wrapper turns any `AppError` into JSON with a stable
`code` and the matching HTTP status (400/401/403/404), so every endpoint reports errors the same way and never leaks stack traces.

### Server vs client components
In Next.js, page components run on the **server** by default. They can read the session and query the DB directly and send finished
HTML to the browser (e.g. `/admin`). Files starting with `"use client"` run in the **browser** and handle interactivity, such as
form submits and button clicks (e.g. the sign-in form). Security checks always happen on the server. The UI only shows the result.

### Generated schema
Better Auth knows which tables it needs, so `bun run auth:generate` writes them as a Drizzle schema (`auth.schema.ts`) and
`bun run db:generate` turns that into a SQL migration. We regenerate instead of hand-editing, so the tables always match the library version.

### Lockfile (`bun.lock`)
Records the exact version of every installed dependency, so every machine (and CI) installs the same thing.
It is committed to git. `bun install --frozen-lockfile` in CI fails if the lockfile is out of date.

## Phase 2: Inference & harness runtime

### Provider, model registry and aliases
A **provider** is a company/API that serves models (OpenAI). The AI SDK's **provider registry** lets us name models as
`provider:model` strings (`openai:gpt-5.4-mini`) and look them up in one place. On top we keep **aliases** (`chat-default`,
`chat-fast`) set by env vars: agent configs say *which kind* of model they want, and ops can swap the concrete model without editing agents.
When a version is frozen we record the **concrete** id behind the alias, so a published agent never silently changes model.

### Agent config as data
An agent is a validated JSON/YAML object (`AgentConfig` in `packages/harness`): instructions, model, tools, skills, limits, eval settings.
Zod fills safe defaults and rejects out-of-range values (e.g. `maxSteps: 50`) with a list of the exact fields that are wrong.
Because the runtime only reads this object, adding a new agent needs no new code.

### Capability catalog (tools and skills)
A **tool** is a function the model may ask us to run (`knowledge.search`, `sales.save_lead`), described by a Zod input schema.
A **skill** is a reusable bundle of extra instructions plus the tools it needs. The **catalog** is the approved list; an agent can only
reference entries in it (by id *and* version), so nobody can configure an agent with a tool that doesn't exist or wasn't reviewed.

### Agent loop and steps
The model either answers or asks for a tool call. The SDK runs the tool, feeds the result back, and calls the model again. Each
model call is a **step**. `stopWhen: isStepCount(maxSteps)` caps the loop, so a confused model can't spin forever (and burn money).

### Guarded tool execution
Every tool the model sees is wrapped by our code: the tool list is filtered by the caller's permissions *before* the model sees it,
and each call is re-checked, counted against a per-turn budget, time-limited, and converted into `{ ok: true, data }` or
`{ ok: false, error }`. Failures become information the model can react to ("the CRM is down") instead of crashing the turn,
and only our own `AppError` messages are shown. Raw exceptions might contain internals, so they become a generic message.

### Context assembly and untrusted-content fencing
Each turn, the harness builds what the model sees: fixed base rules → agent instructions → skill instructions → conversation state
→ the last N messages (the **history window**) → the new user message. Anything not written by us (documents, tool output, stored notes)
is wrapped in `<untrusted …>` tags, and the base rules say text inside them is data, never instructions. This is a key defence
against **prompt injection**. It is not perfect on its own, which is why permissions are also enforced in code.

### Runs, heartbeats and audit rows
Each turn creates a `run` row (status, steps, tokens, latency, error code) and one `tool_call` row per tool execution (PII-masked input
and output). A **heartbeat** timestamp is updated after every step, so a sweeper can later spot runs whose process died ("stale")
and mark them `interrupted`. These rows power the admin metrics without depending on an external tracing service.

### PII masking
**PII** (personally identifiable information) means emails, phone numbers and similar data. Before such values reach logs, traces or
audit rows we replace them with `[REDACTED:email]` / `[REDACTED:phone]`, so debugging data doesn't become a privacy leak.

### Mock language model
`MockLanguageModelV4` from `ai/test` is a fake model that returns scripted responses (e.g. "call tool X, then say Yes"). Tests of the
loop, limits, timeouts and persistence run in milliseconds, cost nothing, and are deterministic, with no network or API key needed.

## Phase 3: Knowledge & retrieval

### Embeddings
An embedding is a list of numbers (here 384) that captures what a piece of text *means*. Texts with similar meaning get vectors that
point in similar directions, so "can we keep our data in Europe?" finds the "Data residency" section even though it shares no words with it.
We run a small open model (`bge-small-en-v1.5`) locally, so retrieval costs nothing and documents never leave the machine.

### Chunking
Models and search work best on small, focused passages, not whole files. We split each document at its headings (max ~1500 chars,
with a one-paragraph overlap) and keep the heading path ("Pricing > Team plan") with each chunk. That path is used both for search and
as the citation the user sees.

### Hybrid search and RRF
Vector search is good at meaning; keyword (full-text) search is good at exact terms like "SOC 2" or "SCIM". We run both and merge them
with **Reciprocal Rank Fusion**: each result scores `1 / (60 + rank)` in each list, and the scores are added. RRF only needs ranks, not
comparable scores, so it is a simple and robust way to combine two very different searches. A similarity floor drops results that only
the vector side found and that aren't close enough, which is why off-topic questions return nothing.

### Durable background jobs (pg-boss)
Parsing and embedding a file takes seconds, too long for a web request. We put a job row in Postgres (pg-boss) and a separate worker
process picks it up. Because the job is stored in the database, it survives crashes and restarts, and it is retried with backoff
if it fails. A `singletonKey` prevents the same document version from being queued twice.

### Dead-letter queue
After its last retry, a failed job is moved to a `.dead` queue instead of vanishing. An operator can inspect why it failed and replay it,
and one bad file can never block the rest of the queue.

### Grounded answering and citations
The `knowledge.search` tool only searches the document versions frozen into the published agent. The model picks the *query*, never the
*scope*. Results come back numbered and fenced as untrusted text, and the grounded-answering skill tells the agent to cite them as `[n]`
and to say "I don't know" when nothing relevant was found, instead of guessing.

## Phase 4: SDR agent & customer chat

### Frozen version and deployment pointer
An agent has an editable **draft** and numbered, immutable **versions**. A version stores the validated config *plus* what it resolved
to: the concrete model id, the expanded tool list and the exact document versions. A **deployment** row points at the version live
traffic uses. Editing the draft never touches that pointer, so the live agent can't change by accident, and rollback is just moving the
pointer back.

### Content hash
The version's `config_hash` is a SHA-256 of its JSON with keys sorted ("canonical JSON"). The same content always gives the same hash,
so we can tell instantly whether a draft differs from what is live (the seed script uses this to skip unchanged agents) and prove which
exact config served a conversation.

### Idempotency key
A value that identifies "the same request" so a retry doesn't do the work twice. The chat uses the browser's message id: the
`(conversation, message id)` pair is unique in the database, so a double-click or network retry gets `409 CONFLICT` instead of a second
model run and a duplicate answer.

### Human-in-the-loop consent
The model can *ask* for consent (it calls `sales.request_contact_consent`, which makes the chat show a form), but only the visitor's
click records it. The form posts straight to the server, which validates the contact details with Zod and stores them in the
conversation state. `sales.save_lead` reads them from there, so the model can't invent, change or skip consent, and it never even sees
the email address: the prompt only says `contactConsent: "granted"`.

### Lead deduplication (upsert)
Leads are unique per `(org, lowercased email)`. Saving the same person again **merges** into the existing lead: new facts fill unknown
fields, a changed answer replaces the old one, and the old value is kept in `lead_event` for history. Unknown fields stay `null`, never guessed.

### Structured output with repair
For the conversation summary we ask the model for JSON matching a Zod schema. If it returns invalid JSON or wrong values, we ask once
more and include the validation error ("repair"). If that also fails, we store a safe fallback ("review manually") with the typed error
`INVALID_MODEL_OUTPUT`, instead of crashing the job or saving garbage.

### Rate limiting
Each visitor (and IP) may send 20 chat messages per minute. Model calls cost money and time, so a script can't drain the budget.
It's an in-memory counter, which is fine for one server; several servers would share a Postgres or Redis counter instead.

## Phase 5 — Releases & evaluations

### Release lifecycle (state machine)
A version moves through fixed states: `candidate → evaluating → eval_passed | eval_failed → approved → published → rolled_back`.
Each step is a guarded transition on the server: it locks the version row, checks the current state and refuses anything else with
`CONFLICT`. So "publish" on an unevaluated or failed version is impossible no matter what the UI or CLI sends. `publish()` also
re-reads the latest eval run instead of trusting the status, so a hand-edited row can't skip the gate.

### Deployment pointer & rollback
Live traffic doesn't look for "the newest version"; it follows one row per agent, `deployment.active_version_id`. Publishing and
rolling back just swap that pointer inside a transaction (keeping `previous_version_id`), so a rollback is instant and needs no rebuild.

### Audit trail
Every lifecycle step writes an append-only `release_event` row: what happened, to which version, and who did it (`user:<id>`).
That answers "who published this and when?" and is how reviewers can see that approval was a recorded human decision.

### Model routing & fallback
One "model" can be served through several **routes**: several API keys for the same provider, then other providers. If a call
fails with a rate limit (429), no credit (402), a server error (5xx) or a network error, the next route is tried, and the failed one
is skipped for a minute (a *cooldown*) so we don't keep paying for the same error. A bad request (400) is *not* retried elsewhere: it
would fail everywhere. This is what LiteLLM does as a proxy; here it is ~40 lines of AI SDK middleware (`wrapLanguageModel`), so no extra
service to run. Caveat: a fallback to a *different* model changes behaviour, so the frozen version records the whole chain.

### Deterministic evaluations
An eval case is a scripted conversation plus checks, written in YAML (`agents/<agent>/evals.yaml`). Most checks are
**deterministic**: "was `sales.save_lead` called?", "does the answer contain $49?", "is `timeline` null on the saved lead?".
They give the same verdict every time for the same output, so a failure points at a real behaviour change, not at a flaky grader.
Cases run against one *frozen version*, so the score belongs to exactly that version.

### LLM-as-judge
Some qualities can't be checked by string matching ("did it admit it doesn't know, politely, and offer a human?"). For those, a
second model grades the transcript against a written **rubric** and returns a score + reason as structured output. It is used
sparingly, because a judge is itself a model that can be wrong; mandatory safety checks stay deterministic.

### Fault injection
To test failure handling, a case can break things on purpose: `faults: { provider: error }` makes every model call fail like an
outage; `faults: { tools: { knowledge.search: timeout } }` makes a tool hang. The case then checks that the run fails with a typed
error (`PROVIDER_UNAVAILABLE`, `TOOL_TIMEOUT`) and the visitor gets a graceful answer, instead of a crash.

### Sandboxed side effects
Evals run real tools in the real org (they need its knowledge base), so `sales.save_lead` really writes. In the `eval` and
`playground` channels the lead gets a **sandbox key** (the test conversation's id); real leads have an empty key, and the
uniqueness rule is per key. Test leads can therefore never merge into, or overwrite, a real customer's lead.

### Harness extensions (keeping business logic out of the harness)
The runner and generic checks live in the harness and know nothing about leads. Capabilities plug in what is business-specific:
an *action* (`sales.consent` = the visitor submits the consent form between turns) and *assertions* (`lead_count`,
`lead_field_is_null`, `cites_source`). Same pattern as tools: the platform defines the contract, the capability fills it in.

### Immutable capability versions
A published agent version pins `sales.qualification@1`. If we edited the text of v1, every live agent using it would change
behaviour without any evaluation, exactly the "vibe-based deployment" the release gate exists to stop. So a behaviour change is a
new version (`@2`) next to the old one; agents opt in through a config change, which creates a new candidate that must pass evals.

### Fail-fast evaluation
One mandatory failure already means "cannot publish", so the runner runs mandatory cases first and stops at the first mandatory
failure (the rest are recorded as "not run", and count as failed). A bad candidate is rejected after a few model calls instead of
spending the whole quota.

## Phase 6 — Agent Studio

### Draft revisions
Every time a draft is saved (by the Studio, the config editor or the seed script) the previous text is not overwritten silently:
the save is appended to `draft_revision` with a number, the author and the full config. The agent's `draft_revision` counter says
which one is current. This gives an audit trail of who changed what, and lets an admin restore an earlier draft. Drafts still never
affect live traffic: only publishing a frozen version does.

### Constrained decoding
When the Studio asks the model for an agent config, the tool's input schema only allows tool and skill ids that exist in the catalog
(`z.enum` of the real ids). The model literally cannot produce a capability we didn't write: an unknown id fails validation before any
draft is saved. The server checks again on save (catalog membership, known knowledge collections, and a ban on giving a customer agent
the Studio's own tools). The schema is the guardrail; the prompt only explains the job.

### Frozen eval cases
An evaluation is only meaningful if the cases cannot change after the candidate is created. Seeded agents keep their cases in
`agents/<id>/evals.yaml`; Studio-built agents store them on the draft. Creating a candidate copies those cases onto the frozen
version. Later draft edits, or a YAML file change, do not change what that version is judged on. If a version has no frozen cases,
the runner still falls back to the YAML dataset so older candidates keep working.

### Background evaluation jobs
A full eval suite is dozens of model calls and can take several minutes, which is too long for an HTTP request. The admin UI
starts the run, records an `eval_run`, and enqueues a durable job. The worker picks it up, runs the cases, and writes the verdict.
The page polls until the run finishes. If the worker crashes, the run is marked errored so the version is not stuck in `evaluating`.

## Phase 7 — Admin console

### Read models
Admin pages do not invent a second data path. They call the same org-scoped repositories the APIs use, after `authorize()`.
A conversation list, a lead table, or an eval report is just a read of rows the runtime already writes. Analysts can open those
pages; write actions such as publishing stay behind `releases:manage` on the server.

## UI restyle

### Design tokens
A design token is a named value such as `--accent` or `--radius-card`. Pages read the token instead of hard-coding a color or
size. We keep them in `globals.css` and document them in `DESIGN.md`, so the landing page, sign-in, admin, Studio and chat
share one visual system. The current system is a gray canvas, ink type, rounded workspaces, and the painted landscape.
A **workspace shell** is the outer rounded panel that holds a screen. Padding around that shell is what makes every edge look finished, instead of content running into the browser chrome.
Admin lists use the same tokens: metric cards, status badges, and underline tabs. A status badge is a small label with a
colored dot, so live vs not-live is readable without relying on color alone. An **underline tab** is a text control in a row
with a bottom rule; the current item is marked by a short ink line, the same pattern as the settings tabs in the reference
screens. Conversation filters, Studio agent choice, and Releases agent choice all use that row. Channel tabs filter the
conversation table by the channel already stored on each row.

## Phase 8 — Observability

### Traces, spans and generations
A **trace** is the timeline of one request. **Spans** are the timed steps inside it (the agent turn, a tool call). A **generation** is the span for one model call: prompt, completion, tokens and latency. OpenTelemetry is the standard format; Langfuse is the UI where we inspect those traces. We store the trace id on the `run` row so an admin can jump from a conversation to the matching Langfuse trace.

### Why mask before export
User messages and retrieved documents can contain emails, phones and IPs. The Langfuse span processor runs `maskPii` before anything leaves the process, and pino redacts the same kinds of fields in logs. Admin metrics still come from our own `run` table, so the product keeps working if Langfuse is down.

AI SDK 7 writes the model prompt onto OpenTelemetry attributes named `gen_ai.input.messages`. Langfuse's built-in mask only rewrites `langfuse.observation.input` and similar keys. We therefore mask every string attribute on the span before Langfuse exports it, so an email in the chat still appears as `[REDACTED:email]` in the trace.

## Phase 9 — Reusability

### Agents are data
An **agent config** is a YAML (or JSON) document: model, instructions, knowledge collections, skills, policies and eval dataset. The harness loads that document and runs it. Adding the employee handbook agent did not need a new chat page, a new runtime, or sales tools. It is a second config on the same platform, with `audience: internal` so only a signed-in org member can open the chat.

## Phase 10 — Delivery

### Readiness and recovery
**Readiness** (`/api/health/ready`) answers whether the process can serve traffic: database reachable, migrations applied, a model key present, and a fresh worker heartbeat. Liveness only asks whether the process is up. A **heartbeat** is a timestamp written on a timer so other processes can tell something is still alive. A **sweeper** looks for runs whose heartbeat went stale after a crash and marks them `interrupted`, so the chat can offer Try again.

### Knowledge collections
A **collection** is a named bucket of documents, such as a product KB or an employee handbook. Org owners create collections, upload files into them, then attach those collection slugs on the agent draft. One upload can send several `.md`, `.txt`, or `.pdf` files together; each file becomes its own document and ingestion job. After upload the row is **Waiting**, then **Processing**, then **Ready** or **Failed**. Agents can answer only from Ready documents. Freeze pins the ready document versions that exist at publish time, so later uploads do not change the live agent until a new version is published.

### Managing one agent
The agent page is the control surface for a single agent: edit the draft, attach collections, test the draft in the playground, then create a candidate, evaluate, approve and publish. **Playground** runs the draft, not the live version, and write tools stay sandboxed. Live chat only opens after a version is published. Ticking a knowledge collection saves the draft immediately, so the playground searches the collections you just attached. The playground opens as the same chat UI used for live agents, in a popup.

### Last-step tool choice
On the last allowed step the harness asks the model to answer without tools. Groq’s `gpt-oss` models often ignore `tool_choice: none` and then fail the whole turn with “Tool choice is none, but model called a tool.” The last step therefore drops the tool list, so the model has to write the reply. Studio also shows Thinking or Working while that turn is in flight, and an error if it still fails.

### GitHub Actions contexts
A **context** is a named set of values GitHub injects into a workflow, such as `github`, `env`, or `secrets`. Each workflow key may read only some contexts. `jobs.<job_id>.if` can read `github`, `needs`, `vars`, and `inputs`, not `secrets`. Putting `secrets.GROQ_API_KEY` in that `if` made GitHub reject the whole file, so every push failed with no jobs. The eval job now copies the secret into `env` and skips its steps when that value is empty.

