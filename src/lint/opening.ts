import type { Pose } from './motion.ts';
import type { Finding } from './shared.ts';

/** Metres and radians beyond which an unseen object has done something worth seeing. */
const SHIFTED = 0.05;
const TURNED = 0.09;

export interface Opening {
  name: string;
  /** Poses over the opening stretch, during which it is out of the frame. */
  track: readonly Pose[];
  isShownLater: boolean;
  isRevealed: boolean;
}

/**
 * What to make of a subject that is out of the frame from the first frame: nothing when it rests
 * until the camera shows it in full, else a report that does not claim it was ever seen.
 */
export function judgeOpening(finding: Finding, { name, track, isShownLater, isRevealed }: Opening): Finding | null {
  const start = track[0]!;
  const isMoving = track.some((pose) =>
    pose.position.distanceTo(start.position) > SHIFTED || pose.rotation.angleTo(start.rotation) > TURNED);
  if (isRevealed && !isMoving) return null;
  const percent = finding.text.slice(finding.text.lastIndexOf(': '));
  const side = {
    left: ' on the left', right: ' on the right', top: ' at the top', bottom: ' at the bottom',
    behind: ', behind the camera', far: ', past the far plane',
  }[finding.cause ?? ''] ?? '';
  const state = isShownLater || isMoving ? 'is not in the frame yet' : `is out of frame${side}`;
  return { ...finding, text: `${name} ${state}${percent}` };
}
