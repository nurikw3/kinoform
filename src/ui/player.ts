import type { CameraFix, LintIssue } from '../core/types.ts';
import { createClock } from './clock.ts';
import type { Clock } from './clock.ts';
import { disposeScene } from './dispose.ts';
import { createFixPanel } from './fix-panel.ts';
import type { FixPanel } from './fix-panel.ts';
import { requestFix } from './fixer.ts';
import { byId, seconds, showFailure, tone, verdict } from './format.ts';
import { highlight } from './highlight.ts';
import { createIssueList } from './issues.ts';
import type { IssueList } from './issues.ts';
import { load } from './load.ts';
import type { Loaded } from './load.ts';
import { fixSummary, fixedIssues, replayTimes } from './outcome.ts';
import { addressOf, wantsFixed } from './pairs.ts';
import type { Pair } from './pairs.ts';
import { withKeys } from './refit.ts';
import { createTimeline } from './timeline.ts';
import type { Timeline } from './timeline.ts';
import { createViewport } from './viewport.ts';
import type { Viewport } from './viewport.ts';

/** The linter's rules that moving the camera can satisfy. */
const CAMERA_RULES = ['offscreen', 'occluded'];

const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Session {
  readonly clock: Clock;
  clearSelection(): void;
  /** Switches the first view between the author's camera and the computed one. */
  toggleFix(): Promise<void>;
  /** Another scene was chosen: stop, and drop a camera path that is still being computed. */
  retire(): void;
  close(): void;
}

function showVerdict(node: Element, prefix: string, issues: readonly LintIssue[]): void {
  node.textContent = prefix + verdict(issues);
  node.classList.toggle('has-errors', tone(issues) === 'errors');
  node.classList.toggle('has-warnings', tone(issues) === 'warnings');
}

/** Wires one baked pair to the two views, the timeline and the report. */
function createSession(
  views: readonly [Viewport, Viewport],
  pair: Pair,
  before: Loaded,
  after: Loaded,
  panel: FixPanel,
): Session {
  const [brokenView, fixedView] = views;
  const { fps } = before.baked.definition;
  const duration = Math.max(before.baked.definition.duration, after.baked.definition.duration);
  const lastFrame = Math.round(duration * fps);
  const canFix = before.report.issues.some((issue) => issue.severity === 'error' && CAMERA_RULES.includes(issue.rule));

  let selected: LintIssue | null = null;
  let clearHighlight = () => {};
  let fixedSet: ReadonlySet<LintIssue> = new Set();
  let timeline: Timeline;
  let list: IssueList;
  let isFixed = false;
  let isBusy = false;
  let isClosed = false;

  const select = (issue: LintIssue | null) => {
    clearHighlight();
    selected = issue;
    clearHighlight = issue && !fixedSet.has(issue)
      ? highlight(before.baked.scene, issue.objects, issue.severity)
      : () => {};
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

  /** The first view, the timeline and the report, with the author's camera or a computed one. */
  const present = (fix: CameraFix | null) => {
    select(null);
    const report = fix?.after ?? before.report;
    const gone = fix ? fixedIssues(fix.before, fix.after) : [];
    fixedSet = new Set(gone);
    const issues = [...report.issues, ...gone].sort((a, b) => a.start - b.start);
    const title = fix ? 'Camera path computed by Kinoform' : pair.beforeLabel;
    byId('before-side').textContent = fix ? 'Before, camera fixed' : 'Before';
    byId('before').querySelector('h2')!.textContent = title;
    brokenView.show(fix ? withKeys(before.baked, fix.keys) : before.baked, title);
    showVerdict(byId('before').querySelector('.verdict')!, '', report.issues);
    byId('report-heading').textContent = `What Kinoform found in “Before”${fix ? ' with the fixed camera' : ''}`;

    timeline = createTimeline(byId('timeline'), {
      duration,
      fps,
      lastFrame,
      issues,
      fixed: fixedSet,
      isActive,
      onPick: pick,
      onScrub: (frame) => {
        clock.pause();
        clock.seek(frame);
      },
    });
    byId('issues').replaceChildren();
    // What still happens comes first.
    const ordered = [...issues].sort((a, b) => Number(fixedSet.has(a)) - Number(fixedSet.has(b)));
    list = createIssueList(byId('issues'), ordered, isActive, pick, fixedSet);
    byId('issues-empty').hidden = issues.length > 0;
  };

  /** Starts shortly before the repaired moment, so that the difference shows at once. */
  const replay = (fix: CameraFix) => {
    const { from, still } = replayTimes(fixedIssues(fix.before, fix.after));
    clock.pause();
    if (prefersStill()) {
      clock.seek(Math.round(still * fps));
      return;
    }
    clock.seek(Math.round(from * fps));
    clock.toggle();
  };

  async function toggleFix(): Promise<void> {
    if (!canFix || isBusy) return;
    isBusy = true;
    try {
      if (!isFixed) panel.show({ kind: 'busy' });
      const fix = await requestFix(pair.before);
      if (isClosed) return;
      if (!fix) {
        panel.show({ kind: 'none' });
        return;
      }
      isFixed = !isFixed;
      present(isFixed ? fix : null);
      panel.show(isFixed ? { kind: 'fixed', summary: fixSummary(fix), code: fix.code } : { kind: 'shown-original' });
      history.replaceState(null, '', addressOf(location.search, isFixed));
      replay(fix);
    } catch (error) {
      if (!isClosed) panel.show({ kind: 'failed', reason: error instanceof Error ? error.message : String(error) });
    } finally {
      isBusy = false;
    }
  }

  byId('prompt').textContent = before.baked.definition.prompt;
  fixedView.show(after.baked, pair.afterLabel);
  showVerdict(byId('after').querySelector('.verdict')!, '', after.report.issues);
  showVerdict(byId('after-result'), 'After, rewritten by another AI: ', after.report.issues);
  byId('duration').textContent = seconds(duration);
  panel.show({ kind: canFix ? 'idle' : 'hidden' });
  present(null);

  return {
    clock,
    clearSelection: () => select(null),
    toggleFix,
    retire() {
      isClosed = true;
      clock.pause();
    },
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
  const panel = createFixPanel(() => void session?.toggleFix());
  const isReady = () => document.body.dataset.state === 'ready';
  bindControls(() => (isReady() ? session : null));

  const setState = (state: 'loading' | 'switching' | 'ready') => {
    document.body.dataset.state = state;
    app.inert = state !== 'ready';
  };

  async function show(pair: Pair): Promise<void> {
    const request = ++latest;
    session?.retire();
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
      session = createSession(views, pair, before, after, panel);
      setState('ready');
      byId('status').textContent = '';
      session.clock.seek(0);
      if (wantsFixed(location.search)) await session.toggleFix();
      else if (!prefersStill()) session.clock.toggle();
    } catch (error) {
      if (request === latest) showFailure(error);
    }
  }

  return (pair) => void show(pair);
}
