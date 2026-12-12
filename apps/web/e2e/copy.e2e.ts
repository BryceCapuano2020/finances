import { expect, test } from "@playwright/test";
import { COPY_ALLOWLIST } from "./copy-allowlist.ts";
import { openDemo, ROUTES } from "./helpers.ts";

const MAX_LENGTH = 40;

for (const route of ROUTES) {
  test(`${route} keeps its copy to labels, numbers and markers`, async ({ page }) => {
    await openDemo(page, route);
    await page.waitForTimeout(200);
    const flagged = await page.evaluate(
      ({ allow, max }) => {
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
          if (/\byour\b/i.test(text) || text.length > max) out.push(text);
        }
        return out;
      },
      { allow: COPY_ALLOWLIST, max: MAX_LENGTH },
    );
    expect(flagged).toEqual([]);
  });
}
