import { PREFERENCES } from "@finances/core";
import { describe, expect, it } from "vitest";
import { changeFixture } from "../../test/changes/fixture.ts";
import { ledgerRoutes } from "./ledger.ts";

const setup = async () => {
  const fixture = await changeFixture();
  const app = ledgerRoutes(() => fixture.ledger);
  const send = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json" },
      body: body === undefined ? null : JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) as Record<string, any> };
  };
  const value = async (key: string) =>
    (await send("GET", "/preferences")).body.preferences.find((p: { key: string }) => p.key === key)
      ?.value;
  return { ...fixture, send, value };
};

describe("preferences", () => {
  it("lists every key with value, default and metadata", async () => {
    const { send } = await setup();
    const { status, body } = await send("GET", "/preferences");
    expect(status).toBe(200);
    expect(body.preferences.map((p: { key: string }) => p.key)).toEqual(Object.keys(PREFERENCES));
    expect(body.preferences[0]).toEqual({
      key: "showCents",
      value: false,
      type: "boolean",
      default: false,
      label: "Show cents",
      description: PREFERENCES.showCents.description,
      onDisplayPage: true,
    });
  });

  it.each([
    [{}],
    [{ showCents: "yes" }],
    [{ nope: true }],
    [{ showCents: true, planCompare: "never" }],
  ])("rejects %j and writes nothing", async (body) => {
    const { send, latest, value } = await setup();
    const res = await send("PATCH", "/preferences", body);
    expect(res.status).toBe(400);
    expect(res.body.error).toEqual(expect.any(String));
    expect(await latest()).toBeUndefined();
    expect(await value("showCents")).toBe(false);
  });

  it("saves a partial patch as one change batch that undo restores", async () => {
    const { send, latest, value, expectUndoRestores, ledger } = await setup();
    await expectUndoRestores(async () => {
      const res = await send("PATCH", "/preferences", { showCents: true, planCompare: "plan" });
      expect(res.status).toBe(200);
      expect(await value("showCents")).toBe(true);
      expect(await value("compareTo")).toBe("usual");
      const batch = await latest();
      expect(batch?.rows).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ entity: "setting", entityId: "preference:showCents" }),
          expect.objectContaining({ entity: "setting", entityId: "preference:planCompare" }),
        ]),
      );
      expect(batch?.rows[0]?.label).toBe("Show cents");
    });
    await send("PATCH", "/preferences", { showCents: true });
    await expectUndoRestores(() => send("PATCH", "/preferences", { showCents: false }));
    expect((await ledger.snapshot("2030-01-01", "2030-01-31")).preferences?.showCents).toBe(true);
  });

  it("keeps the view settings endpoint on the same store", async () => {
    const { send, value, ledger } = await setup();
    const chosen = { spendingChart: "difference", compareTo: "lastYear" };
    expect(await send("PUT", "/view-settings", chosen)).toEqual({ status: 200, body: chosen });
    expect(await value("spendingChart")).toBe("difference");
    expect((await ledger.snapshot("2030-01-01", "2030-01-31")).viewSettings).toEqual(chosen);
  });
});
