export const createRingBuffer = <T>(size: number) => {
  const items: T[] = [];
  return {
    items,
    push(item: T): void {
      items.push(item);
      if (items.length > size) items.shift();
    },
  };
};
