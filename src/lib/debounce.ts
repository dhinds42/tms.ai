export interface Debounced<T extends unknown[]> { (...args: T): void; cancel(): void; flush(): void }
export function debounce<T extends unknown[]>(handler: (...args: T) => void, delay = 300): Debounced<T> {
  if (!Number.isFinite(delay) || delay < 0) throw new TypeError('Invalid debounce delay');
  let timer: ReturnType<typeof setTimeout> | undefined, pending: T | undefined;
  const cancel = (): void => { if (timer !== undefined) clearTimeout(timer); timer = undefined; pending = undefined; };
  const flush = (): void => { const args = pending; cancel(); if (args) handler(...args); };
  const invoke = (...args: T): void => { cancel(); pending = args; timer = setTimeout(flush, delay); };
  return Object.assign(invoke, { cancel, flush });
}
