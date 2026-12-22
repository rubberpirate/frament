import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createFsBlobStore, createLocalEmbedder, isAppError, knowledgeRepo, retrieve } from "@repo/core";
import { adminCtx, createTestOrgs, db } from "./helpers.ts";

const blobDir = join(tmpdir(), `kb-${crypto.randomUUID()}`);
const deps = {
  db,
  blobs: createFsBlobStore(blobDir),
  embedder: createLocalEmbedder("Xenova/bge-small-en-v1.5"),
};
const enc = (s: string) => new TextEncoder().encode(s);

const DOCS = {
  "security.md": `# Security & compliance

## Certifications
Orbitly holds a SOC 2 Type II report, renewed every year, and is ISO 27001 certified.

## Data residency
Customers on the Enterprise plan can keep all telemetry in the EU (Frankfurt) region.`,
  "pricing.md": `# Pricing

## Team plan
The Team plan costs $49 per engineer per month and covers up to 50 engineers.

## Enterprise plan
Enterprise pricing is custom and includes SSO, audit logs and a 99.99% uptime SLA.`,
  "pto.md": `# Paid time off

Employees get 25 days of paid time off per year, plus public holidays.`,
};

let orgA = "";
let orgB = "";
let cleanup: () => Promise<unknown>;
const versions: Record<string, string> = {};

beforeAll(async () => {
  const orgs = await createTestOrgs(2);
  [orgA = "", orgB = ""] = orgs.ids;
  cleanup = orgs.cleanup;

  const kb = knowledgeRepo(deps, adminCtx(orgA));
  const collectionId = await kb.ensureCollection("kb", "Orbitly KB");
  for (const [fileName, text] of Object.entries(DOCS)) {
    const { versionId } = await kb.registerUpload({ collectionId, fileName, bytes: enc(text) });
    await kb.ingest(versionId);
    versions[fileName] = versionId;
  }
}, 120_000);

afterAll(async () => {
  await cleanup();
  await rm(blobDir, { recursive: true, force: true });
});

describe("knowledge collections", () => {
  test("an admin can create a kebab-case collection; a bad slug or an analyst cannot", async () => {
    const kb = knowledgeRepo(deps, adminCtx(orgA));
    const id = await kb.createCollection("sales-playbook", "Sales playbook");
    expect((await kb.listCollections()).some((c) => c.id === id && c.slug === "sales-playbook")).toBe(true);
    const bad = await kb.createCollection("Sales Playbook", "Sales").catch((e: unknown) => e);
    expect(isAppError(bad) && bad.code).toBe("VALIDATION_FAILED");
    const analyst = knowledgeRepo(deps, {
      principal: { kind: "user", userId: "a", orgId: orgA, role: "analyst" },
      requestId: "t",
    });
    const denied = await analyst.createCollection("other", "Other").catch((e: unknown) => e);
    expect(isAppError(denied) && denied.code).toBe("FORBIDDEN");
  });
});

describe("knowledge ingestion", () => {
  test("ingests into ready versions with heading-aware chunks", async () => {
    const version = await knowledgeRepo(deps, adminCtx(orgA)).getVersion(versions["security.md"] ?? "");
    expect(version).toMatchObject({
      status: "ready",
      chunkCount: 2,
      embeddingModel: "local:Xenova/bge-small-en-v1.5",
    });
  });

  test("re-uploading identical content reuses the version; changed content creates a new one", async () => {
    const kb = knowledgeRepo(deps, adminCtx(orgA));
    const collectionId = await kb.ensureCollection("kb", "Orbitly KB");
    const same = await kb.registerUpload({ collectionId, fileName: "pto.md", bytes: enc(DOCS["pto.md"]) });
    expect(same).toEqual({ versionId: versions["pto.md"] ?? "", created: false });
    const changed = await kb.registerUpload({
      collectionId,
      fileName: "pto.md",
      bytes: enc("# PTO\n\n30 days."),
    });
    expect(changed.created).toBe(true);
    // Not ingested yet, so the frozen set still points at the old version.
    expect(await kb.readyVersionIds([collectionId])).toContain(versions["pto.md"] ?? "");
  });

  test("marks a version failed when its file cannot be parsed", async () => {
    const kb = knowledgeRepo(deps, adminCtx(orgA));
    const collectionId = await kb.ensureCollection("kb", "Orbitly KB");
    const { versionId } = await kb.registerUpload({ collectionId, fileName: "empty.txt", bytes: enc("   ") });
    await expect(kb.ingest(versionId)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
    expect(await kb.getVersion(versionId)).toMatchObject({
      status: "failed",
      error: "empty.txt has no extractable text",
    });
  });

  test("rejects unsupported file types", async () => {
    const kb = knowledgeRepo(deps, adminCtx(orgA));
    const collectionId = await kb.ensureCollection("kb", "Orbitly KB");
    await expect(
      kb.registerUpload({ collectionId, fileName: "a.docx", bytes: enc("x") }),
    ).rejects.toMatchObject({
      code: "VALIDATION_FAILED",
    });
  });
});

describe("hybrid retrieval", () => {
  const all = () => Object.values(versions);

  test("finds exact terms and meaning, best match first", async () => {
    const soc2 = await retrieve(db, adminCtx(orgA), deps.embedder, {
      documentVersionIds: all(),
      query: "Is Orbitly SOC 2 compliant?",
      topK: 3,
    });
    expect(soc2[0]).toMatchObject({
      docTitle: "Security & compliance",
      headingPath: "Security & compliance > Certifications",
    });

    const price = await retrieve(db, adminCtx(orgA), deps.embedder, {
      documentVersionIds: all(),
      query: "how much does it cost for a team of 30 engineers",
      topK: 3,
    });
    expect(price[0]?.headingPath).toBe("Pricing > Team plan");
  });

  test("returns nothing for unrelated questions", async () => {
    const results = await retrieve(db, adminCtx(orgA), deps.embedder, {
      documentVersionIds: all(),
      query: "best lasagna recipe",
      topK: 3,
    });
    expect(results).toEqual([]);
  });

  test("only searches the given document versions", async () => {
    const results = await retrieve(db, adminCtx(orgA), deps.embedder, {
      documentVersionIds: [versions["pto.md"] ?? ""],
      query: "SOC 2 report",
      topK: 3,
    });
    expect(results.every((r) => r.docTitle === "Paid time off")).toBe(true);
  });

  test("never returns another org's chunks, even with their version ids", async () => {
    const results = await retrieve(db, adminCtx(orgB), deps.embedder, {
      documentVersionIds: all(),
      query: "SOC 2",
      topK: 3,
    });
    expect(results).toEqual([]);
  });
});
