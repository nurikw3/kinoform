export interface Pair {
  /** Value of ?scene= in the address. */
  id: string;
  /** Ids in the scene registry. */
  before: string;
  after: string;
  beforeLabel: string;
  afterLabel: string;
}

export const PAIRS: readonly Pair[] = [
  {
    id: 'bowling',
    before: 'bowling-before',
    after: 'bowling-after',
    beforeLabel: 'The camera overtakes the ball',
    afterLabel: 'The camera stays behind the ball',
  },
  {
    id: 'cup',
    before: 'cup-before',
    after: 'cup-after',
    beforeLabel: 'The camera loses the cup',
    afterLabel: 'The cup stays in view',
  },
  {
    id: 'tower',
    before: 'tower-before',
    after: 'tower-after',
    beforeLabel: 'The ball rolls out of frame',
    afterLabel: 'The ball comes to rest in view',
  },
];

/** An unknown or missing value falls back to the first pair. */
export function pairFromSearch(search: string, pairs: readonly Pair[] = PAIRS): Pair {
  const id = new URLSearchParams(search).get('scene');
  return pairs.find((pair) => pair.id === id) ?? pairs[0]!;
}
