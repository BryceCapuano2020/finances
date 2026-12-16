export const normalizeTagName = (raw: string): string =>
  raw
    .replace(/^[#\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();
