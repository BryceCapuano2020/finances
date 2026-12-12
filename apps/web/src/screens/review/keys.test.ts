import { describe, expect, it } from "vitest";
import { commandFor, type KeyLike } from "./keys.ts";

const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  typing: false,
  ...extra,
});

describe("commandFor in card mode", () => {
  it.each([
    ["1", { type: "pick", index: 0 }],
    ["2", { type: "pick", index: 1 }],
    ["3", { type: "pick", index: 2 }],
    ["/", { type: "other" }],
    ["e", { type: "confirm" }],
    ["E", { type: "confirm" }],
    ["r", { type: "rule" }],
    ["p", { type: "payback" }],
    ["x", { type: "exclude" }],
    ["j", { type: "next" }],
    ["k", { type: "prev" }],
    ["ArrowDown", { type: "next" }],
    ["ArrowUp", { type: "prev" }],
  ])("maps %s", (k, command) => {
    expect(commandFor(key(k), "card")).toEqual(command);
  });

  it("ignores unmapped keys", () => {
    expect(commandFor(key("4"), "card")).toBeNull();
    expect(commandFor(key("g"), "card")).toBeNull();
    expect(commandFor(key("Escape"), "card")).toBeNull();
  });

  it("maps command Z and control Z to undo", () => {
    expect(commandFor(key("z", { metaKey: true }), "card")).toEqual({ type: "undo" });
    expect(commandFor(key("z", { ctrlKey: true }), "card")).toEqual({ type: "undo" });
  });

  it("leaves other modified keys to the browser", () => {
    expect(commandFor(key("e", { metaKey: true }), "card")).toBeNull();
    expect(commandFor(key("k", { metaKey: true }), "card")).toBeNull();
    expect(commandFor(key("x", { altKey: true }), "card")).toBeNull();
  });

  it("ignores everything while a text input has focus", () => {
    expect(commandFor(key("e", { typing: true }), "card")).toBeNull();
    expect(commandFor(key("z", { metaKey: true, typing: true }), "card")).toBeNull();
  });
});

describe("commandFor in payback mode", () => {
  it("picks a candidate by number", () => {
    expect(commandFor(key("1"), "payback")).toEqual({ type: "candidate", index: 0 });
    expect(commandFor(key("4"), "payback")).toEqual({ type: "candidate", index: 3 });
  });

  it("maps n to no match and Escape to close", () => {
    expect(commandFor(key("n"), "payback")).toEqual({ type: "noMatch" });
    expect(commandFor(key("Escape"), "payback")).toEqual({ type: "close" });
  });

  it("does not run card keys", () => {
    expect(commandFor(key("e"), "payback")).toBeNull();
    expect(commandFor(key("j"), "payback")).toBeNull();
  });
});

describe("commandFor in picker mode", () => {
  it("only closes", () => {
    expect(commandFor(key("Escape"), "picker")).toEqual({ type: "close" });
    expect(commandFor(key("e"), "picker")).toBeNull();
  });
});
