import { ledgerRoutes } from "../src/routes/ledger.ts";
import { runSync } from "../src/sync.ts";
import { makeTransaction } from "./builders.ts";
import { writeFixture } from "./mcp/write-fixture.ts";

export const POWER = {
  kind: "bill",
  name: "City Power",
  amountCents: -9_000,
  cadence: { every: "month", interval: 1, day: 5 },
  anchor: "2030-01-05",
};

/** The write fixture's household, asked through the real routes and tools. */
export const scheduleFixture = async () => {
  const fixture = await writeFixture();
  const app = ledgerRoutes(() => fixture.ledger);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  const add = async (...entries: object[]) => {
    const res = await send("POST", "/schedule", { entries });
    if (res.status !== 200) throw new Error(JSON.stringify(res.body));
    return res.body as { ids: string[]; changeId: string };
  };
  const stored = () => fixture.ledger.scheduleEntries();
  /** Three monthly charges, then a sync. */
  const suggest = async () => {
    await fixture.ledger.upsertTransactions(
      ["2029-11-20", "2029-12-20", "2030-01-20"].map((date) =>
        makeTransaction({
          id: `s${date}`,
          date,
          amountCents: -1_500,
          merchant: "Streamly",
          rawDescription: "STREAMLY",
          categoryId: null,
        }),
      ),
    );
    await runSync(fixture.ledger, [], "2030-02-01", () => "2030-02-01T12:00:00Z");
  };
  const history = (date: string) =>
    fixture.ledger.upsertTransactions([
      makeTransaction({ id: `h${date}`, date, amountCents: -100, merchant: "Corner Shop" }),
    ]);
  return { ...fixture, send, add, stored, suggest, history };
};
