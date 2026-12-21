import { afterAll, expect, test } from "bun:test";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseDocument } from "../knowledge/parse.ts";
import { createFsBlobStore } from "./blob-store.ts";

const root = join(tmpdir(), `blobs-${crypto.randomUUID()}`);
const store = createFsBlobStore(root);
afterAll(() => rm(root, { recursive: true, force: true }));

test("stores, reads and deletes blobs by key", async () => {
  await store.put("org1/docs/a.md", new TextEncoder().encode("# Hello"));
  expect(new TextDecoder().decode((await store.get("org1/docs/a.md")) ?? new Uint8Array())).toBe("# Hello");
  await store.delete("org1/docs/a.md");
  expect(await store.get("org1/docs/a.md")).toBeNull();
});

test("rejects keys that try to escape the root", async () => {
  for (const key of ["../etc/passwd", "/abs", "a/../../b", ""]) {
    await expect(store.get(key)).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  }
});

test("parseDocument takes the title from the first H1, else the file name", async () => {
  const md = await parseDocument(
    new TextEncoder().encode("intro\n\n# Pricing\n\ntext"),
    "text/markdown",
    "p.md",
  );
  expect(md.title).toBe("Pricing");
  const txt = await parseDocument(new TextEncoder().encode("plain"), "text/plain", "notes.txt");
  expect(txt.title).toBe("notes");
  await expect(parseDocument(new Uint8Array(), "text/plain", "empty.txt")).rejects.toMatchObject({
    code: "VALIDATION_FAILED",
  });
});
