import Link from "next/link";
import s from "./landing.module.css";

const STACK = ["Vercel AI SDK", "Postgres + pgvector", "Better Auth", "Langfuse", "Bun"];

const PILLARS = [
  {
    name: "Agent Studio",
    text: "Describe the agent you need. Studio drafts a validated config from approved tools, skills and knowledge only. It never writes code.",
  },
  {
    name: "Guarded runtime",
    text: "One harness runs every agent with step limits, timeouts and permission checks enforced in code, outside the model.",
  },
  {
    name: "Evaluated releases",
    text: "Each version is frozen, run against its eval cases and approved before it goes live. A bad release rolls back in one click.",
  },
];

const RELEASE = [
  { label: "Draft", state: "done" },
  { label: "Candidate", state: "done" },
  { label: "Evaluation · 21/22", state: "done" },
  { label: "Approval", state: "current" },
  { label: "Published", state: "todo" },
] as const;

export default function Home() {
  return (
    <div className={s.page}>
      <section className={s.hero}>
        <header className={s.nav}>
          <Link href="/" className={s.logo}>
            Agent Foundation
          </Link>
          <nav className={s.links} aria-label="Main">
            <a href="#how">How it works</a>
            <a href="#studio">Studio</a>
            <Link href="/admin">Admin</Link>
          </nav>
          <div className={s.navActions}>
            <Link href="/sign-in" className={`${s.btn} ${s.btnLight} ${s.btnSm}`}>
              Sign in
            </Link>
            <Link href="/admin" className={`${s.btn} ${s.btnPrimary} ${s.btnSm}`}>
              Open Studio
            </Link>
          </div>
        </header>

        <div className={s.heroBody}>
          <h1 className={s.title}>Describe an agent. Ship it with guardrails.</h1>
          <p className={s.lede}>
            Build support, sales and internal knowledge agents from plain-language descriptions. Every version
            is tested, approved and reversible.
          </p>
          <div className={s.ctas}>
            <Link href="/admin" className={`${s.btn} ${s.btnPrimary}`}>
              Create an agent
            </Link>
            <a href="#how" className={`${s.btn} ${s.btnLight}`}>
              See how it works
            </a>
          </div>
        </div>

        <div className={s.trust}>
          <p>
            Built on proven
            <br />
            open infrastructure.
          </p>
          <ul aria-label="Technology">
            {STACK.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>

        <StudioPreview />
      </section>

      <section id="how" className={s.products}>
        <h2>One runtime. Many agents. No new code per agent.</h2>
        <ol>
          {PILLARS.map((p, i) => (
            <li key={p.name}>
              <span className={s.index}>0{i + 1}</span>
              <h3>{p.name}</h3>
              <p>{p.text}</p>
            </li>
          ))}
        </ol>
        <p className={s.demoNote}>
          The demo agents serve <strong>Orbitly</strong>, a fictional API-observability startup: a support and
          sales agent for its website, and an employee handbook agent, both running on the same runtime.
        </p>
      </section>

      <footer className={s.footer}>
        <span>Agent Foundation · Hooman Digital engineering assessment</span>
        <Link href="/admin">Admin console</Link>
      </footer>
    </div>
  );
}

/** Static preview of Agent Studio; the real Studio arrives in Phase 6. */
function StudioPreview() {
  return (
    <div id="studio" className={s.preview}>
      <div className={s.window}>
        <div className={s.titlebar}>
          <span>Agent Studio · Orbitly Support</span>
          <span className={s.badge}>Draft v4</span>
        </div>
        <div className={s.chat}>
          <p className={s.user}>
            Create a support agent that answers product questions and qualifies visitors who request a demo.
          </p>
          <div className={s.agent}>
            <p>
              Here&apos;s a draft. It only uses approved tools, and lead capture requires the visitor&apos;s
              consent.
            </p>
            <pre className={s.code}>
              {`name: Orbitly Support
audience: public
model: chat-default
knowledge: [orbitly-kb]
skills: [grounded-answering, lead-qualification]
tools: [knowledge.search, sales.save_lead, support.escalate]
policies: { maxSteps: 5, requireCitations: true }`}
            </pre>
          </div>
        </div>
        <div className={s.composer}>Ask Studio to change instructions, tools or knowledge…</div>
      </div>

      <aside className={s.trace} aria-label="Release v4">
        <h3>Release v4</h3>
        <ol className={s.steps}>
          {RELEASE.map((r) => (
            <li key={r.label} data-state={r.state}>
              {r.label}
            </li>
          ))}
        </ol>
        <p className={s.failNote}>1 non-mandatory case failed: “unknown pricing tier”.</p>
      </aside>
    </div>
  );
}
