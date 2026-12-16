export const normalizeTagName = (raw: string): string =>
  raw
    .replace(/^[#\s]+/, "")
    .replace(/\s+/g, " ")
    .trim();

export const MAX_TAG_NAME = 30;

export const tagNameProblem = (name: string): string | null =>
  name.length > MAX_TAG_NAME ? `Use ${MAX_TAG_NAME} characters or fewer` : null;
