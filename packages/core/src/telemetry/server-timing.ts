export interface TimingEntry {
  name: string;
  dur?: number;
  desc?: string;
}

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

const formatEntry = ({ name, dur, desc }: TimingEntry): string => {
  if (!TOKEN.test(name)) throw new Error(`Invalid Server-Timing name: ${name}`);
  const parts = [name];
  if (desc !== undefined) parts.push(`desc="${desc.replace(/["\\]/g, "")}"`);
  if (dur !== undefined) parts.push(`dur=${Math.round(dur * 10) / 10}`);
  return parts.join(";");
};

export const formatServerTiming = (entries: TimingEntry[]): string =>
  entries.map(formatEntry).join(", ");

const parseEntry = (raw: string): TimingEntry | null => {
  const [head, ...params] = raw.split(";").map((p) => p.trim());
  if (!head || !TOKEN.test(head)) return null;
  const entry: TimingEntry = { name: head };
  for (const param of params) {
    const [key, ...rest] = param.split("=");
    const value = rest.join("=").trim().replace(/^"|"$/g, "");
    if (key?.trim() === "dur" && Number.isFinite(Number(value))) entry.dur = Number(value);
    if (key?.trim() === "desc") entry.desc = value;
  }
  return entry;
};

export const parseServerTiming = (header: string | null): TimingEntry[] =>
  (header ?? "")
    .split(",")
    .map(parseEntry)
    .filter((e): e is TimingEntry => e !== null);
