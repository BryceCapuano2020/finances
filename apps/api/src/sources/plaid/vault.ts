const IV_BYTES = 12;
const KEY_BYTES = 32;

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export const tokenVault = async (keyBase64: string) => {
  const raw = fromBase64(keyBase64);
  if (raw.length !== KEY_BYTES) throw new Error("PLAID_TOKEN_KEY must be 32 bytes, base64 encoded");
  const key = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  return {
    async seal(text: string): Promise<string> {
      const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
      const data = new TextEncoder().encode(text);
      const sealed = new Uint8Array(
        await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, data),
      );
      return toBase64(Uint8Array.from([...iv, ...sealed]));
    },
    async open(sealed: string): Promise<string> {
      const bytes = fromBase64(sealed);
      const iv = bytes.slice(0, IV_BYTES);
      const data = bytes.slice(IV_BYTES);
      return new TextDecoder().decode(
        await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data),
      );
    },
  };
};

export type TokenVault = Awaited<ReturnType<typeof tokenVault>>;
