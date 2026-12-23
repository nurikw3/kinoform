import type { LintIssue } from '../core/types.ts';
import { createClock } from './clock.ts';
import type { Clock } from './clock.ts';
import { disposeScene } from './dispose.ts';
import { byId, seconds, showFailure, tone, verdict } from './format.ts';
import { highlight } from './highlight.ts';
import { createIssueList } from './issues.ts';
import { load } from './load.ts';
import type { Loaded } from './load.ts';
import type { Pair } from './pairs.ts';
import { createTimeline } from './timeline.ts';
import { createViewport } from './viewport.ts';
import type { Viewport } from './viewport.ts';

const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Session {
  readonly clock: Clock;
  clearSelection(): void;
  close(): void;
}

function showVerdict(node: Element, prefix: string, issues: readonly LintIssue[]): void {
  node.textContent = prefix + verdict(issues);
  node.classList.toggle('has-errors', tone(issues) === 'errors');
  node.classList.toggle('has-warnings', tone(issues) === 'warnings');
}

/** Wires one baked pair to the two views, the timeline and the report. */
function createSession(views: readonly [Viewport, Viewport], before: Loaded, after: Loaded): Session {
  const [brokenView, fixedView] = views;
  const { fps } = before.baked.definition;
  const duration = Math.max(before.baked.definition.duration, after.baked.definition.duration);
  const lastFrame = Math.round(duration * fps);
  const issues = [...before.report.issues].sort((a, b) => a.start - b.start);

  byId('prompt').textContent = before.baked.definition.prompt;
  brokenView.show(before.baked, byId('before').querySelector('h2')!.textContent!);
  fixedView.show(after.baked, byId('after').querySelector('h2')!.textContent!);
  for (const [id, { report }] of [['before', before], ['after', after]] as const) {
    showVerdict(byId(id).querySelector('.verdict')!, '', report.issues);
  }
  showVerdict(byId('after-result'), 'After the fix: ', after.report.issues);

  let selected: LintIssue | null = null;
  let clearHighlight = () => {};
  const select = (issue: LintIssue | null) => {
    clearHighlight();
    selected = issue;
    clearHighlight = issue ? highlight(before.baked.scene, issue.objects, issue.severity) : () => {};
    brokenView.render();
  };
  const isActive = (issue: LintIssue, time: number) =>
    time >= issue.start - 0.5 / fps && time <= issue.end + 0.5 / fps;

  const pick = (issue: LintIssue) => {
    clock.pause();
    select(issue);
    clock.seek(Math.round(issue.start * fps));
    byId('before').scrollIntoView({ block: 'nearest', behavior: prefersStill() ? 'auto' : 'smooth' });
  };

  const play = byId('play');
  const clock = createClock(fps, lastFrame, () => {
    if (clock.isPlaying && selected) select(null);
    const { frame, time } = clock;
    views.forEach((view) => view.setTime(time));
    timeline.update(frame, time, selected);
    list.update(time, selected);
    byId('time').textContent = seconds(time);
    play.classList.toggle('is-playing', clock.isPlaying);
    play.setAttribute('aria-label', clock.isPlaying ? 'Pause' : 'Play');
  });

  const timeline = createTimeline(byId('timeline'), {
    duration,
    fps,
    lastFrame,
    issues,
    isActive,
    onPick: pick,
    onScrub: (frame) => {
      clock.pause();
      clock.seek(frame);
    },
  });
  byId('issues').replaceChildren();
  const list = createIssueList(byId('issues'), issues, isActive, pick);
  byId('issues-empty').hidden = issues.length > 0;
  byId('duration').textContent = seconds(duration);

  return {
    clock,
    clearSelection: () => select(null),
    close() {
      clock.pause();
      select(null);
      disposeScene(before.baked.scene);
      disposeScene(after.baked.scene);
    },
  };
}

function bindControls(active: () => Session | null): void {
  byId('play').addEventListener('click', () => active()?.clock.toggle());
  window.addEventListener('keydown', (event) => {
    const session = active();
    if (!session || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement;
    if (event.code === 'Space') {
      // A focused button already reacts to space on its own.
      if (target.closest('button')) return;
      event.preventDefault();
      session.clock.toggle();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      // The range input steps one frame natively.
      if (target.matches('input')) return;
      event.preventDefault();
      session.clock.step(event.key === 'ArrowLeft' ? -1 : 1);
    } else if (event.key === 'Escape') {
      session.clearSelection();
      session.clock.seek(session.clock.frame);
    }
  });
}

export function createPlayer(): (pair: Pair) => void {
  // Two WebGL contexts for the whole visit: browsers limit how many can live at once.
  let views: [Viewport, Viewport] | undefined;
  let session: Session | null = null;
  let latest = 0;
  const app = byId('app');
  const isReady = () => document.body.dataset.state === 'ready';
  bindControls(() => (isReady() ? session : null));

  const setState = (state: 'loading' | 'switching' | 'ready') => {
    document.body.dataset.state = state;
    app.inert = state !== 'ready';
  };

  async function show(pair: Pair): Promise<void> {
    const request = ++latest;
    session?.clock.pause();
    setState(session ? 'switching' : 'loading');
    byId('status').textContent = 'Running the physics and checking every frame…';
    try {
      const before = await load(pair.before);
      if (request !== latest) return;
      const after = await load(pair.after);
      // A slower earlier choice must not overwrite a later one.
      if (request !== latest) return;
      views ??= [createViewport(byId('before')), createViewport(byId('after'))];
      session?.close();
      session = createSession(views, before, after);
      setState('ready');
      byId('status').textContent = '';
      session.clock.seek(0);
      if (!prefersStill()) session.clock.toggle();
    } catch (error) {
      if (request === latest) showFailure(error);
    }
  }

  return (pair) => void show(pair);
}
