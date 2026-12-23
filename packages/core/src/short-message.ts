const MAX = 200;

/** An error message can quote what the caller sent, so it is cut before it is returned. */
export const shortMessage = (message: string): string =>
  message.length <= MAX
    ? message
    : `${message.slice(0, MAX - 3).replace(/[\ud800-\udbff]$/, "")}...`;
