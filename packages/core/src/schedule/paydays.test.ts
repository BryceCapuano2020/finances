import { describe, expect, it } from "vitest";
import { beforeNextPaycheck } from "./overview.ts";
import { settle } from "./settle.ts";
import { entry, monthly, row, rows } from "./testkit.ts";

const acme = entry({
  name: "Acme",
  amountCents: 200000,
  anchor: "2030-01-15",
  cadence: monthly(15),
});
const usual = rows(["2030-01-15", "2030-02-15"], 200000, "Acme");
const march = (today: string, t = usual) =>
  settle([acme], t, "2030-03-01", "2030-03-31", today)[0]?.status;

describe("paydays", () => {
  it("does not let a bonus before payday move the next paycheck", () => {
    const t = [...usual, row("2030-03-13", 120000, "Acme")];
    expect(beforeNextPaycheck([acme], t, "2030-03-14").paycheck?.dueOn).toBe("2030-03-15");
    expect(march("2030-03-15", t)).toBe("due");
  });

  it("counts a short check from half up once the date has passed", () => {
    const t = [...usual, row("2030-03-13", 120000, "Acme")];
    expect(march("2030-03-16", t)).toBe("paid");
  });

  it("counts a short check on the day itself", () => {
    expect(march("2030-03-15", [...usual, row("2030-03-15", 120000, "Acme")])).toBe("paid");
  });

  it("counts a full check that posts early", () => {
    expect(march("2030-03-14", [...usual, row("2030-03-13", 190000, "Acme")])).toBe("paid");
  });
});
