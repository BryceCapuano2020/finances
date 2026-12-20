import { describe, expect, it } from "vitest";
import type { Account } from "../domain.ts";
import { staleAccounts } from "./stale.ts";

const account = (id: string, patch: Partial<Account> = {}): Account => ({
  id,
  source: "plaid",
  externalId: id,
  name: id,
  institution: "Bank",
  type: "cash",
  subtype: "",
  balanceCents: 0,
  updatedAt: "2030-12-01T10:00:00Z",
  ...patch,
});

const ids = (list: Account[], lastCheck: (a: Account) => string = (a) => a.updatedAt) =>
  staleAccounts(list, "2030-12-10", lastCheck).map((a) => a.id);

describe("staleAccounts", () => {
  it("lists open synced accounts checked more than 3 days ago", () => {
    expect(ids([account("old")])).toEqual(["old"]);
  });
  it("skips closed accounts", () => {
    expect(ids([account("closed", { closedOn: "2030-12-02" })])).toEqual([]);
  });
  it("never counts manual accounts", () => {
    expect(ids([account("manual", { source: "manual" })])).toEqual([]);
  });
  it("uses the resolved last check, so a fresh item clears the account", () => {
    expect(ids([account("a")], () => "2030-12-09T00:00:00Z")).toEqual([]);
  });
  it("counts a Plaid account whose item is missing", () => {
    expect(ids([account("a", { updatedAt: "2030-12-02T00:00:00Z" })])).toEqual(["a"]);
  });
  it("is not stale exactly 3 days old", () => {
    expect(ids([account("edge", { updatedAt: "2030-12-07T10:00:00Z" })])).toEqual([]);
    expect(ids([account("past", { updatedAt: "2030-12-06T23:00:00Z" })])).toEqual(["past"]);
  });
  it("counts an account that needs a sign in even when its last check is recent", () => {
    const fresh = () => "2030-12-09T00:00:00Z";
    const needsSignIn = (a: Account) => a.id === "card";
    const list = [account("card"), account("ok")];
    expect(staleAccounts(list, "2030-12-10", fresh, needsSignIn).map((a) => a.id)).toEqual([
      "card",
    ]);
  });
  it("still skips closed and manual accounts that need a sign in", () => {
    const list = [account("c", { closedOn: "2030-12-02" }), account("m", { source: "manual" })];
    expect(
      staleAccounts(
        list,
        "2030-12-10",
        () => "2030-12-09",
        () => true,
      ),
    ).toEqual([]);
  });
});
