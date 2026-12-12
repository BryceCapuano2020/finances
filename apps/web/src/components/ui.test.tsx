import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Segmented, Stat } from "./ui.tsx";

describe("ui", () => {
  it("puts the label before the number", () => {
    const html = renderToString(<Stat label="Net worth" value="$1" />);
    expect(html.indexOf("Net worth")).toBeLessThan(html.indexOf("$1"));
  });
  it("marks the selected segment", () => {
    const html = renderToString(
      <Segmented label="Range" options={["1M", "3M"]} value="3M" onChange={() => {}} />,
    );
    expect(html).toContain('aria-pressed="true"');
  });
});
