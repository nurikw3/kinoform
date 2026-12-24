/** What cli/storyboard.ts hands to the page. */
export interface SheetInput {
  source: { kind: 'builtin'; id: string } | { kind: 'module'; url: string; exportName: string };
  title: string;
  frames: readonly SheetFrame[];
  /** Set for a comparison with a photo instead of a contact sheet. */
  photo?: { url: string; name: string };
}

export interface SheetFrame {
  index: number;
  /** Seconds. */
  time: number;
  /** Rules with an error span covering this time. */
  errors: readonly string[];
}

/** Where a named object is seen at t = 0, in shares of the frame from its top left corner. */
export interface ObjectBox {
  name: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface SheetResult {
  error: string | null;
  comparison?: { width: number; height: number; boxes: ObjectBox[] };
}
