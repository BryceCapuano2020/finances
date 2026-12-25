const EDGE_PX = 20;
const SLOP_PX = 8;

export type Intent = "wait" | "swipe" | "leave";

export const startsSwipe = (pointerType: string, x: number) =>
  pointerType !== "mouse" && x >= EDGE_PX;

export const intent = (dx: number, dy: number): Intent => {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP_PX) return "wait";
  return dx > Math.abs(dy) ? "swipe" : "leave";
};

export const confirms = (dx: number, width: number) => dx >= width / 3;
