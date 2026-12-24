import type { Object3D, PerspectiveCamera, Scene, Vector3Tuple } from 'three';

export type RuleId = 'offscreen' | 'occluded' | 'penetration' | 'floating' | 'lighting' | 'static';
export type Severity = 'error' | 'warning';

/** Seconds, both ends included. A missing end means the start or the end of the scene. */
export interface TimeRange {
  from?: number;
  to?: number;
}

export interface Allowance extends TimeRange {
  rule: RuleId;
}

export interface ObjectTag {
  /** The camera is expected to show this object: the whole time, or only between two moments. */
  subject?: boolean | TimeRange;
  /** Rules this object breaks on purpose, always or for a while: ['floating', { rule: 'occluded', from: 2, to: 4 }]. */
  allow?: readonly (RuleId | Allowance)[];
}

export interface BodyOptions {
  type: 'dynamic' | 'fixed';
  /** Kilograms. Dynamic bodies only. */
  mass?: number;
  friction?: number;
  restitution?: number;
  /** Slows spinning, per second. A rolling ball needs it to come to rest. Default 0. */
  angularDamping?: number;
  /** Metres per second at t = 0. */
  velocity?: Vector3Tuple;
}

export interface BuildContext {
  scene: Scene;
  camera: PerspectiveCamera;
  /** Collider shape comes from the mesh or group and its solid child meshes, small surface detail aside. Every body needs a unique `name`. */
  body(object: Object3D, options: BodyOptions): void;
  tag(object: Object3D, tag: ObjectTag): void;
  /** Runs after physics on every frame, and again on every replay. Must depend only on `time` and object poses. */
  onFrame(update: (time: number) => void): void;
}

export interface SceneDefinition {
  id: string;
  title: string;
  /** What the user asked the AI for. */
  prompt: string;
  /** Seconds. */
  duration: number;
  fps: number;
  /** Width / height. The linter judges framing at this aspect. */
  aspect: number;
  build(ctx: BuildContext): void | Promise<void>;
}

export interface BakedScene {
  definition: SceneDefinition;
  scene: Scene;
  camera: PerspectiveCamera;
  /** Includes both ends: round(duration * fps) + 1. */
  frameCount: number;
  bodies: ReadonlyMap<Object3D, BodyOptions>;
  tags: ReadonlyMap<Object3D, ObjectTag>;
  /** Poses every object and the camera, and updates world matrices. Any order, idempotent. */
  applyFrame(index: number): void;
}

export interface LintIssue {
  rule: RuleId;
  severity: Severity;
  /** Names of the objects involved, the main one first. */
  objects: readonly string[];
  /** Seconds. */
  start: number;
  end: number;
  /** Worst measured value: metres, or a 0..1 fraction for offscreen, occluded and lighting. */
  value: number;
  message: string;
  fix: string;
}

/** What happened to one subject, so that an AI can tell whether the requested event took place. */
export interface SubjectSummary {
  name: string;
  /** World position on the first and the last frame. */
  from: Vector3Tuple;
  to: Vector3Tuple;
  /** Degrees between the object's own up axis on the first and the last frame. */
  tilt: number;
  /** Share of the checked frames, 0..1, on which at least half of it is in the frame. */
  inFrame: number;
  /** Share of the checked frames, 0..1, on which other things cover at least 90% of it. */
  hidden: number;
  /** Whether its parts moved relative to the object itself, such as the joints of an arm. */
  partsMoved: boolean;
}

export interface LintReport {
  sceneId: string;
  ok: boolean;
  issues: readonly LintIssue[];
  subjects: readonly SubjectSummary[];
}

export interface LintOptions {
  /** Check every Nth frame. Default 3. The last frame is always checked. */
  frameStep?: number;
}

/** One moment of a repaired camera path. */
export interface CameraKey {
  /** Seconds. */
  time: number;
  position: Vector3Tuple;
  /** World point the camera looks at. */
  target: Vector3Tuple;
  /** Vertical, degrees. */
  fov: number;
}

/** A camera path computed from where the subjects really are. */
export interface CameraFix {
  keys: readonly CameraKey[];
  /** Ready to paste at the end of `build`: one onFrame call that overrides the camera. */
  code: string;
  before: LintReport;
  /** The report of the same scene with the new path. */
  after: LintReport;
}
