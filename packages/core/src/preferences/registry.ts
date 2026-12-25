import { shortMessage } from "../short-message.ts";

export type DisplayRoom = "spending" | "transactions" | "color";

interface Described {
  label: string;
  description: string;
  onDisplayPage?: boolean | DisplayRoom;
}

export type PreferenceSpec = Described &
  (
    | { type: "boolean"; default: boolean }
    | { type: "enum"; values: readonly string[]; default: string }
    | { type: "number"; min: number; max: number; default: number }
  );

export const PREFERENCES = {
  showCents: {
    type: "boolean",
    default: false,
    label: "Show cents",
    description: "Show money to the cent. Off shows whole dollars.",
    onDisplayPage: true,
  },
  spendingChart: {
    type: "enum",
    values: ["flexible", "difference"],
    default: "flexible",
    label: "Spending chart",
    description:
      "Chart style on the Spending page: flexible lines or the difference from the comparison.",
  },
  gapShading: {
    type: "boolean",
    default: false,
    label: "Gap shading",
    description: "Shades the Spending month chart between this month and the comparison.",
    onDisplayPage: "spending",
  },
  compareTo: {
    type: "enum",
    values: ["usual", "previous", "lastYear"],
    default: "usual",
    label: "Compare spending to",
    description: "What the Spending page compares this period against.",
    onDisplayPage: "spending",
  },
  categoryIcons: {
    type: "boolean",
    default: false,
    label: "Category icons",
    description: "Shows the category's icon in place of the merchant logo on Transactions rows.",
    onDisplayPage: "transactions",
  },
  planCompare: {
    type: "enum",
    values: ["avg", "plan"],
    default: "avg",
    label: "Plan compares against",
    description: "Whether the Plan page compares spending to the average month or to the plan.",
  },
  merchantSpark: {
    type: "boolean",
    default: false,
    label: "Merchant trend",
    description: "Draws a 12 month trend line beside each of a category's top merchants.",
    onDisplayPage: "spending",
  },
  netWorthBackfill: {
    type: "boolean",
    default: true,
    label: "Include accounts before they connected",
    description: "Net worth backfill. Counts an account at its first balance before it connected.",
  },
  accent: {
    type: "enum",
    values: ["gold", "blue", "indigo", "purple", "brown", "slate"],
    default: "gold",
    label: "Accent",
    description: "The color of buttons, links and highlights on the web app.",
    onDisplayPage: "color",
  },
} as const satisfies Record<string, PreferenceSpec>;

type Registry = typeof PREFERENCES;
export type PreferenceKey = keyof Registry;

type ValueOf<S> = S extends { type: "boolean" }
  ? boolean
  : S extends { values: readonly (infer V)[] }
    ? V
    : number;

export type Preferences = { -readonly [K in PreferenceKey]: ValueOf<Registry[K]> };

export type PreferenceInfo = PreferenceSpec & { key: PreferenceKey; value: unknown };

const KEYS = Object.keys(PREFERENCES) as PreferenceKey[];

const isKey = (key: string): key is PreferenceKey => Object.hasOwn(PREFERENCES, key);

export const preferenceError = (spec: PreferenceSpec, value: unknown): string | null => {
  if (spec.type === "boolean") return typeof value === "boolean" ? null : "must be true or false";
  if (spec.type === "enum")
    return spec.values.includes(value as string)
      ? null
      : `must be one of ${spec.values.join(", ")}`;
  if (typeof value !== "number" || !Number.isFinite(value)) return "must be a number";
  return value >= spec.min && value <= spec.max
    ? null
    : `must be between ${spec.min} and ${spec.max}`;
};

const valid = (key: PreferenceKey, value: unknown) =>
  preferenceError(PREFERENCES[key] as PreferenceSpec, value) === null;

export const withDefaults = (stored: Record<string, unknown>): Preferences =>
  Object.fromEntries(
    KEYS.map((key) => [key, valid(key, stored[key]) ? stored[key] : PREFERENCES[key].default]),
  ) as Preferences;

export type PatchResult = { ok: true; patch: Partial<Preferences> } | { ok: false; error: string };

export const parsePreferencePatch = (body: unknown): PatchResult => {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return { ok: false, error: "body must be an object" };
  const entries = Object.entries(body);
  if (entries.length === 0) return { ok: false, error: "body needs at least one preference" };
  for (const [key, value] of entries) {
    if (!isKey(key)) return { ok: false, error: shortMessage(`${key} is not a preference`) };
    const error = preferenceError(PREFERENCES[key] as PreferenceSpec, value);
    if (error) return { ok: false, error: `${key} ${error}` };
  }
  return { ok: true, patch: body as Partial<Preferences> };
};

export const describePreferences = (values: Preferences): PreferenceInfo[] =>
  KEYS.map((key) => ({ key, value: values[key], ...PREFERENCES[key] }));

export const displayPagePreferences = (): PreferenceKey[] =>
  KEYS.filter((key) => (PREFERENCES[key] as PreferenceSpec).onDisplayPage === true);

export const roomPreferences = (room: DisplayRoom): PreferenceKey[] =>
  KEYS.filter((key) => (PREFERENCES[key] as PreferenceSpec).onDisplayPage === room);
