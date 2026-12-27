import { gapAreas } from "@finances/core";

export const shadeAreas = (line: number[], reference: number[], from: number) => {
  const points = (values: number[]) =>
    values.slice(from).map((cents, i) => ({ x: from + i, y: -cents }));
  return gapAreas(points(line), points(reference)).map(({ under, points }) => ({
    under,
    points: points.map(({ x, y }) => ({ index: x, cents: -y })),
  }));
};
