/** What must be saved before the page reloads into a new version. Each says whether it worked */
const savers = new Set<() => Promise<boolean>>()

export function onBeforeUpdate(save: () => Promise<boolean>): () => void {
  savers.add(save)
  return () => void savers.delete(save)
}

export async function saveBeforeUpdate(): Promise<boolean> {
  return (await Promise.all([...savers].map((save) => save()))).every(Boolean)
}
