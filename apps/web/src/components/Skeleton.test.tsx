import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Skeleton } from "./Skeleton.tsx";

describe("Skeleton", () => {
  it("renders nothing during the first 150ms", () => {
    expect(renderToString(<Skeleton />)).toBe("");
  });
});
