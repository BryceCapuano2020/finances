import { describe, expect, it } from "vitest";
import { commandFor, type KeyLike } from "./keys.ts";

const key = (k: string, extra: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  metaKey: false,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  typing: false,
  chord: false,
  ...extra,
});

describe("commandFor in card mode", () => {
  it.each([
    ["1", { type: "pick", index: 0 }],
    ["2", { type: "pick", index: 1 }],
    ["3", { type: "pick", index: 2 }],
    ["o", { type: "other" }],
    ["e", { type: "confirm" }],
    ["E", { type: "confirm" }],
    ["r", { type: "rule" }],
    ["p", { type: "payback" }],
    ["x", { type: "exclude" }],
    ["j", { type: "next" }],
    ["k", { type: "prev" }],
    ["ArrowDown", { type: "next" }],
    ["ArrowUp", { type: "prev" }],
    ["ArrowRight", { type: "next" }],
    ["ArrowLeft", { type: "prev" }],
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

describe("commandFor around chords and search", () => {
  it("leaves the key after g to the chord handler", () => {
    for (const k of ["r", "k", "e", "x", "j", "ArrowRight"])
      expect(commandFor(key(k, { chord: true }), "card")).toBeNull();
  });

  it("leaves slash to the shell search", () => {
    expect(commandFor(key("/"), "card")).toBeNull();
  });
});

describe("commandFor in picker mode", () => {
  it("only closes", () => {
    expect(commandFor(key("Escape"), "picker")).toEqual({ type: "close" });
    expect(commandFor(key("e"), "picker")).toBeNull();
  });
});

describe("key auto-repeat", () => {
  it.each(["e", "r", "x", "p", "o", "1", "2", "3"])("ignores a repeated %s", (k) => {
    expect(commandFor(key(k, { repeat: true }), "card")).toBeNull();
    expect(commandFor(key(k, { repeat: false }), "card")).not.toBeNull();
  });
  it.each(["j", "k", "ArrowDown", "ArrowUp"])("still repeats %s", (k) => {
    expect(commandFor(key(k, { repeat: true }), "card")).not.toBeNull();
  });
});

describe("undo chord", () => {
  it("undoes on Ctrl+Z and Meta+Z", () => {
    expect(commandFor(key("z", { ctrlKey: true }), "card")).toEqual({ type: "undo" });
    expect(commandFor(key("z", { metaKey: true }), "card")).toEqual({ type: "undo" });
  });
  it("ignores Shift and Alt variants", () => {
    expect(commandFor(key("z", { ctrlKey: true, shiftKey: true }), "card")).toBeNull();
    expect(commandFor(key("z", { metaKey: true, shiftKey: true }), "card")).toBeNull();
    expect(commandFor(key("z", { ctrlKey: true, altKey: true }), "card")).toBeNull();
  });
});
