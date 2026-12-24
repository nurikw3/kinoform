// Runs in the page: steps the clock and writes down what the main scene looked like on every frame.
(() => {
  const clock = window.__kinoformClock;
  const watch = window.__kinoformWatch;
  const TICK = 1000 / 60;
  const MAX_NODES = 5000;
  const MAX_VERTICES = 100_000;
  const MAX_TOTAL_VERTICES = 600_000;
  const MAX_INSTANCES = 2000;
  /** Numbers written down for all frames together. More than this and Chrome runs out of memory. */
  const MAX_NUMBERS = 10_000_000;

  /** What a settling page has drawn so far. */
  let settled = [];

  async function settle(advance) {
    clock.tick(clock.now() + advance);
    await clock.yield();
    settled.push(...watch.take());
    const call = watch.main(settled);
    if (call) settled = [call];
    let objects = 0;
    call?.root.traverse(() => objects++);
    return { ...watch.state(), objects, pending: clock.pending(), isPerspective: Boolean(call?.camera.isPerspectiveCamera) };
  }

  let written = 0;
  const push = (track, frame, value) => {
    const last = track.at(-1);
    if (last && JSON.stringify(last[1]) === JSON.stringify(value)) return;
    written += Array.isArray(value) ? value.length : 1;
    if (written > MAX_NUMBERS) throw new Error('the page moves too many objects to record for this long: use a shorter --duration or a lower --fps');
    track.push([frame, value]);
  };
  const rgb = (color) => (color?.isColor ? [color.r, color.g, color.b] : undefined);
  const list = (material) => (Array.isArray(material) ? material : [material]).filter(Boolean);

  function materialData(m) {
    return {
      type: m.type, side: m.side, transparent: m.transparent, opacity: m.opacity, depthWrite: m.depthWrite,
      colorWrite: m.colorWrite, visible: m.visible, transmission: m.transmission || 0, alphaTest: m.alphaTest || 0,
      alphaMap: Boolean(m.alphaMap), envMap: Boolean(m.envMap), color: rgb(m.color), emissive: rgb(m.emissive),
      emissiveIntensity: m.emissiveIntensity,
    };
  }

  function boxData(min, max) {
    const positions = [];
    for (let i = 0; i < 8; i++) {
      positions.push(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
    }
    const index = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
    return { type: 'BufferGeometry', parameters: {}, positions, index };
  }

  /** Full geometry, or its bounding box when it is too large to bring over. */
  function geometryData(geometry, budget) {
    const attribute = geometry.attributes?.position;
    if (!attribute) return null;
    if (attribute.count > MAX_VERTICES || budget.used + attribute.count > MAX_TOTAL_VERTICES) {
      geometry.computeBoundingBox();
      const { min, max } = geometry.boundingBox;
      return { ...boxData(min, max), simplified: true };
    }
    budget.used += attribute.count;
    const positions = [];
    for (let i = 0; i < attribute.count; i++) positions.push(attribute.getX(i), attribute.getY(i), attribute.getZ(i));
    const parameters = {};
    for (const [key, value] of Object.entries(geometry.parameters ?? {})) {
      if (typeof value === 'number' || typeof value === 'boolean') parameters[key] = value;
    }
    const index = geometry.index ? Array.from(geometry.index.array) : null;
    return { type: String(geometry.type).replace('BufferGeometry', '') + 'Geometry', parameters, positions, index };
  }

  /** The box around a skinned mesh as its bones hold it now, as a matrix for a unit box. */
  function skinnedBox(mesh) {
    const { count } = mesh.geometry.attributes.position;
    const point = mesh.position.clone();
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    const step = Math.max(1, Math.floor(count / 1500));
    for (let i = 0; i < count; i += step) {
      if (mesh.getVertexPosition) mesh.getVertexPosition(i, point);
      else {
        point.fromBufferAttribute(mesh.geometry.attributes.position, i);
        (mesh.applyBoneTransform ?? mesh.boneTransform).call(mesh, i, point);
      }
      [point.x, point.y, point.z].forEach((v, axis) => {
        min[axis] = Math.min(min[axis], v);
        max[axis] = Math.max(max[axis], v);
      });
    }
    const [w, h, d] = max.map((v, axis) => Math.max(v - min[axis], 1e-3));
    const local = mesh.matrixWorld.clone().set(w, 0, 0, (min[0] + max[0]) / 2, 0, h, 0, (min[1] + max[1]) / 2,
      0, 0, d, (min[2] + max[2]) / 2, 0, 0, 0, 1);
    return mesh.matrixWorld.clone().multiply(local);
  }

  const UNIT = boxData({ x: -0.5, y: -0.5, z: -0.5 }, { x: 0.5, y: 0.5, z: 0.5 });
  const kindOf = (o) => (o.isSkinnedMesh ? 'skinned' : o.isBatchedMesh ? 'batched' : o.isInstancedMesh ? 'instanced'
    : o.isMesh ? 'mesh' : o.isLight ? 'light' : o.isLine ? 'line' : o.isPoints ? 'points' : o.isSprite ? 'sprite' : 'object');

  function lightData(light, legacy) {
    light.target?.updateWorldMatrix(true, false);
    const e = light.target?.matrixWorld.elements;
    return {
      color: rgb(light.color), groundColor: rgb(light.groundColor),
      // Before r155 three multiplied every light by PI and did not dim a light without a distance.
      intensity: light.intensity * (legacy ? Math.PI : 1),
      distance: light.distance, decay: legacy && !light.distance ? 0 : light.decay,
      angle: light.angle, penumbra: light.penumbra, target: e && [e[12], e[13], e[14]],
    };
  }

  function createRecorder(scene, legacy) {
    const nodes = [];
    const known = new Map();
    const geometries = [];
    const materials = [];
    const indices = new Map();
    const budget = { used: 0 };
    const notes = new Set();

    const shared = (store, key, make) => {
      let at = indices.get(key);
      if (at === undefined) {
        const data = make();
        indices.set(key, (at = data ? store.push(data) - 1 : -1));
      }
      return at;
    };

    const addNode = (o, frame) => {
      if (nodes.length >= MAX_NODES) throw new Error(`the scene has more than ${MAX_NODES} objects`);
      let kind = kindOf(o);
      const node = {
        name: String(o.name ?? ''), type: String(o.type), kind, parent: o === scene ? -1 : known.get(o.parent).index,
        matrices: [], visible: frame > 0 ? [[0, false]] : [],
      };
      if (frame > 0) node.born = frame;
      const tag = o.userData?.kinoform;
      if (tag) node.userData = JSON.parse(JSON.stringify(tag));
      if (kind === 'skinned') {
        notes.add('skinned');
        node.geometry = shared(geometries, UNIT, () => UNIT);
      } else if (kind === 'mesh' || kind === 'instanced' || kind === 'batched') {
        const at = shared(geometries, o.geometry, () => geometryData(o.geometry, budget));
        if (at < 0) node.kind = kind = 'object';
        else node.geometry = at;
        if (geometries[at]?.simplified) notes.add('simplified');
        if (kind === 'batched') notes.add('batched');
      }
      if (node.geometry !== undefined) node.materials = list(o.material).map((m) => shared(materials, m, () => materialData(m)));
      if (kind === 'light') node.light = [];
      if (kind === 'instanced') {
        node.count = Math.min(o.count, MAX_INSTANCES);
        node.instances = [];
        if (o.count > MAX_INSTANCES) notes.add('instances');
      }
      const entry = { node, index: nodes.push(node) - 1, parent: o.parent, version: -1, positions: o.geometry?.attributes?.position?.version };
      known.set(o, entry);
      return entry;
    };

    /** Whether the camera can see it, as far as flags say. */
    const isShown = (o, camera) => {
      if (!o.visible) return false;
      if (!o.isMesh || o.children.length) return true;
      if (o.layers && camera.layers && !o.layers.test(camera.layers)) return false;
      return list(o.material).some((m) => m.visible && !(m.transparent && m.opacity <= 0.01));
    };

    const snapshot = (frame, camera) => {
      const seen = new Set();
      scene.traverse((o) => {
        const entry = known.get(o) ?? addNode(o, frame);
        const { node } = entry;
        seen.add(entry);
        push(node.visible, frame, isShown(o, camera));
        let local = o.matrix;
        // Reparented objects stay where they were first seen; their pose is rewritten to match.
        if (o !== scene && o.parent !== entry.parent) local = entry.parent.matrixWorld.clone().invert().multiply(o.matrixWorld);
        if (node.kind === 'skinned') local = o.parent.matrixWorld.clone().invert().multiply(skinnedBox(o));
        push(node.matrices, frame, Array.from(local.elements));
        if (node.light) push(node.light, frame, lightData(o, legacy));
        if (node.instances && o.instanceMatrix.version !== entry.version) {
          entry.version = o.instanceMatrix.version;
          push(node.instances, frame, Array.from(o.instanceMatrix.array.slice(0, node.count * 16)));
        }
        if (node.kind === 'mesh' && o.geometry.attributes.position.version !== entry.positions) notes.add('vertices');
      });
      for (const entry of known.values()) if (!seen.has(entry)) push(entry.node.visible, frame, false);
    };

    return { snapshot, result: () => ({ nodes, geometries, materials, notes: [...notes] }) };
  }

  /** A thumbnail of what is on screen, to tell whether anything at all changes. */
  function pictureOf(canvas) {
    const small = document.createElement('canvas');
    [small.width, small.height] = [64, 36];
    try {
      const pen = small.getContext('2d');
      pen.drawImage(canvas, 0, 0, 64, 36);
      return small.toDataURL();
    } catch {
      return null;
    }
  }

  async function record(frameCount, fps) {
    const chosen = watch.main(settled);
    const scene = chosen.root;
    const { renderer } = chosen;
    const legacy = parseInt(window.__THREE__, 10) < 155 && !renderer.physicallyCorrectLights && renderer.useLegacyLights !== false;
    const recorder = createRecorder(scene, legacy);
    const camera = [];
    const pictures = new Set();
    let { camera: current } = chosen;
    let drawn = [chosen];
    const start = clock.now();
    let ticks = 0;

    for (let frame = 0; frame < frameCount; frame++) {
      while ((ticks + 1) * TICK <= (frame * 1000) / fps + 1e-6) {
        clock.tick(start + ++ticks * TICK);
        const calls = watch.take();
        if (calls.length) drawn = calls;
        // Read in the same task as the render, before the drawing buffer is cleared.
        if (ticks % 14 === 1 && calls.length) pictures.add(pictureOf(renderer.domElement));
        await clock.yield();
        for (let wait = 0; clock.pending() > 0 && wait < 500; wait++) await clock.sleep(10);
      }
      current = watch.main(drawn.filter((c) => c.root === scene))?.camera ?? current;
      scene.updateMatrixWorld();
      current.updateWorldMatrix(true, false);
      recorder.snapshot(frame, current);
      push(camera, frame, {
        matrix: Array.from(current.matrixWorld.elements), fov: current.fov, aspect: current.aspect,
        near: current.near, far: current.far, zoom: current.zoom,
      });
    }
    return {
      frames: frameCount, fps, camera, ...recorder.result(),
      pictureChanged: pictures.size > 1,
      environment: Boolean(scene.environment || scene.environmentNode),
    };
  }

  Object.defineProperty(window, '__kinoform', { value: { settle, record } });
})();
