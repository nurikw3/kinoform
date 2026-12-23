/** This many like-named subjects are a crowd: told about together, and hiding a few of them is normal. */
export const CROWD = 5;

export const stemOf = (name: string): string => name.replace(/[-_ ]?\d+$/, '');

/** The stems that enough of these names share. */
export function crowdsOf(names: readonly string[]): Set<string> {
  const counts = new Map<string, number>();
  for (const name of names) counts.set(stemOf(name), (counts.get(stemOf(name)) ?? 0) + 1);
  return new Set([...counts].filter(([, count]) => count >= CROWD).map(([stem]) => stem));
}
