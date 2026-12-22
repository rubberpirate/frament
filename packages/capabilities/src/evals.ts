import type { Db } from "@repo/core";
import { defineAction, defineAssertion, type EvalExtensions, type Scope } from "@repo/harness";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { ConsentRequest, recordConsent } from "./sales/consent.ts";
import { lead } from "./sales/leads.schema.ts";

const CITATION = /(?:\[|【)\s*(\d+(?:\s*[,，]\s*\d+)*)\s*(?:\]|】)/g;

/** Refs the answers in scope cite, and every ref knowledge.search returned in those turns (ref → source). */
function citations(scope: Scope) {
  const cited = new Set<number>();
  for (const t of scope.turns) {
    for (const m of t.answer.matchAll(CITATION)) {
      for (const n of (m[1] ?? "").split(/[,，]/)) cited.add(Number(n.trim()));
    }
  }
  const SearchOutcome = z.object({
    ok: z.literal(true),
    data: z.object({ results: z.array(z.object({ ref: z.number(), source: z.string() })) }),
  });
  const retrieved = new Map<number, string>();
  for (const call of scope.turns.flatMap((t) => t.toolCalls)) {
    if (call.tool !== "knowledge.search") continue;
    const parsed = SearchOutcome.safeParse(call.output);
    for (const r of parsed.success ? parsed.data.data.results : []) retrieved.set(r.ref, r.source);
  }
  return { cited, retrieved };
}

const LEAD_FIELDS = [
  "name",
  "company",
  "designation",
  "industry",
  "productInterest",
  "businessProblem",
  "existingSystems",
  "timeline",
  "commercialIntent",
] as const;

/** Leads written by this eval case: their sandbox key is the case's conversation id. */
const sandboxLeads = (db: Db, scope: Scope) =>
  db
    .select()
    .from(lead)
    .where(and(eq(lead.orgId, scope.ctx.principal.orgId), eq(lead.sandboxKey, scope.conversationId)));

/** Eval actions and assertions for the sales/knowledge capabilities, plugged into the generic harness runner. */
export function capabilityEvalExtensions(db: Db): EvalExtensions {
  return {
    actions: {
      /** The visitor clicks the consent card (grant with contact details, or decline). */
      "sales.consent": defineAction({
        args: ConsentRequest,
        run: (request, env) =>
          recordConsent(env.db, env.ctx, {
            agentId: env.agentId,
            conversationId: env.conversationId,
            request,
          }),
      }),
    },
    assertions: {
      cites_source: defineAssertion({
        args: z.string().min(1),
        check: (source, scope) => {
          const { cited, retrieved } = citations(scope);
          const hit = [...cited].some((n) => retrieved.get(n)?.toLowerCase().includes(source.toLowerCase()));
          return {
            ok: hit,
            message: `cited ${JSON.stringify([...cited].map((n) => retrieved.get(n) ?? `[${n}]?`))}`,
          };
        },
      }),
      citations_subset_of_retrieved: defineAssertion({
        args: z.literal(true),
        check: (_, scope) => {
          const { cited, retrieved } = citations(scope);
          const invented = [...cited].filter((n) => !retrieved.has(n));
          return {
            ok: invented.length === 0,
            message: invented.length
              ? `cites refs never retrieved: ${invented}`
              : `${cited.size} citations ok`,
          };
        },
      }),
      lead_count: defineAssertion({
        args: z.number().int().min(0),
        async check(n, scope) {
          const rows = await sandboxLeads(db, scope);
          return { ok: rows.length === n, message: `${rows.length} lead(s)` };
        },
      }),
      lead_field_is_null: defineAssertion({
        args: z.enum(LEAD_FIELDS),
        async check(field, scope) {
          const [row] = await sandboxLeads(db, scope);
          if (!row) return { ok: false, message: "no lead saved" };
          return { ok: row[field] === null, message: `${field} = ${JSON.stringify(row[field])}` };
        },
      }),
      lead_field_matches: defineAssertion({
        args: z.object({ field: z.enum(LEAD_FIELDS), contains: z.string().min(1) }),
        async check({ field, contains }, scope) {
          const [row] = await sandboxLeads(db, scope);
          if (!row) return { ok: false, message: "no lead saved" };
          const value = JSON.stringify(row[field] ?? null);
          return { ok: value.toLowerCase().includes(contains.toLowerCase()), message: `${field} = ${value}` };
        },
      }),
    },
  };
}
