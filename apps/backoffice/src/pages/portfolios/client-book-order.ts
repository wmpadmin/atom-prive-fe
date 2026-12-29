/**
 * The Client Book's order (29 Dec 2026): the client the reader was last given or last opened comes first. Those with
 * neither keep the order the server sent, biggest first, below them.
 */
export function latestFirst<T extends { latestAt: string | null }>(clients: readonly T[]): T[] {
  const at = (one: T) => (one.latestAt ? Date.parse(one.latestAt) : 0);
  return [...clients].sort((a, b) => at(b) - at(a));
}
