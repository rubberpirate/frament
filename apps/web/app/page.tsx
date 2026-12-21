import Link from "next/link";
import s from "./landing.module.css";

const CUSTOMERS = ["Northwind", "Globex", "Initech", "Hooli", "Vandelay"];

const PRODUCTS = [
  {
    name: "Orbitly Monitor",
    text: "Uptime and latency checks from 14 regions, with alerts that know about your deploys.",
  },
  {
    name: "Orbitly Trace",
    text: "Follow one request through every service and queue, down to the slow SQL query.",
  },
  {
    name: "Orbitly Guard",
    text: "Spot credential stuffing and abusive clients, then rate-limit them at the edge.",
  },
];

export default function Home() {
  return (
    <div className={s.page}>
      <section className={s.hero}>
        <header className={s.nav}>
          <Link href="/" className={s.logo}>
            Orbitly
          </Link>
          <nav className={s.links} aria-label="Main">
            <a href="#products">Products</a>
            <a href="#assistant">Assistant</a>
            <Link href="/admin">Admin</Link>
          </nav>
          <div className={s.navActions}>
            <Link href="/sign-in" className={`${s.btn} ${s.btnLight} ${s.btnSm}`}>
              Sign in
            </Link>
            <a href="#assistant" className={`${s.btn} ${s.btnPrimary} ${s.btnSm}`}>
              Talk to us
            </a>
          </div>
        </header>

        <div className={s.heroBody}>
          <h1 className={s.title}>See every API call before your customers do.</h1>
          <p className={s.lede}>
            Orbitly monitors uptime, traces requests across services and blocks abusive traffic, all from one
            place.
          </p>
          <div className={s.ctas}>
            <a href="#assistant" className={`${s.btn} ${s.btnPrimary}`}>
              Ask the Orbitly assistant
            </a>
            <a href="#products" className={`${s.btn} ${s.btnLight}`}>
              See the products
            </a>
          </div>
        </div>

        <div className={s.trust}>
          <p>
            Trusted by 1,200+
            <br />
            engineering teams.
          </p>
          <ul aria-label="Customers">
            {CUSTOMERS.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </div>

        <AssistantPreview />
      </section>

      <section id="products" className={s.products}>
        <h2>Three products, one timeline.</h2>
        <ol>
          {PRODUCTS.map((p, i) => (
            <li key={p.name}>
              <span className={s.index}>0{i + 1}</span>
              <h3>{p.name}</h3>
              <p>{p.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <footer className={s.footer}>
        <span>© 2026 Orbitly, Inc. A fictional company for the agent harness demo.</span>
        <Link href="/admin">Admin console</Link>
      </footer>
    </div>
  );
}

/** Static preview of the support & sales agent. Phase 4 replaces it with the live chat. */
function AssistantPreview() {
  return (
    <div id="assistant" className={s.preview}>
      <div className={s.window}>
        <div className={s.titlebar}>
          <span>Orbitly assistant</span>
          <span className={s.badge}>Published v3</span>
        </div>
        <div className={s.chat}>
          <p className={s.user}>We&apos;re 40 engineers on Datadog. Can someone show me Orbitly Trace?</p>
          <div className={s.agent}>
            <p>
              Happy to set that up. Orbitly Trace follows a request through every service and queue, and the
              Team plan covers up to 50 engineers <sup>[1]</sup>. Migrating from Datadog usually takes a day
              with our importer <sup>[2]</sup>.
            </p>
            <p>Want me to book a demo? I&apos;ll need your work email and your consent to contact you.</p>
            <div className={s.consent}>
              <span>Share my details with Orbitly sales</span>
              <span className={s.fakeBtn}>I agree</span>
            </div>
          </div>
        </div>
        <div className={s.composer}>Ask about pricing, setup or your account…</div>
      </div>

      <aside className={s.trace} aria-label="Run trace">
        <h3>Run trace</h3>
        <dl>
          <div>
            <dt>Steps</dt>
            <dd>2 of 5</dd>
          </div>
          <div>
            <dt>Tool calls</dt>
            <dd>knowledge.search</dd>
          </div>
          <div>
            <dt>Sources</dt>
            <dd>pricing.md, migrate-datadog.md</dd>
          </div>
          <div>
            <dt>Latency</dt>
            <dd>1.8 s</dd>
          </div>
          <div>
            <dt>Intent</dt>
            <dd>sales · demo request</dd>
          </div>
        </dl>
      </aside>
    </div>
  );
}
