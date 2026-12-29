/** A promise the test resolves itself, for work that has to take until something else happened */
export function deferred<T = void>() {
  const answer: { resolve: (value: T) => void } = { resolve: () => {} };
  const promise = new Promise<T>((resolve) => {
    answer.resolve = resolve;
  });
  return { promise, resolve: (value: T) => answer.resolve(value) };
}
