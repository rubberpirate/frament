import { describe, expect, test } from "bun:test";
import { MAX_UPLOAD_FILES, uploadFilesFromForm } from "./files.ts";

function formWith(files: File[]) {
  const form = new FormData();
  form.set("collectionId", "col-1");
  for (const file of files) form.append("file", file);
  return form;
}

describe("uploadFilesFromForm", () => {
  test("returns every selected file", () => {
    const files = uploadFilesFromForm(
      formWith([
        new File(["# A"], "a.md", { type: "text/markdown" }),
        new File(["# B"], "b.md", { type: "text/markdown" }),
      ]),
    );
    expect(files.map((file) => file.name)).toEqual(["a.md", "b.md"]);
  });

  test("rejects an empty selection", () => {
    expect(() => uploadFilesFromForm(formWith([]))).toThrow("at least one file");
  });

  test("rejects a batch over the limit", () => {
    const files = Array.from(
      { length: MAX_UPLOAD_FILES + 1 },
      (_, i) => new File(["x"], `doc-${i}.md`, { type: "text/markdown" }),
    );
    expect(() => uploadFilesFromForm(formWith(files))).toThrow(`at most ${MAX_UPLOAD_FILES}`);
  });
});
