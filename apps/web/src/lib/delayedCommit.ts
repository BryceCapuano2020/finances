const pending = new Set<() => void>();

export const delayedCommit = (commit: () => void) => {
  let done = false;
  const settle = () => {
    if (done) return;
    done = true;
    pending.delete(settle);
    commit();
  };
  pending.add(settle);
  return {
    settle,
    cancel: () => {
      done = true;
      pending.delete(settle);
    },
  };
};

export const flushDelayedCommits = () => {
  for (const settle of [...pending]) settle();
};

if (typeof window !== "undefined") window.addEventListener("pagehide", flushDelayedCommits);
