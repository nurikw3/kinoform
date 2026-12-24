// Runs in the page: three.js announces its scenes and renderers to this target by itself.
(() => {
  const target = new EventTarget();
  const renderers = new Set();
  /** Top-level render calls since the last reset. */
  let calls = [];
  let depth = 0;
  let scenes = 0;

  const wrap = (renderer, method) => {
    const original = renderer[method];
    if (typeof original !== 'function') return;
    renderer[method] = function (...args) {
      // Mirrors and water render again from inside a render: those views are not the picture.
      if (depth === 0 && args[0]?.isObject3D && args[1]?.isCamera) {
        calls.push({ renderer, root: args[0], camera: args[1], target: renderer.getRenderTarget?.() ?? null });
      }
      depth++;
      try {
        return original.apply(this, args);
      } finally {
        depth--;
      }
    };
  };
  target.addEventListener('observe', ({ detail }) => {
    if (detail?.isScene) scenes++;
    else if (typeof detail?.render === 'function' && !renderers.has(detail)) {
      renderers.add(detail);
      wrap(detail, 'render');
    }
  });
  window.__THREE_DEVTOOLS__ = target;

  const areaOf = ({ renderer, target: into }) => {
    if (into) return into.width * into.height;
    const view = { copy(v) { this.area = v.z * v.w; return this; } };
    renderer.getViewport?.(view);
    return view.area ?? 0;
  };
  const meshesIn = (root) => {
    let count = 0;
    root.traverseVisible((o) => void (count += o.isMesh || o.isPoints || o.isLine ? 1 : 0));
    return count;
  };
  /** The call that draws the scene a viewer looks at, or null. */
  const main = (list) => {
    const ranked = list
      // Cube map faces serve reflections.
      .filter((c) => !c.target?.isWebGLCubeRenderTarget && !c.target?.texture?.isCubeTexture)
      .map((c) => ({ c, key: [c.camera.isPerspectiveCamera ? 1 : 0, meshesIn(c.root), c.target ? 0 : 1, areaOf(c)] }));
    ranked.sort((a, b) => {
      const i = a.key.findIndex((value, at) => value !== b.key[at]);
      return i < 0 ? 0 : b.key[i] - a.key[i];
    });
    return ranked[0]?.c ?? null;
  };

  Object.defineProperty(window, '__kinoformWatch', {
    value: {
      main,
      take: () => calls.splice(0),
      state: () => ({ scenes, renderers: renderers.size, revision: String(window.__THREE__ ?? '') }),
    },
  });
})();
