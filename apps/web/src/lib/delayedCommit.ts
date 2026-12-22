const pending = new Set<() => void>();
let flushing = false;

/** True while the commits below run because the page is being left. */
export const isFlushing = (): boolean => flushing;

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
  flushing = true;
  try {
    for (const settle of [...pending]) settle();
  } finally {
    flushing = false;
  }
};

if (typeof window !== "undefined") window.addEventListener("pagehide", flushDelayedCommits);
