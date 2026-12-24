import { views } from "@finances/views";
import { renderToString } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Household, households } from "./households.ts";
import { attributes, element, section, tokens } from "./html.ts";
import { dataFor, stubbedWindow } from "./object-web.ts";

let MerchantObject: typeof import("../../screens/objects/MerchantObject.tsx").MerchantObject;
let DataContext: typeof import("../../data.tsx").DataContext;
let setShowCents: typeof import("../../lib/format.ts").setShowCents;

beforeAll(async () => {
  vi.stubGlobal("window", stubbedWindow());
  vi.resetModules();
  vi.doMock("../../router.ts", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../../router.ts")>()),
    useLocation: () => ({ path: "/", params: new URLSearchParams() }),
  }));
  ({ MerchantObject } = await import("../../screens/objects/MerchantObject.tsx"));
  ({ DataContext } = await import("../../data.tsx"));
  ({ setShowCents } = await import("../../lib/format.ts"));
});
afterAll(() => {
  setShowCents(false);
  vi.unstubAllGlobals();
});

type Shared = Record<string, any>;

const web = (house: Household, id: string): string => {
  setShowCents(house.snapshot.preferences?.showCents === true);
  return renderToString(
    <DataContext.Provider value={dataFor(house)}>
      <MerchantObject id={id} variant="page" onClose={() => {}} />
    </DataContext.Provider>,
  );
};

const check = (house: Household, id: string) => {
  const html = web(house, id);
  const v = views.merchantPage?.(
    { snapshot: house.snapshot, today: house.today },
    { id },
  ) as Shared;
  const head = tokens(element(html, /<header class="obj-head"/)).filter((t) => t !== "<i></i>");
  expect(head).toContain(v.name);
  const figure = tokens(element(html, /<div class="obj-figure"/));
  expect(figure.slice(0, 2)).toEqual([v.figure.label, v.figure.value]);
  if (v.chip) expect(figure).toContain(v.chip.amount);
  else expect(figure).toHaveLength(2);
  const props = tokens(element(html, /<div class="obj-props"/)).filter((t) => t !== "<i></i>");
  expect(props[1]).toBe(v.category?.name ?? props[1]);
  expect(html.includes("data-rule-link")).toBe(v.rule !== null && v.category !== null);
  const labels = attributes(element(html, /<div class="obj-chart-wrap"/), "aria-label");
  for (const bar of v.chart.bars) expect(labels).toContain(`${bar.label} ${bar.value}`);
  const paybacks = tokens(section(html, "Paybacks")).filter((t) => t !== "Paybacks");
  expect(paybacks).toEqual(
    v.paybacks.flatMap((r: Shared) => [
      r.title,
      r.date,
      ...r.tags.filter((tag: string) => tag === "Never posted" || tag === "Excluded"),
      r.amount.text,
    ]),
  );
};

const run = (house: Household) => {
  const ids = [...new Set(house.snapshot.transactions.map((t) => t.sourceMerchant ?? t.merchant))];
  for (const id of ids.slice(0, 4)) check(house, id);
};

describe("merchant page reads the same on web and in the shared view", () => {
  const all = households();

  it("matches for demo data", () => {
    const [demo] = all as [Household];
    run(demo);
    for (const link of demo.snapshot.paybackLinks ?? []) {
      const charge = demo.snapshot.transactions.find((t) => t.id === link.chargeId);
      if (charge) check(demo, charge.sourceMerchant ?? charge.merchant);
    }
  });

  it("matches for 200 generated households", () => {
    all.slice(1).forEach(run);
  }, 120_000);
});
