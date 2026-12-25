export type Boundary = "in" | "out" | "either" | "inside" | "unknown";

const all = (boundary: Boundary, subtypes: string[]) =>
  Object.fromEntries(subtypes.map((s) => [s, boundary]));

export const FLOW_TYPES: Record<string, Record<string, Boundary>> = {
  buy: {
    contribution: "in",
    ...all("inside", [
      "assignment",
      "buy",
      "buy to cover",
      "dividend reinvestment",
      "interest reinvestment",
      "long-term capital gain reinvestment",
      "short-term capital gain reinvestment",
    ]),
  },
  sell: { distribution: "out", ...all("inside", ["exercise", "sell", "sell short"]) },
  cancel: {},
  cash: {
    ...all("in", ["contribution", "deposit"]),
    ...all("out", ["distribution", "withdrawal"]),
    ...all("unknown", ["pending credit", "pending debit"]),
    ...all("inside", [
      "account fee",
      "dividend",
      "interest",
      "legal fee",
      "long-term capital gain",
      "management fee",
      "margin expense",
      "miscellaneous fee",
      "non-qualified dividend",
      "non-resident tax",
      "qualified dividend",
      "short-term capital gain",
      "tax",
      "tax withheld",
      "transfer fee",
      "trust fee",
      "unqualified gain",
    ]),
  },
  fee: all("inside", [
    "account fee",
    "adjustment",
    "dividend",
    "interest",
    "interest receivable",
    "long-term capital gain",
    "legal fee",
    "management fee",
    "margin expense",
    "miscellaneous fee",
    "non-qualified dividend",
    "non-resident tax",
    "qualified dividend",
    "return of principal",
    "short-term capital gain",
    "tax",
    "tax withheld",
    "transfer fee",
    "trust fee",
    "unqualified gain",
  ]),
  transfer: {
    ...all("either", ["send", "transfer"]),
    request: "unknown",
    ...all("inside", [
      "assignment",
      "adjustment",
      "exercise",
      "expire",
      "merger",
      "spin off",
      "split",
      "trade",
    ]),
  },
};

// Accounts no contribution or distribution can be booked in. Any other may be tax advantaged.
export const ORDINARY_ACCOUNTS = ["brokerage", "non-taxable brokerage account", "cash management"];

export const boundaryOf = (
  type: string | null,
  subtype: string | null,
  ordinary = false,
): Boundary => {
  // Every fee stays inside the account, so one without a subtype does too.
  if (subtype === null && (type === "fee" || (ordinary && (type === "buy" || type === "sell"))))
    return "inside";
  const subtypes = FLOW_TYPES[type ?? ""] ?? {};
  return Object.hasOwn(subtypes, subtype ?? "") ? (subtypes[subtype ?? ""] as Boundary) : "unknown";
};
