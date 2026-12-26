/** Minimal in-memory navigator.locks: one exclusive FIFO queue per name, with abortable waiting. */
export function createFakeLocks() {
  const tails = new Map<string, Promise<unknown>>()
  return {
    request<T>(
      name: string,
      { signal }: { signal: AbortSignal },
      callback: () => Promise<T>
    ): Promise<T> {
      const previous = tails.get(name) ?? Promise.resolve()
      const aborted = new Promise<never>((_, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
      })
      aborted.catch(() => {})
      const result = Promise.race([previous, aborted]).then(callback)
      tails.set(name, Promise.all([previous, result.catch(() => {})]))
      return result
    }
  }
}
