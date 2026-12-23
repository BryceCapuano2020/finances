import { views } from "@finances/views";
import { demoPlaidItems } from "@finances/views/connections/demo-items";
import { demoConnections } from "@finances/views/settings/demo-agents";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SyncPill } from "../../components/SyncPill.tsx";
import { type Data, DataContext } from "../../data.tsx";
import { AgentRow } from "../../screens/agents/AgentRow.tsx";
import { PreferenceControl } from "../../screens/display/PreferenceControl.tsx";
import { type Household, households } from "./households.ts";
import { attributes, tokens } from "./html.ts";

type Shown = Record<string, any>;

const shared = (house: Household, name: string, params: object = {}): Shown =>
  views[name]?.(
    { snapshot: house.snapshot, today: house.today },
    params as Record<string, unknown>,
  ) as Shown;

const inContext = (data: object, children: React.ReactNode): string =>
  renderToString(<DataContext.Provider value={data as Data}>{children}</DataContext.Provider>);

const nowOf = (house: Household) => Date.parse(`${house.today}T08:00:00Z`);

describe("settings reads the same on web and in the shared view", () => {
  const all = households();

  it("shows the sync pill web shows", () => {
    for (const house of all) {
      for (const items of [[], demoPlaidItems()]) {
        for (const syncs of [{}, { plaid: { ok: false } }]) {
          const nowMs = nowOf(house);
          const data = {
            snapshot: house.snapshot,
            today: house.today,
            plaidItems: items,
            syncs,
            nowMs,
          };
          const html = inContext(data, <SyncPill />);
          const view = shared(house, "syncStatus", {
            items: JSON.stringify({ items }),
            syncs: JSON.stringify(syncs),
            nowMs,
          });
          expect(tokens(html)).toEqual([view.text]);
          expect(attributes(html, "aria-label")).toEqual([view.detail]);
        }
      }
    }
  });

  it("shows each agent as web does", () => {
    const [demo] = all as [Household];
    const nowMs = nowOf(demo);
    const rows = shared(demo, "agents", { demo: true, nowMs }).rows as Shown[];
    for (const [i, connection] of demoConnections().entries()) {
      const html = inContext(
        { nowMs },
        <AgentRow
          connection={connection}
          revoked={false}
          onRevoke={() => {}}
          onSaveCap={async () => true}
        />,
      );
      const row = rows[i] as Shown;
      expect(tokens(html)).toEqual(
        expect.arrayContaining([row.name, row.access, row.lastUsed, row.connected]),
      );
      if (row.write) {
        expect(tokens(html)).toContain(row.used);
        expect(attributes(html, "value")).toContain(row.cap);
        expect(attributes(html, "style")).toContain(`width:${row.fraction * 100}%`);
      }
    }
  });

  it("shows the Display switches web shows", () => {
    for (const house of all.slice(0, 40)) {
      for (const row of shared(house, "display").rows as Shown[]) {
        const html = renderToString(
          <PreferenceControl name={row.key} value={row.on} onChange={() => {}} />,
        );
        expect(tokens(html)).toContain(row.label);
        expect(html.includes('aria-checked="true"')).toBe(row.on);
      }
    }
  });
});
