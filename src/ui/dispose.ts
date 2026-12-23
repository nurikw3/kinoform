import { Light, Mesh, Texture } from 'three';
import type { Material, Scene } from 'three';

function disposeMaterial(material: Material): void {
  for (const value of Object.values(material)) if (value instanceof Texture) value.dispose();
  material.dispose();
}

/** Frees the GPU side of a scene. The scene stays usable: three uploads it again on the next render. */
export function disposeScene(scene: Scene): void {
  if (scene.background instanceof Texture) scene.background.dispose();
  if (scene.environment) scene.environment.dispose();
  scene.traverse((object) => {
    if (object instanceof Mesh) {
      object.geometry.dispose();
      for (const material of [object.material].flat()) disposeMaterial(material);
    } else if (object instanceof Light && 'shadow' in object && object.shadow) {
      const shadow = object.shadow as { dispose(): void; map: unknown; mapPass: unknown };
      shadow.dispose();
      shadow.map = null;
      shadow.mapPass = null;
    }
  });
}
