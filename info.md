HOOMAN DIGITAL / ENGINEERING ASSESSMENT
AI application foundation
& agent harness
Timebox: · 16–24 focused hours
Stack: Candidate’s choice · AI-assisted development permitted
01 / Objective
Build a lightweight, reusable foundation for AI applications. Demonstrate its value by creating a
support and sales development (SDR) agent for a technology startup, together with a conversational
agent creation interface. We assess engineering judgment, product thinking and working software,
not the volume of code.
02 / Architecture
Layer Responsibility
Application Core Reusable inference, identity, storage, knowledge, execution and quality
capabilities.
Agent Harness Configuration, context, tools, skills, state and controlled execution.
Application Layer Agent Studio, customer chat and administration.
Deployment Configuration, packaging, CI/CD and operational reliability.
03 / Engineering approach
Integrate mature libraries rather than rebuilding foundational infrastructure. Keep business logic
outside Core. Use narrow interfaces and a modular repository. Future model serving, fine-tuning
and enterprise governance require design boundaries only, not implementations.
2 calendar days
hooman.digital / Candidate assignment 2
HOOMAN DIGITAL / ENGINEERING ASSESSMENT
Build the foundation
04 / Application Core
• Inference: unified model interface with one working provider.
• Identity and security: established authentication, organization isolation, basic roles, secret
management and input validation.
• Execution: configurable agent runtime, multi-step workflows, typed tools, reusable skills,
execution limits and error handling.
• Data: knowledge ingestion and retrieval, persistent conversation state, storage and artifacts.
• Quality: logs, traces, latency, model usage, evaluations and versioning.
• Delivery: reproducible installation, configuration and automated tests.
05 / Agent harness
Define agents through validated, versionable configuration: model, instructions, knowledge sources,
approved tools and skills, execution policies and evaluation dataset. Assemble context, validate
structured outputs and enforce tool permissions outside the model. Keep the runtime independent of
the business application.
06 / Conversational Agent Studio
An administrator should be able to describe an agent in natural language and generate a structured
configuration. For example: “Create a support agent that answers product questions and qualifies
visitors who request a demo.”
• Create and modify instructions, model, knowledge, tools and skills through conversation.
• Preview and edit configuration; test in a playground.
• Save drafts, run evaluations, publish an approved version and restore an earlier version.
The builder must select from approved capabilities, not generate and execute arbitrary code. A
visual workflow builder is not required.
hooman.digital / Candidate assignment 3
HOOMAN DIGITAL / ENGINEERING ASSESSMENT
Build the reference product
07 / AI Support & SDR Agent
Use a fictional startup with a realistic knowledge base or public company information. The agent
should provide useful support before asking for contact details.
• Answer product and service questions with source references; acknowledge unknown information
and escalate unresolved requests.
• Understand intent and context across turns; identify business requirements and relevant products.
• Ask contextual qualification questions and collect contact details only with consent when follow-up
is appropriate.
• Persist structured leads, conversation summaries and recommended next actions. Validate inputs
and prevent duplicate leads.
08 / Expected customer journey
Visitor asks a question → agent retrieves knowledge → answers and understands intent → visitor
requests follow-up → agent obtains consent and contact details → validated lead is saved →
administrator reviews the conversation and next action.
Lead schema: name, email, company, designation, industry, product interest, business problem,
existing systems, timeline, commercial intent, consent, summary and next action. Unknown fields
must remain unknown. Support must remain available without contact capture.
09 / User interfaces
Customer: clean chat experience connected to the published agent.
Administrator: basic overview metrics, agent configuration, conversations, leads, knowledge,
evaluations, releases and settings. Prioritize functional pages over visual polish.
10 / Reusability challenge
Create a second lightweight employee knowledge agent with different instructions and knowledge,
without sales tools. Demonstrate that it uses the same runtime and does not require a separate
frontend or duplicated infrastructure.
hooman.digital / Candidate assignment 4
HOOMAN DIGITAL / ENGINEERING ASSESSMENT
Quality, security & delivery
11 / Evaluations and releases
Integrate Langfuse or an equivalent platform for traces, model generations, tool calls, prompt
versions, latency, usage and evaluation scores. Protect personal information in telemetry.
Create at least 20 representative cases covering knowledge accuracy, groundedness, unknown
answers, intent, qualification, contact validation, consent, tool authorization, context continuity,
prompt injection, failures and duplicate prevention. Use deterministic assertions where possible;
model judges may supplement them.
Release lifecycle: Draft → Candidate → Evaluation → Approval → Publication → Monitoring →
Rollback. Freeze the complete agent configuration, not only the prompt. Demonstrate a failed
mandatory evaluation blocking publication and a rollback. Draft edits must not alter the live agent.
12 / Security and reliability
Distinguish administrators, analysts, public visitors and backend service identities. Enforce
organization and resource access server-side. Test cross-organization denial, unauthorized tool
calls and protection of secrets. Treat user messages and retrieved content as untrusted.
Demonstrate controlled handling of provider, retrieval and tool failures; invalid model output;
duplicate requests; restarts and interrupted workflows. Persist state and document recovery
guarantees and limitations.
13 / Deployment and technology
Provide Docker Compose, environment examples, migrations, health checks, automated tests, CI,
evaluation execution, release artifacts and installation/upgrade instructions. A hosted deployment is
optional; paid infrastructure is not required.
References: LiteLLM, PydanticAI, LangGraph, Temporal or persisted jobs, Better
Auth/Keycloak/OIDC, Langfuse, OpenTelemetry, Docling, PostgreSQL/pgvector, React/TypeScript
and GitHub Actions. These are candidates, not mandatory dependencies. Explain choices, licensing
and operational footprint.