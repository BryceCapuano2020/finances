import {
  DEMO_TODAY,
  demoSnapshot,
  type Rule,
  type Snapshot,
  type Transaction,
} from "@finances/core";
import { views } from "@finances/views";
import { ruleFromTransaction } from "@finances/views/review/rule";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hooks, mount, one } from "./hooks.ts";

const demo = demoSnapshot();
const charge = demo.transactions.find(
  (t) => t.categoryId === "groceries" && t.amountCents < 0 && !t.splits?.length,
) as Transaction;

let shown: unknown;
let sent: unknown[] = [];
let RuleOffer: typeof import("../../screens/transactions/RuleOffer.tsx").RuleOffer;
let web: typeof import("../../lib/merchant.ts");

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("react", async (original) => ({ ...(await original<object>()), ...hooks }));
  vi.doMock("../../data.tsx", () => ({ useData: () => ({ snapshot: shown }) }));
  vi.doMock("../../screens/rules/useRuleActions.ts", () => ({
    useRuleActions: () => ({ error: null, create: async (body: unknown) => sent.push(body) }),
  }));
  ({ RuleOffer } = await import("../../screens/transactions/RuleOffer.tsx"));
  web = await import("../../lib/merchant.ts");
});

afterAll(() => {
  for (const module of ["react", "../../data.tsx", "../../screens/rules/useRuleActions.ts"])
    vi.doUnmock(module);
  vi.resetModules();
});

const household = (patch: Partial<Transaction>, rules: Rule[] = []) => {
  const tx = { ...charge, id: "offered", merchant: "Sample Grocer", ...patch };
  const older = { ...tx, id: "older", date: "2020-01-01" };
  const snapshot: Snapshot = { ...demo, transactions: [tx, older], rules, paybackLinks: [] };
  return { tx, snapshot };
};

const onWeb = async ({ tx, snapshot }: ReturnType<typeof household>) => {
  shown = web.brandSnapshot(snapshot);
  sent = [];
  const category = snapshot.categories.find((c) => c.id === tx.categoryId);
  if (!category) return null;
  const offer = mount(RuleOffer)({
    tx: web.brandSnapshot(snapshot).transactions[0] as never,
    categoryId: category.id,
    categoryName: category.name,
  });
  if (!offer) return null;
  const button = one(offer, (n) => n.type === "button");
  button.props.onClick();
  await vi.waitFor(() => expect(sent).toHaveLength(1));
  const count = one(offer, (n) => n.type === "span").props.children as unknown[];
  return { body: sent[0], matches: count.join(""), label: button.props.children as unknown[] };
};

type Offer = { transactionId: string; label: string; matches: string } | null;

const inViews = ({ tx, snapshot }: ReturnType<typeof household>) => {
  const page = views.merchantPage?.(
    { snapshot, today: DEMO_TODAY },
    { id: tx.sourceMerchant ?? tx.merchant },
  ) as { offer: Offer };
  return page.offer;
};

const compare = async (made: ReturnType<typeof household>) => {
  const [web, offer] = [await onWeb(made), inViews(made)];
  expect(offer === null).toBe(web === null);
  if (!web || !offer) return null;
  const { tx } = made;
  expect(offer.transactionId).toBe(tx.id);
  expect(ruleFromTransaction(tx, tx.categoryId as string)).toEqual(web.body);
  expect(offer.matches).toBe(web.matches);
  const [before, , as, category] = web.label;
  expect(offer.label.startsWith(before as string)).toBe(true);
  expect(offer.label.endsWith(`${as}${category}`)).toBe(true);
  return web.body as Omit<Rule, "id">;
};

const covering: Rule = {
  id: "r1",
  criteria: { merchant: { op: "eq", value: "Sample Grocer" } },
  actions: { setCategoryId: "groceries" },
};

describe("always categorize offers and saves what web does", () => {
  it("for a plain charge", async () => {
    const body = await compare(household({}));
    expect(body?.actions).toEqual({ setCategoryId: "groceries" });
  });

  it("for money from a person, on neither side", async () => {
    const venmo = { rawDescription: "VENMO PAYMENT Sample Friend", amountCents: 2500 };
    expect(await compare(household(venmo))).toBeNull();
  });

  it("for money sent to a person", async () => {
    const venmo = { rawDescription: "VENMO PAYMENT Sample Friend", amountCents: -2500 };
    expect(await compare(household(venmo))).not.toBeNull();
  });

  it("for a merchant with a rule already, on neither side", async () => {
    expect(await compare(household({}, [covering]))).toBeNull();
  });

  it("for a merchant whose rule sets another category", async () => {
    const other = { ...covering, actions: { setCategoryId: "dining" } };
    expect(await compare(household({}, [other]))).not.toBeNull();
  });

  it("for a renamed merchant, keyed on the bank's name", async () => {
    const named = { merchant: "My Grocer", sourceMerchant: "SAMPLE GROCER 42" };
    const body = await compare(household(named));
    expect(JSON.stringify(body)).not.toContain("My Grocer");
  });

  it("for a charge without a category, on neither side", async () => {
    expect(await compare(household({ categoryId: null }))).toBeNull();
  });
});
