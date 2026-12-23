import { describe, expect, it, vi } from "vitest";
import type { ToastAction, ToastApi } from "../components/Toast.tsx";
import { undoBatch } from "./undoBatch.ts";

// A toast stand-in that behaves like the real one: showing a new toast expires the old one.
const fakeToast = () => {
  let live: { message: string; action: ToastAction } | null = null;
  const api: ToastApi = {
    refuse: () => 0,
    show: (message, action) => {
      const previous = live;
      live = { message, action: action as ToastAction };
      previous?.action.onExpire?.();
      return 1;
    },
    dismiss: () => {},
  };
  return {
    api,
    message: () => live?.message,
    undo: () => live?.action.run(),
    expire: () => live?.action.onExpire?.(),
  };
};

const setup = () => {
  const toast = fakeToast();
  const batch = undoBatch((labels) =>
    labels.length === 1 ? `Dismissed ${labels[0]}` : `Dismissed ${labels.length} items`,
  );
  const calls = { hide: vi.fn(), commit: vi.fn(), restore: vi.fn() };
  const add = (label: string) =>
    batch(toast.api, {
      label,
      hide: () => calls.hide(label),
      commit: () => calls.commit(label),
      restore: () => calls.restore(label),
    });
  return { toast, add, calls };
};

describe("undoBatch", () => {
  it("hides at once and commits nothing until the toast expires", () => {
    const { toast, add, calls } = setup();
    add("Rent");
    expect(calls.hide).toHaveBeenCalledWith("Rent");
    expect(calls.commit).not.toHaveBeenCalled();
    toast.expire();
    expect(calls.commit).toHaveBeenCalledTimes(1);
  });

  it("merges removes inside the window into one toast and one Undo", () => {
    const { toast, add, calls } = setup();
    add("Rent");
    add("Idle cash");
    expect(toast.message()).toBe("Dismissed 2 items");
    expect(calls.commit).not.toHaveBeenCalled();
    toast.undo();
    expect(calls.restore.mock.calls.map((c) => c[0])).toEqual(["Rent", "Idle cash"]);
    toast.expire();
    expect(calls.commit).not.toHaveBeenCalled();
  });

  it("commits every item when the merged toast expires", () => {
    const { toast, add, calls } = setup();
    add("Rent");
    add("Idle cash");
    toast.expire();
    expect(calls.commit.mock.calls.map((c) => c[0])).toEqual(["Rent", "Idle cash"]);
  });

  it("starts a fresh batch after the last one closed", () => {
    const { toast, add, calls } = setup();
    add("Rent");
    toast.expire();
    add("Idle cash");
    expect(toast.message()).toBe("Dismissed Idle cash");
    toast.undo();
    expect(calls.restore.mock.calls.map((c) => c[0])).toEqual(["Idle cash"]);
  });
});
