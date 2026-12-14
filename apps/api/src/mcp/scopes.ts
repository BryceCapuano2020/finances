export const READ = "ledger:read";
export const WRITE = "ledger:write";
export const SCOPES = [READ, WRITE];

export const canWrite = (scopes: readonly string[]) => scopes.includes(WRITE);
