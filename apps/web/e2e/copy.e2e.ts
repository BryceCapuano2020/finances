import { expect, type Page, test } from "@playwright/test";
import { BANNED_PHRASES, COPY_ALLOWLIST } from "./copy-allowlist.ts";
import { FINE, SLOP } from "./copy-words.ts";
import { openDemo, ROUTES } from "./helpers.ts";

const MAX_LENGTH = 40;
const BANNED_WORDS = ["usual", "hero"];

const flaggedCopy = (page: Page) =>
  page.evaluate(
    ({ allow, max, phrases, words, slop, fine }) => {
      const sloppy = (text: string) =>
        new RegExp(slop, "iu").test(
          fine.reduce((t, ok) => t.replaceAll(ok, ""), text.toLowerCase()),
        );
      const skip = "details, .drawer, .empty, [role=dialog], script, style";
      const walker = document.createTreeWalker(
        document.querySelector("main") as Node,
        NodeFilter.SHOW_TEXT,
      );
      const out: string[] = [];
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
        const el = node.parentElement;
        if (!text || !el || el.closest(skip)) continue;
        const style = getComputedStyle(el);
        if (style.display === "none" || style.visibility === "hidden") continue;
        if (allow.includes(text)) continue;
        const title = el.closest(".banner-panel .label, .banner-bar, .tile .label");
        const sentence = title && /\b(is|holds|has|needs|are)\b/i.test(text);
        const banned = phrases.some((p) => text.toLowerCase().includes(p));
        const qualifier = /,\s+[a-z]/.test(text);
        // A balance below zero keeps its minus on the net worth figure, chart and table.
        const balance = el.closest(".wealth-chart, .wealth-table, .networth-head .value");
        const minus = !balance && /[-\u2212]\s?\$\d/.test(text);
        const bannedWord = words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
        if (
          sloppy(text) ||
          text.length > max ||
          sentence ||
          banned ||
          minus ||
          qualifier ||
          bannedWord
        )
          out.push(text);
      }
      for (const el of document.querySelectorAll("main [aria-label], main [title]")) {
        const label = `${el.getAttribute("aria-label") ?? ""} ${el.getAttribute("title") ?? ""}`;
        const named = words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(label));
        if (named || sloppy(label.trim())) out.push(label.trim());
      }
      return out;
    },
    {
      allow: COPY_ALLOWLIST,
      max: MAX_LENGTH,
      phrases: BANNED_PHRASES,
      words: BANNED_WORDS,
      slop: SLOP,
      fine: FINE,
    },
  );

for (const route of ROUTES) {
  test(`${route} keeps its copy to labels, numbers and markers`, async ({ page }) => {
    await openDemo(page, route);
    await page.waitForTimeout(200);
    const flagged = await flaggedCopy(page);
    expect(flagged).toEqual([]);
  });
}

test("the plan view against plan keeps its copy to labels and numbers", async ({ page }) => {
  await openDemo(page, "/budget");
  await page.getByRole("button", { name: "Against plan" }).click();
  expect(await flaggedCopy(page)).toEqual([]);
});
