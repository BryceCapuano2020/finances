import { beforeEach, describe, expect, test } from "vitest";
import { entry } from "../../core/src/testkit/schedule.ts";
import { category, household, row } from "./household.ts";
import * as session from "./session.ts";

const TODAY = "2030-01-15";
const json = (text: string) => JSON.parse(text);
const tokens: number[] = [];
const edit = (name: string, input: object) => {
  const made = json(session.edit(name, JSON.stringify(input)));
  if (made.token) tokens.push(made.token);
  return made;
};
const view = (name: string, params: object = {}) =>
  json(session.view(name, JSON.stringify(params)));
const held = () => {
  for (const token of tokens) session.confirm(token, []);
  return json(session.text());
};
const sent = (made: { requests: { method: string; path: string; body?: string }[] }) =>
  made.requests.map((r) => [r.method, r.path, r.body === undefined ? null : json(r.body)]);
const confirm = (made: { token: number }, reply: object = { changeId: "ch1" }) =>
  session.confirm(made.token, [JSON.stringify(reply)]);

const rent = entry({
  id: "manual:rent",
  name: "Rent",
  amountCents: -100_000,
  anchor: "2030-01-20",
  categoryId: "c1",
  cadence: { every: "month", interval: 1, day: 20 },
});
const gym = entry({
  id: "s:gym",
  name: "Gym",
  amountCents: -3000,
  anchor: "2030-01-25",
  state: "suggested",
  strength: "strong",
  cadence: { every: "month", interval: 1, day: 25 },
});

const open = () => {
  session.close();
  tokens.length = 0;
  session.open(
    JSON.stringify(
      household({
        categories: [category("c1", { name: "Rent", variability: "fixed" })],
        transactions: [row("t1")],
        budget: [{ month: "2030-01", categoryId: "c1", plannedCents: 100_000, rolloverCents: 0 }],
        schedule: [rent, gym],
      }),
    ),
    TODAY,
  );
};

const schedule = () => held().schedule;
const names = () =>
  view("schedule").groups.flatMap((g: { rows: { title: string }[] }) => g.rows.map((r) => r.title));
const draft = (id?: string) => view("scheduleDraft", id ? { id } : {}).draft;

beforeEach(open);

describe("adding", () => {
  const typed = () => ({ ...draft(), name: "Water", amount: "45", next: "2030-01-22" });

  test("adds at once, posts what web posts and undoes by the change id", () => {
    const made = edit("scheduleSave", { draft: typed() });
    expect(sent(made)).toEqual([
      [
        "POST",
        "api/schedule",
        {
          entries: [
            {
              kind: "bill",
              name: "Water",
              amountCents: -4500,
              amountVaries: false,
              cadence: { every: "month", interval: 1, day: 22 },
              anchor: "2030-01-22",
              accountId: null,
              categoryId: null,
              endsOn: null,
            },
          ],
        },
      ],
    ]);
    expect(made.label).toBe("Added Water");
    expect(names()).toContain("Water");
    confirm(made, { ids: ["manual:server"], changeId: "ch9" });
    expect(schedule().map((e: { id: string }) => e.id)).toContain("manual:server");
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([["POST", "api/changes/ch9/undo", null]]);
    expect(names()).not.toContain("Water");
  });

  test.each([
    [{ name: " " }, "Name is needed"],
    [{ name: "—" }, "Name needs a letter or number"],
    [{ amount: "" }, "Amount is needed"],
    [{ amount: "0" }, "Amount is needed"],
    [{ amount: "99999999999" }, "Amount is too large"],
    [{ choice: "" }, "How often is needed"],
    [{ endsOn: "2030-01-01" }, "Ends is before the first date"],
  ])("refuses %j with web's message", (over, message) => {
    expect(edit("scheduleSave", { draft: { ...typed(), ...over } }).error).toBe(message);
    expect(schedule()).toHaveLength(2);
  });
});

describe("editing", () => {
  test("patches only what changed, with the plan month for an amount", () => {
    const made = edit("scheduleSave", {
      id: rent.id,
      draft: { ...draft(rent.id), amount: "1100" },
    });
    expect(sent(made)).toEqual([
      ["PATCH", "api/schedule/manual%3Arent", { amountCents: -110_000, planMonth: "2030-01" }],
    ]);
    expect(made.label).toBe("Saved Rent");
    expect(held().budget[0].plannedCents).toBe(110_000);
    confirm(made);
    edit("undo", { token: made.token });
    expect(schedule()[0].amountCents).toBe(-100_000);
    expect(held().budget[0].plannedCents).toBe(100_000);
  });

  test("a failed save takes the edit back", () => {
    const made = edit("scheduleSave", { id: rent.id, draft: { ...draft(rent.id), name: "Flat" } });
    session.revert(made.token);
    expect(names()).toContain("Rent");
  });

  test("saving nothing new on a confirmed entry sends nothing", () => {
    const made = edit("scheduleSave", { id: rent.id, draft: draft(rent.id) });
    expect(sent(made)).toEqual([]);
    expect(made.label).toBeNull();
  });

  test("saving a suggestion as it stands confirms it", () => {
    const made = edit("scheduleSave", { id: gym.id, draft: draft(gym.id) });
    expect(sent(made)).toEqual([
      ["POST", "api/schedule/decide", { decisions: [{ id: gym.id, decision: "confirm" }] }],
    ]);
    expect(made.label).toBe("Confirmed Gym");
  });
});

describe("deciding", () => {
  test.each([
    ["confirm", "Confirmed Gym", "confirmed"],
    ["dismiss", "Dismissed Gym", "dismissed"],
  ])("%s", (decision, label, state) => {
    const made = edit("scheduleDecide", { ids: [gym.id], decision });
    expect(sent(made)).toEqual([
      ["POST", "api/schedule/decide", { decisions: [{ id: gym.id, decision }] }],
    ]);
    expect(made.label).toBe(label);
    expect(schedule()[1].state).toBe(state);
  });

  test("confirms several in one request", () => {
    const made = edit("scheduleDecide", { ids: [gym.id, rent.id], decision: "confirm" });
    expect(made.label).toBe("Confirmed 2");
    expect(made.requests).toHaveLength(1);
  });

  test("ends an entry with web's words and undo brings it back", () => {
    const made = edit("scheduleDecide", { ids: [rent.id], decision: "end" });
    expect(made.label).toBe("Rent ends Jan 20");
    expect(schedule()[0].endsOn).toBe("2030-01-20");
    confirm(made);
    edit("undo", { token: made.token });
    expect(schedule()[0].endsOn).toBeNull();
  });

  test("deletes and brings back", () => {
    const made = edit("scheduleDelete", { id: rent.id });
    expect(sent(made)).toEqual([["DELETE", "api/schedule/manual%3Arent", null]]);
    expect(made.label).toBe("Deleted Rent");
    expect(names()).not.toContain("Rent");
    confirm(made);
    edit("undo", { token: made.token });
    expect(names()).toContain("Rent");
  });

  test("an unknown entry is refused", () => {
    expect(edit("scheduleDelete", { id: "nope" }).error).toBeTruthy();
    expect(edit("scheduleDecide", { ids: ["nope"], decision: "confirm" }).error).toBeTruthy();
  });
});

describe("offers", () => {
  const paid = () => {
    session.close();
    session.open(
      JSON.stringify(
        household({
          categories: [category("c1")],
          transactions: ["2029-11-20", "2029-12-20"].map((date, i) =>
            row(`p${i}`, { date, amountCents: -150_000, merchant: "Rent", categoryId: "c1" }),
          ),
          schedule: [rent],
        }),
      ),
      TODAY,
    );
  };
  const offer = () => view("schedule").groups[0]?.rows[0]?.offers[0];

  test("accepting a new price edits the entry as web does", () => {
    paid();
    expect(offer()?.reason).toBe("amount");
    const made = edit("scheduleOffer", { id: rent.id, reason: "amount", accept: true });
    expect(sent(made)).toEqual([
      [
        "PATCH",
        "api/schedule/manual%3Arent",
        { amountCents: -150_000, amountFrom: "2029-11-20", planMonth: "2030-01" },
      ],
    ]);
    expect(made.label).toBe("Updated Rent");
  });

  test("dismissing it records the value and undo restores the offer", () => {
    paid();
    const made = edit("scheduleOffer", { id: rent.id, reason: "amount", accept: false });
    expect(sent(made)).toEqual([
      [
        "POST",
        "api/schedule/decide",
        {
          decisions: [{ id: rent.id, decision: "dismiss-edit", reason: "amount", value: -150_000 }],
        },
      ],
    ]);
    expect(offer()).toBeUndefined();
    confirm(made);
    edit("undo", { token: made.token });
    expect(offer()?.reason).toBe("amount");
  });

  test("an offer that is gone is refused", () => {
    expect(
      edit("scheduleOffer", { id: rent.id, reason: "payee", accept: true }).error,
    ).toBeTruthy();
  });
});

describe("not a bill", () => {
  test("posts the mark and undoes it", () => {
    const made = edit("billMark", { id: rent.id, isBill: false });
    expect(sent(made)).toEqual([
      ["POST", "api/recurring/bills", { billId: rent.id, isBill: false }],
    ]);
    expect(made.label).toBe("Rent is not a bill");
    expect(schedule()[0].state).toBe("dismissed");
    confirm(made);
    const back = edit("undo", { token: made.token });
    expect(sent(back)).toEqual([
      ["POST", "api/recurring/bills", { billId: rent.id, isBill: true }],
    ]);
    expect(schedule()[0].state).toBe("confirmed");
  });
});

describe("an open form", () => {
  test("keeps what was typed and takes the rest from a newer entry", () => {
    const base = draft(rent.id);
    edit("scheduleSave", { id: rent.id, draft: { ...base, amount: "1200" } });
    const next = view("scheduleDraft", {
      id: rent.id,
      base,
      draft: { ...base, name: "Flat" },
    }).draft;
    expect(next.name).toBe("Flat");
    expect(next.amount).toBe("$1,200");
  });
});
