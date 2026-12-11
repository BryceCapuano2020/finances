const SCRIPT = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";

interface PlaidHandler {
  open(): void;
}

interface PlaidGlobal {
  create(config: {
    token: string;
    onSuccess(publicToken: string, metadata: { institution?: { name: string } | null }): void;
  }): PlaidHandler;
}

let loading: Promise<PlaidGlobal> | null = null;

const loadPlaid = (): Promise<PlaidGlobal> => {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => resolve((window as unknown as { Plaid: PlaidGlobal }).Plaid);
    script.onerror = () => {
      loading = null;
      reject(new Error("Could not load Plaid Link"));
    };
    document.head.append(script);
  });
  return loading;
};

export const openPlaidLink = async (
  token: string,
  onSuccess: (publicToken: string, institutionName: string) => void,
): Promise<void> => {
  const plaid = await loadPlaid();
  plaid
    .create({
      token,
      onSuccess: (publicToken, meta) => onSuccess(publicToken, meta.institution?.name ?? ""),
    })
    .open();
};
