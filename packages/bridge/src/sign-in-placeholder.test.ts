import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the sample server address is plain placeholder text", () => {
  const screen = readFileSync(
    new URL("../../../apps/ios/Finances/Screens/SignIn/SignInScreen.swift", import.meta.url),
    "utf8",
  );
  expect(screen).toContain('prompt: Text(verbatim: "https://finances.example.com")');
});
