import { existsSync, realpathSync, statSync } from 'node:fs';
import { dirname, extname, join, sep } from 'node:path';

/** A page is untrusted and may send what it reads anywhere: only web assets are handed to it. */
export const TYPES: Record<string, string> = {
  '.html': 'text/html', '.htm': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.wasm': 'application/wasm', '.gltf': 'model/gltf+json', '.glb': 'model/gltf-binary',
  '.bin': 'application/octet-stream', '.obj': 'text/plain', '.mtl': 'text/plain', '.stl': 'application/octet-stream',
  '.ply': 'application/octet-stream', '.fbx': 'application/octet-stream', '.drc': 'application/octet-stream',
  '.hdr': 'application/octet-stream', '.exr': 'application/octet-stream', '.ktx2': 'image/ktx2', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.woff': 'font/woff', '.ttf': 'font/ttf', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4',
};

function packagesAbove(folder: string): string | null {
  for (let at = folder; ; at = dirname(at)) {
    if (existsSync(join(at, 'node_modules'))) return join(at, 'node_modules');
    if (dirname(at) === at) return null;
  }
}

/** The file behind a request, or null. `root` is the folder of the page. */
export function resolveFile(root: string, urlPath: string): string | null {
  let parts: string[];
  try {
    parts = decodeURIComponent(urlPath).split(/[/\\]/).filter(Boolean);
  } catch {
    return null;
  }
  if (parts.some((part) => part.startsWith('.'))) return null;
  const isPackage = parts[0] === 'node_modules';
  const base = isPackage ? packagesAbove(root) : root;
  if (!base) return null;
  const path = join(base, ...parts.slice(isPackage ? 1 : 0));
  if (!existsSync(path) || !statSync(path).isFile()) return null;
  const real = realpathSync(path);
  return real.startsWith(realpathSync(base) + sep) && extname(real).toLowerCase() in TYPES ? real : null;
}
