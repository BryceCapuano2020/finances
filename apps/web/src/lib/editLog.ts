type Change<T> = (state: T) => T;

/**
 * What the server last said, and the edits made since that it has not refused. A refused edit goes
 * back to that, whatever was edited after it and even when nothing can be read.
 */
export const createEditLog = <T>() => {
  let said: T | null = null;
  let edits = new Set<{ change: Change<T> }>();
  return {
    read: (fresh: T): void => {
      said = fresh;
      edits = new Set();
    },
    add: (change: Change<T>) => {
      const edit = { change };
      edits.add(edit);
      return (): void => {
        edits.delete(edit);
      };
    },
    amend: (change: Change<T>): void => {
      if (said !== null) said = change(said);
    },
    replay: (): T | null =>
      said === null ? null : [...edits].reduce<T>((state, edit) => edit.change(state), said),
  };
};
