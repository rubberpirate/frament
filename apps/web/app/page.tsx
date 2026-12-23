import Link from "next/link";
import s from "./landing.module.css";

const PILLARS = [
  {
    name: "Agent Studio",
    text: "Describe the agent you need. Studio drafts a validated config from approved tools, skills and knowledge only.",
  },
  {
    name: "Guarded runtime",
    text: "One harness runs every agent. Step limits, timeouts and permission checks live in code, outside the model.",
  },
  {
    name: "Evaluated releases",
    text: "Each version is frozen, run against its eval cases and approved before it goes live. A bad release rolls back.",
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
      <header className={s.nav}>
        <Link href="/" className={s.logo}>
          <span className="mark" aria-hidden="true">
            ✳
          </span>
          Agent Foundation
        </Link>
        <nav className={s.links} aria-label="Main">
          <a href="#how">How it works</a>
          <a href="#studio">Studio</a>
          <Link href="/c/orbitly/sdr-support">Live chat</Link>
          <Link href="/admin">Admin</Link>
        </nav>
        <div className={s.navActions}>
          <Link href="/sign-in" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`}>
            Sign in
          </Link>
          <Link href="/admin" className={`${s.btn} ${s.btnPrimary} ${s.btnSm}`}>
            Open Studio
          </Link>
        </div>
      </header>

      <section className={s.hero}>
        <div className={s.heroCopy}>
          <p className="kicker">Agent Foundation</p>
          <h1 className={`${s.title} ditherTitle`}>Describe an agent. Ship it with guardrails.</h1>
          <p className={s.lede}>
            Build support, sales and internal knowledge agents from plain-language descriptions. Every version
            is tested, approved and reversible.
          </p>
          <div className={s.ctas}>
            <Link href="/admin" className={`${s.btn} ${s.btnPrimary}`}>
              Create an agent
            </Link>
            <a href="#how" className={`${s.btn} ${s.btnGhost}`}>
              See how it works
            </a>
          </div>
        </div>
        <StudioPreview />
      </section>

      <section className={s.landscape} aria-label="Landscape">
        <blockquote className={s.quote}>
          <p>
            Studio drafts the agent. The runtime enforces the rules. A version goes live only after it passes
            evaluation.
          </p>
          <footer>Agent Foundation · Orbitly demo</footer>
        </blockquote>
      </section>

      <section id="how" className={s.features}>
        <div className={s.featuresHead}>
          <h2>From a brief to a published agent</h2>
          <p>One runtime. Many agents. No new code per agent.</p>
        </div>
        <ol className={s.bento}>
          {PILLARS.map((p) => (
            <li key={p.name}>
              <h3>{p.name}</h3>
              <p>{p.text}</p>
            </li>
          ))}
        </ol>
        <p className={s.demoNote}>
          The demo agents serve Orbitly, a fictional API-observability startup: a support and sales agent for
          its website, and an employee handbook agent, both running on the same runtime.
        </p>
      </section>

      <footer className={s.footer}>
        <span>Agent Foundation · Hooman Digital engineering assessment</span>
        <Link href="/admin">Admin console</Link>
      </footer>
    </div>
  );
}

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
