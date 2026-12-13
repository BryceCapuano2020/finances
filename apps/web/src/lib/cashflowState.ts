export type FlowSort = "newest" | "oldest" | "biggest" | "smallest";

export interface FlowState {
  projected: boolean;
  opened: string[];
  all: boolean;
  compare: boolean;
  table: boolean;
  selected: string | null;
  sort: FlowSort;
  plan: Record<string, number>;
}

export const initialFlowState: FlowState = {
  projected: false,
  opened: [],
  all: false,
  compare: false,
  table: false,
  selected: null,
  sort: "newest",
  plan: {},
};

const PREFIX = "cashflow:";
const SORTS: FlowSort[] = ["newest", "oldest", "biggest", "smallest"];

const parse = (raw: unknown): FlowState => {
  const r = (raw ?? {}) as Partial<FlowState>;
  const plan: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.plan ?? {})) if (Number.isFinite(v)) plan[k] = v;
  return {
    projected: r.projected === true,
    opened: Array.isArray(r.opened) ? r.opened.filter((x) => typeof x === "string") : [],
    all: r.all === true,
    compare: r.compare === true,
    table: r.table === true,
    selected: typeof r.selected === "string" ? r.selected : null,
    sort: SORTS.includes(r.sort as FlowSort) ? (r.sort as FlowSort) : "newest",
    plan,
  };
};

export const loadFlowState = (key: string, storage?: Pick<Storage, "getItem">) => {
  try {
    return parse(JSON.parse((storage ?? sessionStorage).getItem(PREFIX + key) ?? "null"));
  } catch {
    return initialFlowState;
  }
};

export const saveFlowState = (
  key: string,
  state: FlowState,
  storage?: Pick<Storage, "setItem">,
) => {
  try {
    (storage ?? sessionStorage).setItem(PREFIX + key, JSON.stringify(state));
  } catch {
    return;
  }
};
