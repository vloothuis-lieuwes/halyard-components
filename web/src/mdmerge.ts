/*
 * Writes an edited Markdown document back so that the top-level blocks the
 * user did not change keep their original text. Only the changed run of
 * blocks is serialized again. Without this, one typed character would
 * rewrite every list marker, emphasis and table of the text in the
 * editor's own style, and the server would store a change the user did
 * not make (core 6.5).
 */

/** A top-level block of a document, as the merge sees it. */
export interface MergeBlock {
  eq(other: MergeBlock): boolean;
}

/** The text an editor loaded, its top-level blocks, and where each block's source is in the text. */
export interface MergeSource<B extends MergeBlock> {
  text: string;
  blocks: readonly B[];
  /** The UTF-16 range of each block in text, in order. */
  ranges: readonly (readonly [number, number])[];
}

/**
 * The Markdown for blocks: src.text when they equal src.blocks, else the
 * original text of the unchanged blocks at the start and the end, and
 * serialize for the changed run between them.
 */
export function mergeMarkdown<B extends MergeBlock>(src: MergeSource<B>, blocks: readonly B[], serialize: (run: readonly B[]) => string): string {
  const old = src.blocks;
  const n = old.length;
  const m = blocks.length;
  let p = 0;
  while (p < n && p < m && old[p]!.eq(blocks[p]!)) p++;
  let s = 0;
  while (s < n - p && s < m - p && old[n - 1 - s]!.eq(blocks[m - 1 - s]!)) s++;
  if (p === n && p === m) return src.text;
  const head = p > 0 ? src.text.slice(0, src.ranges[p - 1]![1]) : "";
  const tail = s > 0 ? src.text.slice(src.ranges[n - s]![0]) : "";
  const mid = m - s > p ? serialize(blocks.slice(p, m - s)).replace(/^\n+|\s+$/g, "") : "";
  const body = [head, mid, tail].filter((x) => x !== "").join("\n\n");
  return body !== "" && tail === "" && /\n$/.test(src.text) ? body + "\n" : body;
}
