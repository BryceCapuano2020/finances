export const feedRowRemovable = (accountId: unknown, feeds: readonly string[] = []) =>
  typeof accountId !== "string" || !feeds.includes(accountId);
