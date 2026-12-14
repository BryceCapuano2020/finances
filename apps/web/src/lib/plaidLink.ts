const SCRIPT = "https://cdn.plaid.com/link/v2/stable/link-initialize.js";

export interface LinkResult {
  publicToken: string;
  institutionName: string;
  institutionId: string;
}

interface LinkMetadata {
  institution?: { name: string; institution_id: string } | null;
}

interface PlaidHandler {
  open(): void;
}

interface PlaidGlobal {
  create(config: {
    token: string;
    receivedRedirectUri?: string;
    onSuccess(publicToken: string, metadata: LinkMetadata): void;
    onExit(): void;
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

const toLinkResult = (publicToken: string, meta: LinkMetadata): LinkResult => ({
  publicToken,
  institutionName: meta.institution?.name ?? "",
  institutionId: meta.institution?.institution_id ?? "",
});

export const openPlaidLink = async (
  token: string,
  handlers: { onSuccess: (result: LinkResult) => void; onExit?: () => void },
  receivedRedirectUri?: string,
): Promise<void> => {
  const plaid = await loadPlaid();
  plaid
    .create({
      token,
      ...(receivedRedirectUri ? { receivedRedirectUri } : {}),
      onSuccess: (publicToken, meta) => handlers.onSuccess(toLinkResult(publicToken, meta)),
      onExit: () => handlers.onExit?.(),
    })
    .open();
};
