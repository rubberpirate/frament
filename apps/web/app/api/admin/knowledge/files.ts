import { AppError } from "@repo/core";

export const MAX_UPLOAD_FILES = 20;

/** Collects the selected knowledge files from a multipart form. Empty picker rows are ignored. */
export function uploadFilesFromForm(form: FormData): File[] {
  const files = form
    .getAll("file")
    .filter((value): value is File => value instanceof File && value.name.trim() !== "");
  if (files.length === 0) {
    throw new AppError("VALIDATION_FAILED", "collectionId and at least one file are required");
  }
  if (files.length > MAX_UPLOAD_FILES) {
    throw new AppError("VALIDATION_FAILED", `Upload at most ${MAX_UPLOAD_FILES} files at once`);
  }
  return files;
}
