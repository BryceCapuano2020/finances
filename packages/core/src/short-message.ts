/** An error message can quote what the caller sent, so it is cut before it is returned. */
export const shortMessage = (message: string, max = 200): string =>
  message.length <= max
    ? message
    : `${message.slice(0, max - 3).replace(/[\ud800-\udbff]$/, "")}...`;
