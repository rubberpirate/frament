# Agent Foundation

A reusable AI application foundation and agent harness. Agents are versioned configuration, knowledge, and evaluation cases. The same runtime serves a public support and sales agent, an internal employee handbook agent, and Agent Studio.

This repository is the Hooman Digital engineering assessment implementation.

## What it does

- Answers product questions from uploaded documents, with numbered citations.
- Qualifies visitors who ask for a follow-up, then collects contact details only after they submit a consent form.
- Saves validated leads, conversation summaries, and a recommended next action.
- Lets an admin describe an agent in Studio, edit the draft, test it, evaluate a frozen version, approve it, publish it, and roll back.
- Keeps organizations isolated. A resource from another organization returns 404.

Live chat always reads a published version. Draft edits do not change the live agent.

## Architecture

Dependencies point in one direction:

```
apps/web, apps/worker  ->  packages/capabilities  ->  packages/harness  ->  packages/core
```

| Layer | Responsibility |
|---|---|
| `packages/core` | Models, auth, database, knowledge, jobs, telemetry. No sales or lead logic. |
| `packages/harness` | Agent config, context, tool permissions, execution limits, conversations, releases, eval runner. |
| `packages/capabilities` | Knowledge search, lead consent, escalation, Studio tools and skills. |
| `apps/web` | Public chat, admin console, Studio, HTTP APIs. |
| `apps/worker` | Document ingestion, evaluations, conversation summaries, recovery of interrupted runs. |
| `agents/` | Seed agent YAML, knowledge files, and eval datasets. |

Approved tools and skills:

| Id | Purpose |
|---|---|
| `knowledge.search` | Hybrid search over the agent's attached collections. |
| `knowledge.grounded_answering` | Answer from retrieved passages and cite sources. |
| `sales.request_contact_consent` | Show the consent card. |
| `sales.save_lead` | Save a lead after recorded consent. |
| `sales.qualification` | Qualification plus the two sales tools. |
| `support.escalate` | Hand an unresolved request to a person. |
| `support.escalation` | Escalation skill. |
| `studio.*` | Studio builder tools. Customer agents cannot use these. |

Studio can only select from this catalog. It cannot generate or run arbitrary code.

## Requirements

- [Bun](https://bun.sh) 1.4.5
- Docker and Docker Compose
- A model provider key. Groq is the default.

The web app is started with Bun scripts and runs on the Node runtime. Install packages and run scripts with Bun.

## Quick start with Docker Compose

1. Copy the environment file and set a model key:

```bash
cp .env.example .env
```

2. Edit `.env`:

- Set `GROQ_API_KEY` (or `OPENROUTER_API_KEY` / `TOKENROUTER_API_KEY`).
- Replace `BETTER_AUTH_SECRET` with at least 32 characters.
- Replace `SECRETS_MASTER_KEY` with a base64 value that decodes to exactly 32 bytes.

```bash
openssl rand -base64 32
```

3. Start the stack:

```bash
docker compose up --build
```

Compose starts Postgres, runs migrations and seed data, ingests the Orbitly knowledge bases, freezes the seed agents, and publishes them when a model key is present. The web app listens on [http://localhost:3000](http://localhost:3000). Use `localhost`, not `127.0.0.1`.

4. Check health:

```bash
curl http://localhost:3000/api/health/live
curl http://localhost:3000/api/health/ready
```

Liveness means the web process is up. Readiness also requires the database, current migrations, a model key, and a fresh worker heartbeat.

## Local development

Start Postgres, then run the app and worker on the host:

```bash
cp .env.example .env
# set GROQ_API_KEY and the two secrets as above
docker compose up -d postgres
bun install
bun run db:migrate
bun run seed
bun run kb:seed
bun run scripts/ingest-pending.ts
bun run agents:seed
```

In one terminal:

```bash
bun run worker
```

In another:

```bash
bun run dev
```

`kb:seed` queues ingestion jobs. `scripts/ingest-pending.ts` processes pending documents immediately so you can freeze agents before the worker is up. The worker is still required for later uploads, evaluations started from the admin UI, summaries, and recovery.

To publish the seed agents from the terminal:

```bash
bun run eval sdr-support
bun run release sdr-support approve 1
bun run release sdr-support publish 1

bun run eval employee-knowledge
bun run release employee-knowledge approve 1
bun run release employee-knowledge publish 1
```

Use the version number printed by `bun run release <agent> status`.

## Seed accounts

These accounts are for local use only. The password for every seed user is `password1234`.

| Email | Organization | Role |
|---|---|---|
| `admin@orbitly.test` | Orbitly | owner |
| `analyst@orbitly.test` | Orbitly | analyst |
| `admin@globex.test` | Globex | owner |

Sign in at [http://localhost:3000/sign-in](http://localhost:3000/sign-in).

## How to use the product

### Customer chat

| Agent | URL | Who can open it |
|---|---|---|
| Orbitly Assistant | [http://localhost:3000/c/orbitly/sdr-support](http://localhost:3000/c/orbitly/sdr-support) | Anyone. Public audience. |
| Orbitly Handbook | [http://localhost:3000/c/orbitly/employee-knowledge](http://localhost:3000/c/orbitly/employee-knowledge) | A signed-in Orbitly member. Internal audience. |

A typical support and sales visit:

1. Ask a product question, for example the Business plan price.
2. The answer cites the source document.
3. Ask for a demo.
4. Answer the qualification questions.
5. Submit the consent card. Contact details are collected on that form, not typed into the chat.
6. The lead appears under Admin, Leads.

Support stays available if the visitor declines consent. Unknown lead fields stay empty.

An unpublished agent returns 404 on the chat URL.

### Admin console

Open [http://localhost:3000/admin](http://localhost:3000/admin) after signing in.

| Page | Path | Use |
|---|---|---|
| Overview | `/admin` | Counts and the latest completed eval pass rate. |
| Agents | `/admin/agents` | Open an agent to test the draft, edit config, and run the release steps. |
| Studio | `/admin/studio` | Create or change an agent by describing it. |
| Knowledge | `/admin/knowledge` | Create collections and upload documents. |
| Conversations | `/admin/conversations` | Transcripts, channel, intent, and summary. |
| Leads | `/admin/leads` | Saved leads and consent details. |
| Evaluations | `/admin/evaluations` | Eval run reports. |
| Releases | `/admin/releases` | Candidate, eval, approve, publish, rollback. |
| Settings | `/admin/settings` | Members, API keys, organization secrets. |

Owners and admins can write. Analysts can read conversations, leads, metrics, and evaluations, chat, and run evaluations. Analysts cannot edit agents, knowledge, or releases.

### Knowledge

1. Open Knowledge.
2. Create a collection. Note the slug.
3. Choose that collection under Upload into.
4. Upload one or more `.md`, `.markdown`, `.txt`, or `.pdf` files.
5. Wait until each document is Ready. Waiting or Processing means ingestion is still running. Failed shows the error on the row.

Agents search only Ready documents. Attach the collection slug on the agent draft. Publishing freezes the Ready document versions that exist at that moment. Later uploads do not change the live agent until a new version is published.

### Studio

Studio needs the `studio-builder` agent in the current organization. `bun run agents:seed` installs it for Orbitly.

1. Open Studio and choose New agent, or select an existing draft.
2. Describe the agent, for example: create a support agent that answers product questions and qualifies visitors who request a demo.
3. Tick the knowledge collections the agent should search. Each tick saves the draft immediately.
4. Open Test in playground. The popup uses the same chat UI as live chat and talks to the draft. Write tools stay in a sandbox and do not create real leads.
5. Add eval cases if the agent needs its own dataset.
6. Create a candidate, run evaluation, approve, then publish.

You can also manage the same draft from the agent page: collections, config JSON, eval cases, playground, and release actions.

### Release lifecycle

```
Draft -> Candidate -> Evaluation -> Approval -> Publication -> Rollback
```

1. Create a candidate. This freezes the config, model, tools, skills, and knowledge versions.
2. Run evaluation. A version passes only when every mandatory category passes and the pass rate is at least the configured threshold. Seed agents use `0.85`.
3. Approve a version that passed.
4. Publish. Live chat switches to that version.
5. Roll back to an earlier published version if needed.

A failed evaluation blocks publication. Draft changes after a candidate is created do not alter that frozen version.

## Command line

| Command | Purpose |
|---|---|
| `bun run lint` | Biome check. |
| `bun run typecheck` | TypeScript check. |
| `bun run test` | Unit tests. No database or network. |
| `bun run test:integration` | Integration tests. Needs Postgres. |
| `bun run check` | Lint, typecheck, layer boundaries, and unit tests. |
| `bun run db:migrate` | Apply migrations. |
| `bun run seed` | Create Orbitly, Globex, and seed users. |
| `bun run kb:seed` | Register Orbitly knowledge files and queue ingestion. |
| `bun run agents:seed` | Save seed agent drafts and create candidates. |
| `bun run eval <agent> [version]` | Evaluate a frozen version. Exit code 1 on failure. |
| `bun run eval <agent> [version] --only id1,id2` | Run selected cases. Does not record a release-gate result. |
| `bun run release <agent> status` | List versions. |
| `bun run release <agent> approve\|publish <n>` | Approve or publish a version. |
| `bun run release <agent> rollback [n]` | Roll back. |
| `bun run release <agent> artifact <n>` | Print the published release artifact. |
| `bun run kb:search "<query>"` | Search the Orbitly knowledge base. |
| `bun run worker` | Start the background worker. |

The eval and release CLIs act as the Orbitly admin.

## Configuration

All variables are listed in `.env.example` and validated at boot. Do not commit `.env`.

| Variable | Meaning |
|---|---|
| `APP_URL` | Public base URL. Default `http://localhost:3000`. |
| `BETTER_AUTH_SECRET` | Session signing secret. At least 32 characters. |
| `SECRETS_MASTER_KEY` | Encrypts organization secrets. Base64, 32 bytes. |
| `GROQ_API_KEY` | Default chat provider. Comma-separated keys are allowed. |
| `OPENROUTER_API_KEY`, `TOKENROUTER_API_KEY` | Optional alternate providers. |
| `MODEL_CHAT_DEFAULT`, `MODEL_CHAT_FAST` | `provider:model` ids, or a comma-separated fallback chain. |
| `MODEL_EMBED_DEFAULT` | Local embedding model. Downloaded once and cached. |
| `DATABASE_URL` | Postgres URL. Compose overrides this inside containers. |
| `BLOB_DIR` | Uploaded files and release artifacts. |
| `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL` | Optional tracing. Export is skipped when either key is empty. |

A rate-limited or unavailable model route falls through to the next key or model in the chain.

## Adding an agent

Agents are data. A new agent does not need new application code.

1. Create `agents/<slug>/agent.yaml` with model, instructions, knowledge collection slugs, skills, policies, and evaluation settings.
2. Add knowledge files and, if needed, `agents/<slug>/evals.yaml`.
3. Load the draft, freeze a candidate, evaluate, approve, and publish.

`agents/sdr-support` is the public Orbitly Assistant. `agents/employee-knowledge` is the internal handbook agent. Both use the same chat page and runtime. The handbook agent has no sales tools.

Eval cases for Studio-built agents can live on the draft. Seed datasets live in `agents/<datasetId>/evals.yaml`. The SDR dataset has 26 cases covering knowledge, unknown answers, qualification, consent, tool authorization, prompt injection, retrieval failures, and escalation.

## Security and tenancy

- Every tenant query is scoped by organization. Cross-organization access returns 404.
- Authorization is enforced on the server. Hiding a button is not a permission check.
- Tool access is the intersection of the frozen agent config and the caller's permissions. The model does not grant itself tools.
- API bodies, tool inputs, agent configs, and environment variables are validated with Zod.
- User messages and retrieved documents are treated as untrusted.
- Emails, phone numbers, and contact fields are masked before logs and traces.
- Lead capture requires the visitor to submit the consent form.
- Service API keys can carry limited scopes. Publishing and organization administration need a signed-in admin.

## Reliability

- Conversation state, messages, leads, and runs are stored in Postgres.
- Resending the same message id is rejected, so a retry does not create a duplicate turn.
- The worker writes a heartbeat. Readiness fails if that heartbeat goes stale.
- If a web process dies mid-turn, the recovery sweeper marks the run `interrupted` after the heartbeat timeout. The chat then offers Try again.
- Document ingestion, evaluations, and summaries run as durable Postgres jobs and can be retried after a restart.

Limits: an interrupted turn is not resumed from the last tool call. The visitor retries the message. Playground and eval leads are sandboxed and do not appear as live leads.

## Tests and CI

```bash
bun run check
docker compose up -d postgres
bun run db:migrate
bun run test:integration
```

GitHub Actions runs lint, typecheck, boundary checks, unit tests, migrations, and integration tests. The eval job runs `sdr-support` and `employee-knowledge` when the repository secret `GROQ_API_KEY` is set. A separate job builds the Docker image.

## Upgrade

1. Pull the new code.
2. Update `.env` if `.env.example` added variables.
3. Rebuild and start:

```bash
docker compose up --build
```

The migrate service applies new migrations before web and worker start. Postgres data and uploaded files stay in the Compose volumes `pgdata` and `blobs`.

To reset local Compose data:

```bash
docker compose down -v
```

That deletes the database and blob volumes.

## Repository layout

```
agents/                 Seed configs, knowledge, eval datasets
apps/web/               Next.js chat, admin, Studio, APIs
apps/worker/            Background jobs
packages/core/          Platform services
packages/harness/       Agent runtime and releases
packages/capabilities/  Business tools and skills
scripts/                Seed, eval, release, migrate
tests/integration/      Database and isolation tests
docker-compose.yml      Postgres, migrate, web, worker
.env.example            Environment template
```

## Technology

| Concern | Choice |
|---|---|
| Runtime and tests | Bun |
| Web | Next.js App Router, React |
| Models and tool calling | Vercel AI SDK |
| Default chat models | Groq `openai/gpt-oss-120b` and `openai/gpt-oss-20b` |
| Embeddings | Local `Xenova/bge-small-en-v1.5` |
| Database | PostgreSQL 17 with pgvector |
| ORM and migrations | Drizzle |
| Auth | Better Auth, organizations, API keys |
| Jobs | pg-boss |
| Validation | Zod |
| Logs | pino |
| Traces | OpenTelemetry to Langfuse, optional |
| Lint | Biome |

## License notes

The application code in this repository is assessment work. Third-party libraries keep their own licenses, including MIT or Apache-2.0 for Bun, Next.js, the AI SDK, Better Auth, Drizzle, pg-boss, Zod, and Biome. Groq, OpenRouter, TokenRouter, and Langfuse Cloud are commercial services.
