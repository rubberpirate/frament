import { expect, test } from "bun:test";
import { documentStatusLabel, documentStatusTone, isDocumentBusy } from "./status.ts";

test("knowledge status labels are plain language", () => {
  expect(documentStatusLabel("pending")).toBe("Waiting");
  expect(documentStatusLabel("processing")).toBe("Processing");
  expect(documentStatusLabel("ready")).toBe("Ready");
  expect(documentStatusLabel("failed")).toBe("Failed");
  expect(documentStatusTone("ready")).toBe("ok");
  expect(documentStatusTone("failed")).toBe("error");
  expect(isDocumentBusy("pending")).toBe(true);
  expect(isDocumentBusy("ready")).toBe(false);
});
