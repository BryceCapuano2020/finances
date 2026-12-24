import { historyStart } from "@finances/core";
import { presentAccounts } from "@finances/views/present-accounts";
import type { Data } from "../../data.tsx";
import type { Household } from "./households.ts";

export const dataFor = (house: Household): Data =>
  ({
    snapshot: presentAccounts(house.snapshot),
    allAccounts: house.snapshot.accounts,
    today: house.today,
    historyFrom: historyStart(house.today),
    demo: true,
  }) as unknown as Data;

export const stubbedWindow = () => ({
  matchMedia: () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
  addEventListener: () => {},
  removeEventListener: () => {},
  location: { hash: "" },
});
