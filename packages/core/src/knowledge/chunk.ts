export type Chunk = { ordinal: number; headingPath: string; content: string };

/** ~350 tokens: well inside the local embedding model's 512-token window, small enough to cite precisely. */
const MAX_CHARS = 1500;

/**
 * Heading-aware chunking: splits markdown into sections by heading, then packs paragraphs into chunks of at most
 * MAX_CHARS. Each chunk carries its heading path ("Pricing > Team plan") so search and citations keep context.
 * When a section needs several chunks, the next one starts with the previous paragraph (overlap) so an answer
 * spanning the boundary is still retrievable.
 */
export function chunkMarkdown(markdown: string): Chunk[] {
  const chunks: Chunk[] = [];
  const headings: string[] = [];
  let paragraphs: string[] = [];

  const flush = () => {
    const headingPath = headings.filter(Boolean).join(" > ");
    let current: string[] = [];
    const emit = () => {
      if (current.length) chunks.push({ ordinal: chunks.length, headingPath, content: current.join("\n\n") });
    };
    for (const p of paragraphs.flatMap(splitLong)) {
      if (current.length && [...current, p].join("\n\n").length > MAX_CHARS) {
        emit();
        const last = current.at(-1) ?? "";
        current = last.length + p.length + 2 <= MAX_CHARS ? [last] : [];
      }
      current.push(p);
    }
    emit();
    paragraphs = [];
  };

  let lines: string[] = [];
  const endParagraph = () => {
    const text = lines.join("\n").trim();
    if (text) paragraphs.push(text);
    lines = [];
  };

  for (const line of markdown.split("\n")) {
    const heading = /^(#{1,6})\s+(.+)$/.exec(line.trim());
    if (heading?.[1] && heading[2]) {
      endParagraph();
      flush();
      const level = heading[1].length;
      headings.length = level - 1;
      headings[level - 1] = heading[2].trim();
    } else if (!line.trim()) {
      endParagraph();
    } else {
      lines.push(line);
    }
  }
  endParagraph();
  flush();
  return chunks;
}

/** A single paragraph longer than MAX_CHARS (e.g. PDF text without blank lines) is split on sentence boundaries. */
function splitLong(paragraph: string): string[] {
  if (paragraph.length <= MAX_CHARS) return [paragraph];
  const parts: string[] = [];
  let current = "";
  for (const sentence of paragraph.match(/[^.!?\n]+[.!?]*\s*/g) ?? [paragraph]) {
    if (current && current.length + sentence.length > MAX_CHARS) {
      parts.push(current.trim());
      current = "";
    }
    current += sentence.length > MAX_CHARS ? sentence.slice(0, MAX_CHARS) : sentence;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
