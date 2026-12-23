import { Box3, Color, Vector3 } from 'three';
import type {
  DirectionalLight, HemisphereLight, Light, Material, MeshStandardMaterial, Object3D, PointLight, SpotLight,
} from 'three';
import type { BakedScene } from '../core/types.ts';
import { isAllowed, isVisible, materialsOf, meshesOf, nameOf, subjectsAt } from './shared.ts';
import type { Finding } from './shared.ts';

/** Luminance a white surface would show (irradiance / π); below this the object reads as black. */
const MIN_LEVEL = 0.02;
const SHADED = ['MeshStandardMaterial', 'MeshPhysicalMaterial', 'MeshLambertMaterial', 'MeshPhongMaterial', 'MeshToonMaterial'];

const AXIS = [-1, 0, 1];
const NORMALS = AXIS.flatMap((x) => AXIS.flatMap((y) => AXIS.map((z) => new Vector3(x, y, z))))
  .filter((n) => n.lengthSq() > 0)
  .map((n) => n.normalize());

/** Unlit, emissive and custom materials show up without any light. */
function needsLight(material: Material): boolean {
  if (!SHADED.includes(material.type)) return false;
  const { emissive, emissiveIntensity } = material as MeshStandardMaterial;
  return emissiveIntensity === 0 || emissive.getHex() === 0;
}

function needsLights(object: Object3D): boolean {
  const materials = meshesOf(object).filter(isVisible).flatMap(materialsOf);
  return materials.length > 0 && materials.every(needsLight);
}

function lightsOf(baked: BakedScene): Light[] {
  const lights: Light[] = [];
  baked.scene.traverse((node) => {
    if ((node as Light).isLight && isVisible(node)) lights.push(node as Light);
  });
  return lights;
}

function luminance(color: Color): number {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

/** Three's getDistanceAttenuation. */
function falloff(distance: number, cutoff: number, decay: number): number {
  const attenuation = 1 / Math.max(distance ** decay, 0.01);
  return cutoff > 0 ? attenuation * Math.max(0, Math.min(1, 1 - (distance / cutoff) ** 4)) ** 2 : attenuation;
}

function smoothstep(from: number, to: number, x: number): number {
  if (to <= from) return x >= to ? 1 : 0;
  const t = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function irradiance(light: Light, point: Vector3, normal: Vector3): number {
  const strength = luminance(light.color) * light.intensity;
  const position = new Vector3().setFromMatrixPosition(light.matrixWorld);
  switch (light.type) {
    case 'AmbientLight':
      return strength;
    case 'HemisphereLight': {
      const hemisphere = light as HemisphereLight;
      const weight = 0.5 * normal.dot(position.normalize()) + 0.5;
      return luminance(new Color().lerpColors(hemisphere.groundColor, light.color, weight)) * light.intensity;
    }
    case 'DirectionalLight': {
      const target = new Vector3().setFromMatrixPosition((light as DirectionalLight).target.matrixWorld);
      return strength * Math.max(0, normal.dot(position.sub(target).normalize()));
    }
    case 'PointLight':
    case 'SpotLight': {
      const { distance, decay } = light as PointLight;
      const toLight = position.clone().sub(point);
      const length = toLight.length();
      toLight.normalize();
      let result = strength * falloff(length, distance, decay) * Math.max(0, normal.dot(toLight));
      if (light.type === 'SpotLight') {
        const spot = light as SpotLight;
        const axis = position.sub(new Vector3().setFromMatrixPosition(spot.target.matrixWorld)).normalize();
        result *= smoothstep(Math.cos(spot.angle), Math.cos(spot.angle * (1 - spot.penumbra)), toLight.dot(axis));
      }
      return result;
    }
    default:
      // Area lights and probes are not estimated; assume they light the subject.
      return Infinity;
  }
}

/**
 * Brightest side of the subject, without shadows; the search stops once it is bright enough. All
 * sides count: a planet lit from behind shows a dark side on purpose.
 */
function levelOf(subject: Object3D, lights: readonly Light[]): number {
  const bounds = new Box3().setFromObject(subject);
  const center = bounds.getCenter(new Vector3());
  const half = bounds.getSize(new Vector3()).multiplyScalar(0.5);
  const isInside = lights.some((light) =>
    (light.type === 'PointLight' || light.type === 'SpotLight') && light.intensity > 0
    && bounds.containsPoint(new Vector3().setFromMatrixPosition(light.matrixWorld)));
  if (isInside) return 1;
  let level = 0;
  for (const normal of NORMALS) {
    const point = normal.clone().multiply(half).add(center);
    level = Math.max(level, lights.reduce((sum, light) => sum + irradiance(light, point, normal), 0) / Math.PI);
    if (level >= MIN_LEVEL) break;
  }
  return Math.min(1, level);
}

export function checkLighting(baked: BakedScene, at: number, time: number): Finding[] {
  if (baked.scene.environment) return [];
  const lights = lightsOf(baked);
  const hasSubjects = [...baked.tags.values()].some((tag) => tag.subject);
  const checked = subjectsAt(baked, time).filter((s) => !isAllowed(baked, s, 'lighting', time) && isVisible(s) && needsLights(s));
  const base = { rule: 'lighting', severity: 'error', at } as const;

  if (lights.length === 0) {
    const isDark = hasSubjects ? checked.length > 0 : needsLights(baked.scene);
    return isDark
      ? [{ ...base, objects: checked.map(nameOf), value: 0, text: 'there is no light in the scene',
        fix: 'add AmbientLight(0xffffff, 0.5) and DirectionalLight(0xffffff, 2)' }]
      : [];
  }
  return checked.flatMap((subject) => {
    const level = levelOf(subject, lights);
    if (level >= MIN_LEVEL) return [];
    const name = nameOf(subject);
    return [{
      ...base, objects: [name], value: level, cause: 'dark',
      text: `${name} is barely lit: brightness ${level.toFixed(3)}, ${MIN_LEVEL} needed`,
      fix: `point a DirectionalLight(0xffffff, 2) at ${name}, or add AmbientLight(0xffffff, 0.5)`,
    }];
  });
}
