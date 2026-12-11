import { expect, it } from "vitest";
import { TOKEN_KEY } from "../../../test/plaid/fake.ts";
import { tokenVault } from "./vault.ts";

it("round-trips and never repeats ciphertext", async () => {
  const vault = await tokenVault(TOKEN_KEY);
  const a = await vault.seal("access-secret");
  const b = await vault.seal("access-secret");
  expect(a).not.toBe(b);
  expect(a).not.toContain("access-secret");
  expect(await vault.open(a)).toBe("access-secret");
});

it("rejects tampering and short keys", async () => {
  const vault = await tokenVault(TOKEN_KEY);
  const sealed = await vault.seal("x");
  const tampered = `${sealed.slice(0, -4)}AAAA`;
  await expect(vault.open(tampered)).rejects.toThrow();
  await expect(tokenVault(btoa("short"))).rejects.toThrow("32 bytes");
});
