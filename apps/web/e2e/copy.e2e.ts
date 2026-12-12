import { expect, test } from "@playwright/test";
import { BANNED_PHRASES, COPY_ALLOWLIST } from "./copy-allowlist.ts";
import { openDemo, ROUTES } from "./helpers.ts";

const MAX_LENGTH = 40;

for (const route of ROUTES) {
  test(`${route} keeps its copy to labels, numbers and markers`, async ({ page }) => {
    await openDemo(page, route);
    await page.waitForTimeout(200);
    const flagged = await page.evaluate(
      ({ allow, max, phrases }) => {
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
          if (/\byour\b/i.test(text) || text.length > max || sentence || banned) out.push(text);
        }
        return out;
      },
      { allow: COPY_ALLOWLIST, max: MAX_LENGTH, phrases: BANNED_PHRASES },
    );
    expect(flagged).toEqual([]);
  });
}
