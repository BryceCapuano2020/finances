import type { Page, Route } from "@playwright/test";
import { demoSnapshot } from "../src/fixtures.ts";

// More than the keys a search run presses.
const COUNTED_ROWS = 45;

// One row for each key: the row with n letters leaves the list on key n + 1, so every key has a row
// whose going can be timed. They sit beside the demo rows, which stay the weight of the list.
const world = () => {
  const demo = demoSnapshot();
  const [like] = demo.transactions;
  if (!like) throw new Error("the demo has no rows");
  const counted = Array.from({ length: COUNTED_ROWS }, (_, i) => ({
    ...like,
    id: `count-${i + 1}`,
    date: demo.asOf,
    merchant: `Count ${"a".repeat(i + 1)}`,
  }));
  return { ...demo, transactions: [...counted, ...demo.transactions] };
};

export const countedRowId = (textLength: number) => `count-${textLength - 1}`;

/** A list too long to be whole, so each key asks for its total. `asked` gets each text asked. */
export const searchRoutes = (asked: string[]) => {
  const demo = world();
  return {
    "GET /api/snapshot": (r: Route) => r.fulfill({ json: demo }),
    "GET /api/transactions": (r: Route) => r.fulfill({ json: demo.transactions }),
    "GET /api/transactions/total": (r: Route) => {
      asked.push(new URL(r.request().url()).searchParams.get("text") ?? "");
      return r.fulfill({ json: { label: "spent", cents: 100 } });
    },
  };
};

/**
 * Times the next key press to the frame after the row has left the page. Call the returned function
 * after the press.
 */
export const timeRowGone = async (page: Page, id: string): Promise<() => Promise<number>> => {
  const armed = await page.evaluateHandle((rowId) => {
    const row = () => document.querySelector(`[data-tx-id="${rowId}"]`);
    if (!row()) throw new Error(`${rowId} is not on the page`);
    let pressed = 0;
    addEventListener("keydown", (e) => (pressed = e.timeStamp), { capture: true, once: true });
    return {
      gone: new Promise<number>((resolve) => {
        const watch = new MutationObserver(() => {
          if (row()) return;
          watch.disconnect();
          requestAnimationFrame(() => setTimeout(() => resolve(performance.now() - pressed)));
        });
        watch.observe(document.body, { childList: true, subtree: true });
      }),
    };
  }, id);
  return () => armed.evaluate(({ gone }) => gone);
};
