import { byId, element } from './format.ts';
import type { FixSummary } from './outcome.ts';

export type FixState =
  | { kind: 'hidden' }
  | { kind: 'idle' }
  | { kind: 'busy' }
  | { kind: 'fixed'; summary: FixSummary; code: string }
  | { kind: 'shown-original' }
  | { kind: 'none' }
  | { kind: 'failed'; reason: string };

export interface FixPanel {
  show(state: FixState): void;
}

const LABELS: Partial<Record<FixState['kind'], string>> = {
  busy: 'Computing a camera path…',
  fixed: 'Show the original camera',
  'shown-original': 'Show the fixed camera',
  failed: 'Try again',
};

const NOTES: Partial<Record<FixState['kind'], string>> = {
  idle: 'Computed in your browser. No AI, same physics.',
  'shown-original': 'This is the camera the AI wrote.',
};

function describe(state: FixState): Node[] {
  if (state.kind === 'none') return [new Text('Moving the camera does not reduce the errors. The scene has to change.')];
  if (state.kind === 'failed') return [new Text(`The camera could not be computed: ${state.reason}`)];
  if (state.kind !== 'fixed') return NOTES[state.kind] ? [new Text(NOTES[state.kind]!)] : [];
  const { title, rest } = state.summary;
  const lines = [element('strong', 'fix-title', title), new Text(' Same physics, no AI.')];
  if (!rest.length) return lines;
  return [...lines, element('span', 'fix-rest', `The camera cannot fix the rest, the scene has to change: ${rest.join('; ')}.`)];
}

export function createFixPanel(onPress: () => void): FixPanel {
  const button = byId<HTMLButtonElement>('fix');
  const copy = byId<HTMLButtonElement>('copy');
  const code = byId<HTMLTextAreaElement>('code');
  const note = byId('fix-note');
  let snippet = '';
  let reset = 0;

  button.addEventListener('click', () => {
    // aria-disabled keeps the focus on the button while the path is computed.
    if (button.getAttribute('aria-disabled') !== 'true') onPress();
  });
  copy.addEventListener('click', async () => {
    const said = byId('copy-status');
    try {
      await navigator.clipboard.writeText(snippet);
      copy.textContent = 'Copied';
      said.textContent = 'Camera code copied.';
      clearTimeout(reset);
      reset = window.setTimeout(() => {
        copy.textContent = 'Copy code';
        said.textContent = '';
      }, 2000);
    } catch {
      // No clipboard access: hand over the selected text instead.
      code.hidden = false;
      code.value = snippet;
      code.select();
      said.textContent = 'Copying was blocked. The code is selected below: copy it with the keyboard.';
    }
  });

  return {
    show(state) {
      byId('fix-panel').classList.toggle('is-off', state.kind === 'hidden');
      button.textContent = LABELS[state.kind] ?? 'Fix the camera';
      button.hidden = state.kind === 'none';
      button.setAttribute('aria-disabled', String(state.kind === 'busy'));
      button.classList.toggle('is-primary', state.kind === 'idle' || state.kind === 'busy');
      note.replaceChildren(...describe(state));
      snippet = state.kind === 'fixed' ? state.code : '';
      copy.hidden = !snippet;
      copy.textContent = 'Copy code';
      code.hidden = true;
      byId('copy-status').textContent = '';
      clearTimeout(reset);
    },
  };
}
