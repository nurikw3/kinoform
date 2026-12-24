/** What the page sends back, and the only door it comes through: everything in it is untrusted. */
export type Track<T> = [frame: number, value: T][];

export interface PageNode {
  name: string;
  type: string;
  kind: 'object' | 'mesh' | 'skinned' | 'batched' | 'instanced' | 'light' | 'line' | 'points' | 'sprite';
  /** Index of the parent node, -1 for the scene. */
  parent: number;
  matrices: Track<number[]>;
  visible: Track<boolean>;
  geometry?: number;
  materials?: number[];
  light?: Track<PageLight>;
  count?: number;
  instances?: Track<number[]>;
  userData?: unknown;
  /** Frame on which the page first added it, when that was not the first one. */
  born?: number;
}

export interface PageLight {
  color: number[];
  groundColor?: number[];
  intensity: number;
  distance?: number;
  decay?: number;
  angle?: number;
  penumbra?: number;
  target?: number[];
}

export interface PageGeometry {
  type: string;
  parameters: Record<string, number | boolean>;
  positions: number[];
  index: number[] | null;
  /** Only the bounding box was brought over. */
  simplified?: boolean;
}

export interface PageMaterial {
  type: string;
  side: number;
  transparent?: boolean;
  opacity?: number;
  depthWrite?: boolean;
  colorWrite?: boolean;
  visible?: boolean;
  transmission?: number;
  alphaTest?: number;
  alphaMap?: boolean;
  envMap?: boolean;
  color?: number[];
  emissive?: number[];
  emissiveIntensity?: number;
}

export interface PageCamera {
  matrix: number[];
  fov: number;
  aspect: number;
  near: number;
  far: number;
  zoom: number;
}

export interface Recording {
  frames: number;
  fps: number;
  nodes: PageNode[];
  geometries: PageGeometry[];
  materials: PageMaterial[];
  camera: Track<PageCamera>;
  notes: string[];
  errors: string[];
  pictureChanged: boolean;
  environment: boolean;
}

const MAX_TEXT = 80;

/** Text from the page is printed to a terminal and read by an AI: one short plain line. */
export function clean(text: unknown, limit = MAX_TEXT): string {
  const line = String(text).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]+/gu, ' ').trim();
  return line.length > limit ? `${line.slice(0, limit)}…` : line;
}

function check(condition: unknown, what: string): asserts condition {
  if (!condition) throw new Error(`the page sent a broken recording: ${what}`);
}

const isNumbers = (value: unknown): value is number[] => Array.isArray(value) && value.every((n) => Number.isFinite(n));

function checkTrack(track: unknown, what: string): [number, unknown][] {
  check(Array.isArray(track) && track.length > 0 && track.every((key) => Array.isArray(key) && Number.isInteger(key[0])), what);
  return track as [number, unknown][];
}

function checkMatrices(track: unknown, length: number, name: string): void {
  for (const [frame, matrix] of checkTrack(track, `matrices of ${name}`)) {
    check(isNumbers(matrix) && matrix.length === length, `${name}: a pose is not a finite number at frame ${frame}`);
  }
}

export function readRecording(data: unknown): Recording {
  const recording = data as Recording;
  const { nodes, geometries, materials, camera } = recording ?? {};
  check(Array.isArray(nodes) && nodes.length > 0 && Array.isArray(geometries) && Array.isArray(materials), 'no scene');
  check(Number.isInteger(recording.frames) && recording.frames > 0 && recording.fps > 0, 'no frames');
  for (const geometry of geometries) {
    check(isNumbers(geometry.positions), 'a geometry has vertices that are not finite numbers');
    const count = geometry.positions.length / 3;
    check(geometry.index === null || geometry.index.every((i) => Number.isInteger(i) && i >= 0 && i < count), 'bad index');
    geometry.type = clean(geometry.type);
  }
  for (const material of materials) material.type = clean(material.type);
  nodes.forEach((node, i) => {
    node.name = clean(node.name ?? '');
    node.type = clean(node.type);
    const name = node.name || `${node.type} #${i}`;
    check(i === 0 ? node.parent === -1 : Number.isInteger(node.parent) && node.parent >= 0 && node.parent < i, `parent of ${name}`);
    checkMatrices(node.matrices, 16, name);
    checkTrack(node.visible, `visibility of ${name}`);
    check(node.geometry === undefined || geometries[node.geometry], `geometry of ${name}`);
    check(node.materials === undefined || node.materials.every((at) => materials[at]), `material of ${name}`);
    if (node.light) checkTrack(node.light, `light of ${name}`);
    check(node.born === undefined || Number.isInteger(node.born), `birth of ${name}`);
    if (node.instances) {
      check(Number.isInteger(node.count) && node.count! >= 0, `instance count of ${name}`);
      checkMatrices(node.instances, node.count! * 16, name);
    }
  });
  for (const [frame, view] of checkTrack(camera, 'camera') as [number, PageCamera][]) {
    const numbers = [view.fov, view.aspect, view.near, view.far, view.zoom, ...(view.matrix ?? [null])];
    check(isNumbers(numbers) && view.matrix.length === 16, `the camera is not a finite number at frame ${frame}`);
  }
  recording.notes = (recording.notes ?? []).map((note) => clean(note));
  recording.errors = (recording.errors ?? []).slice(0, 5).map((error) => clean(error, 200));
  return recording;
}
