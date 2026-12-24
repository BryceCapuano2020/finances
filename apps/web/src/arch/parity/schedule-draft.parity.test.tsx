import {
  type cadenceChoices,
  DEMO_TODAY,
  demoSnapshot,
  monthEnd,
  monthOf,
  type ScheduleRow,
  scheduleView,
} from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import { scheduleRow } from "@finances/views/schedule";
import { draftFrom, type FormDraft, inputOf } from "@finances/views/schedule-draft";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hooks, mount, one } from "./hooks.ts";

let snapshot = presentAccounts(demoSnapshot());
let allAccounts = snapshot.accounts;
const today = DEMO_TODAY;
const month = monthOf(today);
const rows = scheduleView(
  snapshot.schedule ?? [],
  snapshot.transactions,
  { from: `${month}-01`, to: monthEnd(month) },
  today,
  snapshot.categories,
).rows;
const every = [...rows.paychecks, ...rows.bills, ...rows.subscriptions];
const paycheck = rows.paychecks[0] as ScheduleRow;
const bill = rows.bills[0] as ScheduleRow;

let sent: { path: string; body: Record<string, any> }[] = [];
let EntryPanel: typeof import("../../screens/schedule/EntryPanel.tsx").EntryPanel;
let MoneyInput: typeof import("../../components/MoneyField.tsx").MoneyInput;
let DateField: typeof import("../../components/DateField.tsx").DateField;
let Select: typeof import("../../components/Select.tsx").Select;
let Segmented: typeof import("../../components/ui.tsx").Segmented;
let ErrorText: typeof import("../../components/ErrorText.tsx").ErrorText;
let liveSchedule: typeof import("../../lib/scheduleClient.ts").liveSchedule;

beforeAll(async () => {
  vi.resetModules();
  const send = async (path: string, body: never) => {
    sent.push({ path, body });
    return { changeId: "c1" };
  };
  vi.doMock("react", async (original) => ({ ...(await original<object>()), ...hooks }));
  vi.doMock("../../api.ts", async (original) => ({
    ...(await original<object>()),
    postJson: send,
    patchJson: send,
  }));
  vi.doMock("../../data.tsx", () => ({
    useData: () => ({ snapshot, allAccounts, today }),
  }));
  vi.doMock("../../components/Toast.tsx", () => ({
    useToast: () => ({ show: () => {}, refuse: () => {} }),
  }));
  ({ EntryPanel } = await import("../../screens/schedule/EntryPanel.tsx"));
  ({ MoneyInput } = await import("../../components/MoneyField.tsx"));
  ({ DateField } = await import("../../components/DateField.tsx"));
  ({ Select } = await import("../../components/Select.tsx"));
  ({ Segmented } = await import("../../components/ui.tsx"));
  ({ ErrorText } = await import("../../components/ErrorText.tsx"));
  ({ liveSchedule } = await import("../../lib/scheduleClient.ts"));
});

afterAll(() => {
  for (const module of ["react", "../../api.ts", "../../data.tsx", "../../components/Toast.tsx"])
    vi.doUnmock(module);
  vi.resetModules();
});

type Change = Partial<FormDraft>;

const KINDS = { paycheck: "Paycheck", bill: "Bill", subscription: "Subscription" };
const SELECTS = {
  choice: "How often",
  second: "Second day",
  accountId: "Account",
  categoryId: "Category",
} as const;

const webSaves = async (row: ScheduleRow | null, change: Change) => {
  sent = [];
  const panel = mount(EntryPanel);
  const shown = () =>
    panel({
      row,
      busy: false,
      onClose: () => {},
      onSaved: () => {},
      write: async (work) => {
        await work(liveSchedule(month));
      },
    });
  for (const [field, value] of Object.entries(change)) {
    const tree = shown();
    if (field === "kind")
      one(tree, (n) => n.type === Segmented).props.onChange(KINDS[value as keyof typeof KINDS]);
    else if (field === "name")
      one(tree, (n) => n.type === "input" && n.props.type === "text").props.onChange({
        target: { value },
      });
    else if (field === "amount") {
      const money = one(tree, (n) => n.type === MoneyInput);
      const input = one(mount(MoneyInput)(money.props as never), (n) => n.type === "input");
      const typed = String(value);
      input.props.onChange({ target: { value: typed, selectionStart: typed.length } });
    } else if (field === "next" || field === "endsOn") {
      const label = field === "next" ? "Next date" : "Ends";
      one(tree, (n) => n.type === DateField && n.props.label === label).props.onChange(value);
    } else {
      const label = SELECTS[field as keyof typeof SELECTS];
      one(tree, (n) => n.type === Select && n.props.label === label).props.onChange(value);
    }
  }
  one(shown(), (n) => n.type === "form").props.onSubmit({
    preventDefault: () => {},
    currentTarget: { querySelector: () => null },
  });
  await new Promise((done) => setTimeout(done, 0));
  return { sent, error: one(shown(), (n) => n.type === ErrorText).props.message as string };
};

const appSaves = (row: ScheduleRow | null, change: Change) => {
  const id = row?.entry.id ?? null;
  const context = { snapshot: demoSnapshot(), today };
  const view = views.scheduleDraft?.(context, id ? { id } : {}) as { draft: FormDraft };
  const held = scheduleRow(snapshot, today, id);
  return inputOf(draftFrom({ ...view.draft, ...change }), held, today);
};

const saved = async (row: ScheduleRow | null, change: Change) => {
  const web = await webSaves(row, change);
  const app = appSaves(row, change);
  expect(web.error).toBe("");
  expect(web.sent).toHaveLength(1);
  const { path, body } = web.sent[0] as { path: string; body: Record<string, any> };
  const { planMonth, ...fields } = body;
  const input = "entries" in fields ? fields.entries[0] : fields;
  expect("input" in app && app.input).toEqual(input);
  return { path, input, planMonth };
};

const everyOther: (typeof cadenceChoices)[number] = "Every 2 weeks";

describe("a bill or paycheck saves what web saves", () => {
  it("for a new bill", async () => {
    const { path, input } = await saved(null, {
      name: " Sample Power ",
      amount: "1234.5",
      categoryId: "utilities",
      accountId: snapshot.accounts[0]?.id as string,
    });
    expect(path).toBe("/api/schedule");
    expect(input).toMatchObject({ name: "Sample Power", amountCents: -123450 });
  });

  it("for a new paycheck that ends", async () => {
    const { input } = await saved(null, {
      kind: "paycheck",
      name: "Sample Works",
      amount: "2000",
      choice: "Twice a month",
      second: "15",
      endsOn: "2027-06-30",
    });
    expect(input.amountCents).toBe(200000);
  });

  it("for an edited paycheck", async () => {
    const { input } = await saved(paycheck, { name: "Sample Works" });
    expect(input).toEqual({ name: "Sample Works" });
  });

  it("for a changed amount", async () => {
    const { input, planMonth } = await saved(bill, { amount: "77.77" });
    expect(input).toEqual({ amountCents: -7777 });
    expect(planMonth).toBe(month);
  });

  it("for a changed rhythm", async () => {
    const { input } = await saved(bill, { choice: everyOther, next: "2026-12-18" });
    expect(Object.keys(input).sort()).toEqual(["anchor", "cadence"]);
  });

  it.each(every.map((r) => [r.entry.id, r] as const))(
    "shows web's own values for %s",
    async (_, row) => {
      const web = await webSaves(row, {});
      const app = appSaves(row, {});
      const input = "input" in app ? app.input : {};
      if (row.entry.state === "suggested" && !web.error)
        expect(web.sent[0]?.path).toBe("/api/schedule/decide");
      else expect(web.sent).toEqual([]);
      expect(input).toEqual({});
    },
  );

  it("offers web's accounts for an entry on a hidden one", async () => {
    const [first] = snapshot.accounts;
    const linked = { ...bill.entry, accountId: first?.id as string };
    const raw = demoSnapshot();
    const held = {
      ...raw,
      accounts: raw.accounts.map((a) => (a.id === first?.id ? { ...a, hidden: true } : a)),
      schedule: (raw.schedule ?? []).map((e) => (e.id === linked.id ? linked : e)),
    };
    const before = snapshot;
    snapshot = presentAccounts(held);
    allAccounts = held.accounts;
    const panel = mount(EntryPanel);
    const tree = panel({
      row: { ...bill, entry: linked },
      busy: false,
      onClose: () => {},
      onSaved: () => {},
      write: async () => {},
    });
    const web = one(tree, (n) => n.type === Select && n.props.label === "Account").props.options;
    const view = views.scheduleDraft?.({ snapshot: held, today }, { id: linked.id }) as {
      accounts: unknown[];
    };
    snapshot = before;
    allAccounts = before.accounts;
    expect(view.accounts).toEqual(web);
  });

  it.each<[string, ScheduleRow | null, Change]>([
    ["no name", null, { amount: "5" }],
    ["no amount", null, { name: "Sample" }],
    ["a zero amount", bill, { amount: "0" }],
    ["too large an amount", null, { name: "Sample", amount: "99999999999" }],
    ["no rhythm", null, { name: "Sample", amount: "5", choice: "" }],
    ["a name with no letter", null, { name: "!!!", amount: "5" }],
    ["an end before the first date", null, { name: "Sample", amount: "5", endsOn: "2020-01-01" }],
    ["a new rhythm with no next date", bill, { choice: everyOther, next: "" }],
  ])("is blocked alike by %s", async (_, row, change) => {
    const web = await webSaves(row, change);
    const app = appSaves(row, change);
    expect(web.sent).toEqual([]);
    expect(web.error).not.toBe("");
    expect("error" in app && app.error).toBe(web.error);
  });
});
