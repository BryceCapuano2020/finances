import { describe, expect, it } from "vitest";
import { type Files, read, sources } from "./files.ts";
import { gaps, written } from "./gaps.ts";
import { webPreferences } from "./web.ts";

const files = sources();
const listed = written(read("docs/ios.md"));

const added = (path: string, find: string, insert: string): Files => {
  const text = files[path] ?? "";
  expect(text).toContain(find);
  return { ...files, [path]: text.replace(find, `${insert}${find}`) };
};

const known = gaps(files);
const fresh = (found: string[]) => found.filter((gap) => !known.includes(gap));

describe("iPhone parity with web", () => {
  it("has an iPhone counterpart or a written reason for all that web has", () => {
    expect(
      known.filter((gap) => !listed.includes(gap)),
      `The web app has these and the iPhone app does not. Build them, or add a row for each to "Not on the iPhone" in docs/ios.md.`,
    ).toEqual([]);
  });

  it("keeps no reason for a gap that is closed", () => {
    expect(
      listed.filter((row, i) => !known.includes(row) || listed.indexOf(row) !== i),
      `These rows in "Not on the iPhone" in docs/ios.md are no longer gaps, or are there twice. Delete them.`,
    ).toEqual([]);
  });

  it("notices a new room", () => {
    const changed = added(
      "apps/web/src/rooms.tsx",
      `  object: lazyPart`,
      `  "/loans": lazyPart(() => import("./screens/Loans.tsx").then((m) => m.Loans)),\n`,
    );
    expect(fresh(gaps(changed))).toEqual(["room loans"]);
  });

  it("notices a new kind of page", () => {
    const changed = added("apps/web/src/lib/hashRoute.ts", "  merchant: { root", "  goal: {},\n");
    expect(fresh(gaps(changed))).toEqual(["page goal"]);
  });

  it("notices a new Display preference", () => {
    const preferences = webPreferences({ confetti: { onDisplayPage: true }, hidden: {} });
    expect(preferences).toEqual(["confetti"]);
    expect(fresh(gaps(files, [...webPreferences(), ...preferences]))).toEqual([
      "preference confetti",
    ]);
  });

  it("notices a new write", () => {
    const changed = {
      ...files,
      "apps/web/src/lib/loans.ts": `const one = (id: string) => \`/api/loans/\${id}\`;\nputJson<{ a: B<C> }>(\n  one(x),\n  {},\n);\npostJson("/api/loans");`,
    };
    expect(fresh(gaps(changed))).toEqual(["write POST api/loans", "write PUT api/loans/:"]);
  });

  it("refuses a write whose path it cannot read", () => {
    const changed = { ...files, "apps/web/src/lib/loans.ts": "postJson(pathFrom.settings, {});" };
    expect(() => gaps(changed)).toThrow("Cannot read the path of postJson");
  });
});
