import { listedRows, type Snapshot } from "@finances/core";
import { describe, expect, it } from "vitest";
import { makeAccount, makeCategory, makeTransaction } from "../../test/builders.ts";
import { testD1 } from "../../test/d1.ts";
import { d1Ledger } from "../db/ledger.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  let n = 0;
  const store = d1Ledger(testD1(), undefined, () => `id${++n}`);
  await store.upsertAccounts([makeAccount()]);
  await store.upsertCategories([makeCategory()]);
  const charge = { date: "2026-01-02", amountCents: -900, merchant: "Lantern Cafe" };
  const back = { date: "2026-01-03", amountCents: 400, merchant: "Friend", categoryId: null };
  await store.upsertTransactions([
    makeTransaction({ id: "waiting", pending: true, ...charge }),
    makeTransaction({ id: "posted", ...charge }),
    makeTransaction({ id: "backWaiting", pending: true, ...back }),
    makeTransaction({ id: "backPosted", ...back }),
    makeTransaction({ id: "other", date: "2026-01-02", amountCents: -500, merchant: "Kiosk" }),
  ]);
  const app = ledgerRoutes(() => store);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return res.status;
  };
  const shown = async () =>
    ((await store.snapshot("2026-01-01", "2026-12-31")).paybackLinks ?? []).map((l) => [
      l.id,
      l.chargeId,
      l.paybackId,
    ]);
  return { store, send, shown };
};

describe("a payback link made on a waiting row", () => {
  it("reads as a link of the posted rows, under its own id", async () => {
    const { store, shown } = await setup();
    await store.createPaybackLink("waiting", "backWaiting");
    expect(await shown()).toEqual([["manual:id1", "posted", "backPosted"]]);
  });

  it("gives way to a new link of the posted payback", async () => {
    const { store, send, shown } = await setup();
    await store.createPaybackLink("waiting", "backWaiting");
    await send("POST", "/payback-links", { chargeId: "other", paybackId: "backPosted" });
    expect(await shown()).toEqual([["manual:id2", "other", "backPosted"]]);
  });

  it("is removed for good with the link that shows", async () => {
    const { store, send, shown } = await setup();
    await store.createPaybackLink("waiting", "backWaiting");
    await store.createPaybackLink("posted", "backPosted");
    expect(await shown()).toEqual([["manual:id2", "posted", "backPosted"]]);
    expect(await send("DELETE", "/payback-links/manual:id2")).toBe(200);
    expect(await shown()).toEqual([]);
    expect(await send("DELETE", "/payback-links/manual:id2")).toBe(404);
  });
});

it("sends a moved link that the app can still read", async () => {
  const { store } = await setup();
  const fee = { date: "2026-01-05", amountCents: -700, merchant: "Gym" };
  await store.upsertTransactions([
    makeTransaction({ id: "monarch:w", pending: true, ...fee }),
    makeTransaction({ id: "monarch:p", ...fee }),
  ]);
  await store.createPaybackLink("monarch:w", "backPosted");
  const sent: Snapshot = JSON.parse(
    JSON.stringify(await store.snapshot("2026-01-01", "2026-12-31")),
  );
  const listed = listedRows(sent).map((t) => t.id);
  expect(listed).toContain("monarch:p");
  expect(listed).not.toContain("monarch:w");
});
