import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skeleton } from "./Skeleton.tsx";

describe("Skeleton", () => {
  it("renders a page head and blocks at once", () => {
    const html = renderToString(<Skeleton />);
    expect(html).toContain("skeleton-bar wide");
    expect(html.match(/skeleton-block/g)?.length).toBe(2);
  });
});
