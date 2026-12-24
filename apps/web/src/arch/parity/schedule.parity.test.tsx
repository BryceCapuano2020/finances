import { addDays, DEMO_TODAY, demoSnapshot, type Snapshot } from "@finances/core";
import { views } from "@finances/views";
import { presentAccounts } from "@finances/views/present-accounts";
import type { ScheduleLine, ScheduleListView } from "@finances/views/schedule";
import { scheduleRowsOf } from "@finances/views/schedule";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Data } from "../../data.tsx";
import { type Household, households } from "./households.ts";
import { element, section, tokens } from "./html.ts";

let shown: Household;
let Schedule: typeof import("../../screens/schedule/Schedule.tsx").Schedule;
let BillObject: typeof import("../../screens/objects/BillObject.tsx").BillObject;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;
let month = "";

const PlainLayout = ({ name, figure, children }: Record<string, any>) => (
  <div>
    <header>
      <span>{name}</span>
      <span>{figure.label}</span>
      <span>{String(figure.cents)}</span>
    </header>
    {children}
  </div>
);

const PlainSection = ({ title, children }: Record<string, any>) => (
  <section aria-label={title}>{children}</section>
);

beforeAll(async () => {
  vi.resetModules();
  vi.doMock("../../hooks/useSchedule.ts", () => ({
    useSchedule: () => ({
      view: { rows: scheduleRowsOf(presentAccounts(shown.snapshot), shown.today) },
      status: "ready",
      busy: false,
      write: async () => {},
      refocus: () => {},
      retry: async () => {},
    }),
  }));
  vi.doMock("../../hooks/useEditorParam.ts", () => ({
    useEditorParam: () => ({ editing: null, edit: () => {}, leave: () => {} }),
  }));
  vi.doMock("../../hooks/usePhone.ts", () => ({ usePhone: () => false }));
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useLocation: () => ({ params: new URLSearchParams({ month }) }),
  }));
  vi.doMock("../../components/object/ObjectLayout.tsx", () => ({
    ObjectLayout: PlainLayout,
    ObjectSection: PlainSection,
  }));
  ({ Schedule } = await import("../../screens/schedule/Schedule.tsx"));
  ({ BillObject } = await import("../../screens/objects/BillObject.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});

afterAll(() => {
  setShowCents(false);
  vi.doUnmock("../../hooks/useSchedule.ts");
  vi.doUnmock("../../hooks/useEditorParam.ts");
  vi.doUnmock("../../hooks/usePhone.ts");
  vi.doUnmock("../../router.ts");
  vi.doUnmock("../../components/object/ObjectLayout.tsx");
  vi.resetModules();
});

const render = (house: Household, node: React.ReactNode): string => {
  shown = house;
  setShowCents(house.snapshot.preferences?.showCents === true);
  const data = {
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    today: house.today,
    editSnapshot: async () => {},
  } as unknown as Data;
  return renderToString(<DataContext.Provider value={data}>{node}</DataContext.Provider>);
};

const present = (...list: unknown[]): string[] =>
  list.filter((t) => t !== null && t !== undefined && t !== "").map(String);

const rowTokens = (r: ScheduleLine) =>
  present(
    r.title,
    r.sub,
    r.amount.text,
    r.date,
    r.status?.text,
    r.canEnd ? "Ended" : null,
    "Edit",
    r.canConfirm ? "Confirm" : null,
    ...r.offers.flatMap((o) => [o.text, "Accept", "Dismiss"]),
  );

const webRows = (html: string) =>
  html
    .split('<li class="sched-item"')
    .slice(1)
    .map((row) =>
      tokens(
        element(`<li${row}`, /<li/).replace(
          /<span class="sched-logo">[\s\S]*?<div class="sched-who">/,
          "",
        ),
      ),
    );

let rowsSeen = 0;
let offersSeen = 0;

const checkList = (house: Household) => {
  const html = render(house, <Schedule />);
  const v = views.schedule?.(house, { longer: house.snapshot }) as ScheduleListView;
  const rows = v.groups.flatMap((g) => g.rows);
  rowsSeen += rows.length;
  offersSeen += rows.reduce((n, r) => n + r.offers.length, 0);
  expect(webRows(html)).toEqual(rows.map(rowTokens));
  expect(html.match(/<h2>([^<]*)<\/h2>/g) ?? []).toEqual(
    v.groups.map((g) => `<h2>${g.label}</h2>`),
  );
  if (v.confirmAll) expect(tokens(html).join(" ")).toContain(v.confirmAll.label);
};

let billsSeen = 0;

const checkBills = (house: Household) => {
  const entries = house.snapshot.schedule ?? [];
  month = house.today.slice(0, 7);
  for (const { id } of entries) {
    const found = views.bill?.(house, { id, month }) as Record<string, any>;
    const html = render(house, <BillObject id={id} variant="page" onClose={() => {}} />);
    if (!found.page) {
      expect(tokens(html)).toContain(found.missing);
      continue;
    }
    billsSeen += 1;
    const page = found.page;
    const header = tokens(element(html, /<header/));
    expect(header.slice(0, 2)).toEqual([page.name, page.figure.label]);
    const props = tokens(element(html, /<div class="obj-props"/));
    expect(props).toEqual(
      present(
        "Merchant",
        page.merchant,
        "Due",
        page.due,
        "Status",
        page.status.label,
        page.plan ? "Plan" : null,
        page.plan ? (page.plan.text ?? "Set") : null,
        page.category ? "Category" : null,
        page.category?.name,
      ),
    );
    const payments = tokens(section(html, "Last payments"));
    expect(payments.filter((t) => t !== "—" && t !== "None")).toEqual(
      page.payments.length
        ? page.payments.flatMap((p: { date: string; amount: string }) => [p.date, p.amount])
        : payments.filter((t) => t !== "—" && t !== "None"),
    );
    expect(tokens(html).includes("Not a bill")).toBe(page.canNotABill);
  }
};

const offered = (): Household => {
  const snapshot = demoSnapshot();
  const first = snapshot.schedule?.[0];
  return {
    today: DEMO_TODAY,
    month: DEMO_TODAY.slice(0, 7),
    snapshot: {
      ...snapshot,
      schedule: (snapshot.schedule ?? []).map((e, i) => ({
        ...e,
        ...(i % 3 === 0 ? { amountCents: e.amountCents * 2, amountFrom: null } : {}),
        ...(i % 4 === 1 ? { state: "suggested" as const, strength: "strong" as const } : {}),
        ...(first && i % 5 === 2 ? { anchor: addDays(DEMO_TODAY, -200) } : {}),
      })),
    } as Snapshot,
  };
};

describe("the schedule and the bill page read the same on web and in the shared views", {
  timeout: 120_000,
}, () => {
  it("matches the list for demo data and 200 generated households", () => {
    checkList(offered());
    for (const house of households()) checkList(house);
    expect(rowsSeen).toBeGreaterThan(100);
    expect(offersSeen).toBeGreaterThan(0);
  }, 240_000);

  it("matches the bill page for demo data and 200 generated households", () => {
    checkBills(offered());
    for (const house of households()) checkBills(house);
    expect(billsSeen).toBeGreaterThan(50);
  }, 240_000);
});
