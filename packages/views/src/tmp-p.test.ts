import { addDays, DEMO_TODAY, demoAccountHistory, demoSnapshot } from "@finances/core";
import { it } from "vitest";
import { account } from "./account.ts";

it("p", () => {
  const s = demoSnapshot();
  const h = demoAccountHistory(addDays(DEMO_TODAY, -90), DEMO_TODAY);
  for (const id of ["card1", "checking", "auto"]) {
    const r = h.filter((x) => x.accountId === id);
    const v = account({ snapshot: s, today: DEMO_TODAY } as never, { id, demo: true }) as any;
    console.log(
      id,
      s.accounts.find((a) => a.id === id)?.balanceCents,
      r[0]?.balanceCents,
      r.at(-1)?.balanceCents,
      v?.account?.balance,
    );
  }
});
