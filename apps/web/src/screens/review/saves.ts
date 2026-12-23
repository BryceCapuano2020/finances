interface Save {
  ids: string[];
  visit: object;
  seq: number;
  kind: "link" | "undo";
  settled: Promise<unknown>;
}

interface Failure {
  id: string | undefined;
  error: unknown;
}

const running = new Set<Save>();
const listeners = new Set<() => void>();
let failure: Failure | undefined;
let version = 0;
let order = 0;

export const changed = () => {
  version += 1;
  for (const listener of listeners) listener();
};
export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const savesVersion = () => version;

export const nextSeq = () => {
  order += 1;
  return order;
};

export const track = (save: Omit<Save, "settled">, work: Promise<unknown>): Promise<unknown> => {
  const entry: Save = { ...save, settled: Promise.resolve() };
  const done = work.finally(() => {
    running.delete(entry);
    changed();
  });
  entry.settled = done.catch(() => undefined);
  running.add(entry);
  changed();
  return done;
};

const earlier = (visit: object) => [...running].filter((s) => s.visit !== visit);

export const earlierSave = (visit: object, id: string) =>
  earlier(visit).find((s) => s.ids.includes(id));

export const earlierLink = (visit: object) =>
  earlier(visit)
    .filter((s) => s.kind === "link")
    .sort((a, b) => b.seq - a.seq)[0];

export const fail = (error: unknown, id?: string) => {
  failure = { id, error };
  changed();
};

export const takeFailure = () => {
  const taken = failure;
  failure = undefined;
  return taken;
};
