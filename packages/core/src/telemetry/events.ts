type Kind = "string" | "number" | "boolean" | "string?" | "number?";

export const EVENT_FIELDS = {
  "request.done": {
    route: "string",
    status: "number",
    wallMs: "number",
    queries: "number",
    outcome: "string",
  },
  "plaid.exchange": { outcome: "string", itemRef: "string" },
  "link.confirm.step": { step: "string", rows: "number", of: "number" },
  "sync.run": { itemRef: "string", added: "number", removed: "number", outcome: "string" },
  "webhook.received": { type: "string" },
  "cron.run": { items: "number", outcome: "string" },
  "data.delete": { step: "string", outcome: "string" },
  "check.tie_out": { tenant: "string", accountRef: "string", outcome: "string" },
  "check.duplicates": { tenant: "string", accountRef: "string", sure: "number", likely: "number" },
  "alert.raised": { tenant: "string", kind: "string", ref: "string", count: "number" },
  "mcp.tool": { tool: "string", ok: "boolean", ms: "number" },
  "undo.batch": { kind: "string", rows: "number" },
  "action.done": {
    action: "string",
    durationMs: "number",
    settledMs: "number",
    requests: "number",
    serverMs: "number",
    backgroundRequests: "number",
  },
  "client.error": {
    code: "string",
    surface: "string",
    route: "string",
    action: "string",
    errorClass: "string?",
    status: "number?",
  },
} as const satisfies Record<string, Record<string, Kind>>;

export type EventName = keyof typeof EVENT_FIELDS;

type Plain = { string: string; number: number; boolean: boolean };

type Shape<N extends EventName> = (typeof EVENT_FIELDS)[N];

type Optional<N extends EventName> = {
  [K in keyof Shape<N>]: Shape<N>[K] extends `${string}?` ? K : never;
}[keyof Shape<N>];

type Typed<N extends EventName, K extends keyof Shape<N>> = Plain[Extract<
  Shape<N>[K],
  string
> extends `${infer B}?`
  ? Extract<B, keyof Plain>
  : Extract<Shape<N>[K], keyof Plain>];

export type EventFields<N extends EventName> = {
  -readonly [K in Exclude<keyof Shape<N>, Optional<N>>]: Typed<N, K>;
} & { -readonly [K in Optional<N>]?: Typed<N, K> };

export const EVENT_NAMES = Object.keys(EVENT_FIELDS) as EventName[];

export const isEventName = (value: string): value is EventName =>
  Object.hasOwn(EVENT_FIELDS, value);

export const parseEventFields = <N extends EventName>(
  name: N,
  fields: Record<string, unknown>,
): EventFields<N> | null => {
  const shape: Record<string, Kind> = EVENT_FIELDS[name];
  const matches = ([key, value]: [string, unknown]) => {
    const kind = shape[key];
    return kind !== undefined && typeof value === kind.replace("?", "");
  };
  const complete = Object.entries(shape).every(
    ([key, kind]) => kind.endsWith("?") || key in fields,
  );
  return complete && Object.entries(fields).every(matches) ? (fields as EventFields<N>) : null;
};

export type OutcomeLabel = "ok" | "error";

export const outcomeOfStatus = (status: number): OutcomeLabel => (status >= 500 ? "error" : "ok");

export const opaqueRef = (value: string): string => {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, "0");
};
