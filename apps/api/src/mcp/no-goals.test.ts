import { expect, it } from "vitest";
import { snapshotTools } from "../../test/mcp/snapshot.ts";
import { writeFixture } from "../../test/mcp/write-fixture.ts";
import { TOOL_ORDER } from "./contract.ts";
import { TOOLS } from "./registry.ts";

// Goals were scrapped on 2026-12-15. The one place the word may appear is the
// message that rejects a rule action that links a goal.
const REJECTION = "link_goal_id was removed";

const strip = (text: string) => text.replaceAll(REJECTION, "");

it("names no goal in any tool, title, description or schema", () => {
  expect(strip(JSON.stringify(snapshotTools(TOOLS)))).not.toMatch(/goal/i);
  expect(TOOL_ORDER.filter((name) => /goal/i.test(name))).toEqual([]);
});

it("returns no goals from get_plan or get_reference, and takes no goals section", async () => {
  const f = await writeFixture();
  const plan = await f.call("get_plan", {});
  const reference = await f.call("get_reference", {});
  expect(JSON.stringify([plan, reference])).not.toMatch(/goal/i);
  const asked = await f.call("get_reference", { sections: ["goals"] });
  expect(asked).toMatchObject({ ok: false, error: { code: "invalid_input" } });
});

it("refuses to delete a goal", async () => {
  const f = await writeFixture();
  expect(await f.call("delete_item", { kind: "goal", id: "g1" })).toMatchObject({
    ok: false,
    error: { code: "invalid_input" },
  });
});
