export * from "@finances/views/rules/describe";

export type DropPlace = "before" | "after";

export const dropIndex = (from: number, target: number, place: DropPlace): number => {
  const slot = place === "before" ? target : target + 1;
  return from < slot ? slot - 1 : slot;
};
