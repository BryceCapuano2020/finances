import {
  addDays,
  DEMO_TODAY,
  demoSnapshot,
  historyStart,
  type Snapshot,
  type Transaction,
  windowed,
} from "@finances/core";
import { describe, expect, test } from "vitest";
import { entry } from "../../core/src/testkit/schedule.ts";
import { views } from "./index.ts";

const today = DEMO_TODAY;
const demo = demoSnapshot();
const shown = (name: string, snapshot: Snapshot, params: Record<string, unknown> = {}) =>
  views[name]?.({ snapshot, today }, params) as Record<string, any>;

describe("the schedule view", () => {
  test("the schedule asks for the two years web reads", () => {
    const old = addDays(historyStart(today), -40);
    const full: Snapshot = {
      ...demo,
      schedule: [
        entry({
          id: "yearly",
          name: "Sample Society",
          amountCents: -5000,
          anchor: old,
          cadence: { every: "month", interval: 12, day: Number(old.slice(8)) },
        }),
      ],
      transactions: [
        ...demo.transactions,
        {
          ...(demo.transactions[0] as Transaction),
          id: "dues",
          date: old,
          merchant: "Sample Society",
          amountCents: -9000,
          pending: false,
        },
      ],
    };
    const cut = windowed(full, historyStart(today));
    const rowOf = (view: Record<string, any>) =>
      view.groups.flatMap((g: Record<string, any>) => g.rows).find((r: any) => r.id === "yearly");
    const loading = shown("schedule", cut);
    expect(loading.longer).toEqual({ from: addDays(today, -730) });
    expect(rowOf(loading)).toMatchObject({ offers: [], canEnd: false, caution: false });
    const loaded = shown("schedule", cut, { longer: full });
    expect(rowOf(loaded)).toEqual(rowOf(shown("schedule", full)));
  });
});

describe("the schedule form", () => {
  test("keeps a linked hidden account among the choices, as web does", () => {
    const [first, ...rest] = demo.accounts;
    const account = { ...(first as Snapshot["accounts"][number]), hidden: true };
    const snapshot: Snapshot = {
      ...demo,
      accounts: [account, ...rest],
      schedule: [
        entry({
          id: "linked",
          name: "Sample Water",
          accountId: account.id,
          amountCents: -5000,
          anchor: today,
        }),
      ],
    };
    const choice = { value: account.id, label: account.name };
    expect(shown("scheduleDraft", snapshot, { id: "linked" }).accounts).toContainEqual(choice);
    expect(shown("scheduleDraft", snapshot, { id: null }).accounts).not.toContainEqual(choice);
    const { base } = shown("scheduleDraft", snapshot, { id: "linked" });
    const moved = {
      id: "linked",
      base,
      draft: { ...base, accountId: (rest[0] as Snapshot["accounts"][number]).id },
    };
    expect(shown("scheduleDraft", snapshot, moved).accounts).not.toContainEqual(choice);
  });
});
