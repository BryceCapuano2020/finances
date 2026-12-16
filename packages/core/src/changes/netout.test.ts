import { describe, expect, it } from "vitest";
import { netOutSession } from "./netout.ts";

const b = (id: string, over: { undoes?: string; undoneBy?: string } = {}) => ({ id, ...over });

describe("netOutSession", () => {
  const table: [string, ReturnType<typeof b>[], string[]][] = [
    ["keeps plain writes", [b("a"), b("c")], ["a", "c"]],
    ["drops a write and its undo", [b("x", { undoneBy: "u" }), b("u", { undoes: "x" })], []],
    ["keeps the other writes", [b("w"), b("x", { undoneBy: "u" }), b("u", { undoes: "x" })], ["w"]],
    [
      "keeps an undo of a write outside the session",
      [b("u", { undoes: "outside" }), b("w")],
      ["u", "w"],
    ],
    [
      "undo of an undo leaves the write to revert",
      [b("x"), b("u", { undoes: "x", undoneBy: "v" }), b("v", { undoes: "u" })],
      ["x"],
    ],
    ["keeps an undone write whose undo is outside", [b("x", { undoneBy: "u" })], ["x"]],
  ];
  it.each(table)("%s", (_, batches, planned) => {
    expect(netOutSession(batches).map((x) => x.id)).toEqual(planned);
  });
});
