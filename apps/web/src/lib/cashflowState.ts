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
const VIEW_KEY = "cashflow-view";
const SORTS: FlowSort[] = ["newest", "oldest", "biggest", "smallest"];

const parse = (raw: unknown): FlowState => {
  const r = (raw ?? {}) as Partial<FlowState>;
  return {
    projected: r.projected === true,
    opened: Array.isArray(r.opened) ? r.opened.filter((x) => typeof x === "string") : [],
    all: r.all === true,
    compare: r.compare === true,
    table: r.table === true,
    selected: typeof r.selected === "string" ? r.selected : null,
    sort: SORTS.includes(r.sort as FlowSort) ? (r.sort as FlowSort) : "newest",
    plan: {},
  };
};

type View = Pick<FlowState, "compare" | "table">;

const lastView = (storage: Pick<Storage, "getItem">): Partial<View> => {
  const raw = JSON.parse(storage.getItem(VIEW_KEY) ?? "null") as Partial<View> | null;
  return {
    ...(typeof raw?.compare === "boolean" ? { compare: raw.compare } : {}),
    ...(typeof raw?.table === "boolean" ? { table: raw.table } : {}),
  };
};

export const loadFlowState = (key: string, storage?: Pick<Storage, "getItem">): FlowState => {
  try {
    const store = storage ?? sessionStorage;
    return { ...parse(JSON.parse(store.getItem(PREFIX + key) ?? "null")), ...lastView(store) };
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
    const store = storage ?? sessionStorage;
    store.setItem(PREFIX + key, JSON.stringify(state));
    store.setItem(VIEW_KEY, JSON.stringify({ compare: state.compare, table: state.table }));
  } catch {
    return;
  }
};
