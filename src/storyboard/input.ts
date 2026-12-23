/** What cli/storyboard.ts hands to the page. */
export interface SheetInput {
  source: { kind: 'builtin'; id: string } | { kind: 'module'; url: string; exportName: string };
  title: string;
  frames: readonly SheetFrame[];
}

export interface SheetFrame {
  index: number;
  /** Seconds. */
  time: number;
  /** Rules with an error span covering this time. */
  errors: readonly string[];
}
