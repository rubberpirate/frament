import { AppError } from "../errors.ts";

export const SUPPORTED_TYPES = ["text/markdown", "text/plain", "application/pdf"] as const;
export type SupportedType = (typeof SUPPORTED_TYPES)[number];

export type ParsedDocument = { title: string; markdown: string };

export function mimeTypeFor(fileName: string): SupportedType {
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "md" || ext === "markdown") return "text/markdown";
  if (ext === "txt") return "text/plain";
  if (ext === "pdf") return "application/pdf";
  throw new AppError("VALIDATION_FAILED", `Unsupported file type: .${ext}`);
}

/** Turns an uploaded file into markdown-ish text. A Docling sidecar could replace this for complex layouts. */
export async function parseDocument(
  bytes: Uint8Array,
  mimeType: SupportedType,
  fileName: string,
): Promise<ParsedDocument> {
  let text: string;
  if (mimeType === "application/pdf") {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await getDocumentProxy(bytes);
    text = (await extractText(pdf, { mergePages: true })).text;
  } else {
    text = new TextDecoder().decode(bytes);
  }

  const markdown = text.replace(/\r\n/g, "\n").trim();
  if (!markdown) throw new AppError("VALIDATION_FAILED", `${fileName} has no extractable text`);
  const h1 = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim();
  return { title: h1 ?? fileName.replace(/\.[^.]+$/, ""), markdown };
}
