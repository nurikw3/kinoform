import {
  Box3, BoxGeometry, BufferGeometry, Color, Fog, Group, LatheGeometry, Mesh, MeshBasicMaterial, PlaneGeometry,
  PointLight, SphereGeometry, TorusGeometry, Vector2, Vector3,
} from 'three';
import type { Vector3Tuple } from 'three';
import { describe, expect, test } from 'vitest';
import { bake } from '../src/core/bake.ts';
import type { BakedScene, BuildContext, SceneDefinition } from '../src/core/types.ts';

function define(build: (ctx: BuildContext) => void, overrides: Partial<SceneDefinition> = {}): SceneDefinition {
  return { id: 't', title: 't', prompt: 't', duration: 1, fps: 30, aspect: 2, build, ...overrides };
}

function box(name: string, y = 0): Mesh {
  const mesh = new Mesh(new BoxGeometry(1, 1, 1));
  mesh.name = name;
  mesh.position.y = y;
  return mesh;
}

/** A spinning, falling box inside a shifted, rotated and scaled group. */
const nested = define(({ scene, camera, body, onFrame }) => {
  const group = new Group();
  group.position.set(2, 1, 0);
  group.rotation.z = Math.PI / 2;
  group.scale.setScalar(2);
  const child = box('child');
  child.rotation.x = 0.4;
  group.add(child);
  const floor = box('floor', -10.5);
  floor.scale.set(20, 1, 20);
  scene.add(group, floor);
  body(floor, { type: 'fixed' });
  body(child, { type: 'dynamic', velocity: [1, 0, 0] });
  onFrame((time) => {
    camera.position.set(0, 0, 10 + time);
    camera.fov = 40 + time;
  });
});

function snapshot(baked: BakedScene, frame: number): number[] {
  baked.applyFrame(frame);
  const values = [baked.camera.fov, ...baked.camera.projectionMatrix.elements];
  baked.scene.traverse((object) => void values.push(...object.matrixWorld.elements));
  return [...values, ...baked.camera.matrixWorld.elements];
}

describe('bake', () => {
  test('includes both ends of the timeline', async () => {
    const baked = await bake(define(() => {}, { duration: 1.5, fps: 24 }));

    expect(baked.frameCount).toBe(37);
  });

  test('repeats bit for bit', async () => {
    const first = await bake(nested);
    const second = await bake(nested);

    for (let frame = 0; frame < first.frameCount; frame++) {
      expect(snapshot(second, frame)).toEqual(snapshot(first, frame));
    }
  });

  test('applies frames in any order, idempotently, clamping the index', async () => {
    const baked = await bake(nested);
    const early = snapshot(baked, 3);
    const last = snapshot(baked, 30);

    expect(last).not.toEqual(early);
    expect(snapshot(baked, 3)).toEqual(early);
    expect(snapshot(baked, 3)).toEqual(early);
    expect(snapshot(baked, 999)).toEqual(last);
    expect(snapshot(baked, -5)).toEqual(snapshot(baked, 0));
  });

  test('simulates a nested body in world space', async () => {
    const baked = await bake(nested);
    const child = baked.scene.getObjectByName('child') as Mesh;

    baked.applyFrame(0);
    const start = child.getWorldPosition(new Vector3());
    baked.applyFrame(9);
    const later = child.getWorldPosition(new Vector3());

    expect(start.toArray()).toEqual([2, 1, 0]);
    expect(later.x).toBeCloseTo(2.3, 2);
    expect(later.y).toBeCloseTo(1 - (9.81 * 0.3 ** 2) / 2, 1);
    expect(later.z).toBeCloseTo(0, 5);
  });

  test('rests a scaled box on the floor', async () => {
    const baked = await bake(
      define(({ scene, body }) => {
        const floor = box('floor', -0.5);
        const crate = box('crate', 2);
        crate.scale.setScalar(2);
        scene.add(floor, crate);
        body(floor, { type: 'fixed' });
        body(crate, { type: 'dynamic' });
      }, { duration: 2 }),
    );
    baked.applyFrame(baked.frameCount - 1);

    expect(baked.scene.getObjectByName('crate')?.position.y).toBeCloseTo(1, 2);
  });

  test.each([
    ['nameless body', define(({ body }) => body(box(''), { type: 'fixed' })), /has no name/],
    [
      'duplicate names',
      define(({ body }) => {
        body(box('a'), { type: 'fixed' });
        body(box('a'), { type: 'fixed' });
      }),
      /two bodies are named "a"/,
    ],
    ['zero duration', define(() => {}, { duration: 0 }), /duration/],
    ['negative fps', define(() => {}, { fps: -30 }), /fps/],
    [
      'collinear hull',
      define(({ scene, body }) => {
        const points = [new Vector3(0, 0, 0), new Vector3(1, 0, 0), new Vector3(2, 0, 0)];
        const line = new Mesh(new BufferGeometry().setFromPoints(points));
        line.name = 'line';
        scene.add(line);
        body(line, { type: 'fixed' });
      }),
      /convex hull for "line"/,
    ],
  ])('rejects %s', async (_label, definition, message) => {
    await expect(bake(definition)).rejects.toThrow(message);
  });
});

function block(name: string, size: Vector3Tuple, position: Vector3Tuple = [0, 0, 0]): Mesh {
  const mesh = new Mesh(new BoxGeometry(...size));
  mesh.name = name;
  mesh.position.set(...position);
  return mesh;
}

/** A small dynamic ball; where it ends tells whether something was in its way. */
function probe({ scene, body }: BuildContext, name: string, position: Vector3Tuple, radius = 0.05): void {
  const ball = new Mesh(new SphereGeometry(radius, 16, 12));
  ball.name = name;
  ball.position.set(...position);
  scene.add(ball);
  body(ball, { type: 'dynamic' });
}

function addFloor({ scene, body }: BuildContext, top: number, friction = 0.5): void {
  const floor = block('floor', [40, 1, 40], [0, top - 0.5, 0]);
  scene.add(floor);
  body(floor, { type: 'fixed', friction });
}

async function atEnd(build: (ctx: BuildContext) => void, duration = 2): Promise<(name: string) => Vector3> {
  const baked = await bake(define(build, { duration }));
  baked.applyFrame(baked.frameCount - 1);
  return (name) => baked.scene.getObjectByName(name)!.getWorldPosition(new Vector3());
}

/** A lathed cup, radius 0.05, with a torus handle reaching to x = 0.093. */
function cup(withHandle: boolean): Mesh {
  const profile = [[0, -0.06], [0.05, -0.06], [0.05, 0.06], [0.042, 0.06], [0.042, -0.048], [0, -0.048]];
  const mesh = new Mesh(new LatheGeometry(profile.map(([x, y]) => new Vector2(x, y)), 32));
  mesh.name = 'cup';
  if (withHandle) {
    const handle = new Mesh(new TorusGeometry(0.035, 0.008, 8, 24, Math.PI));
    handle.name = 'handle';
    handle.position.x = 0.05;
    handle.rotation.z = -Math.PI / 2;
    mesh.add(handle);
  }
  return mesh;
}

describe('compound colliders', () => {
  test.each([
    [true, 'deflects'],
    [false, 'misses'],
  ])('is wider on the side of its handle (handle: %s, a ball dropped there %s)', async (withHandle) => {
    const position = await atEnd((ctx) => {
      addFloor(ctx, -1);
      const mesh = cup(withHandle);
      ctx.scene.add(mesh);
      ctx.body(mesh, { type: 'fixed' });
      probe(ctx, 'probe', [0.09, 0.2, 0], 0.01);
    }, 0.4);

    if (withHandle) expect(position('probe').x).toBeGreaterThan(0.095);
    else expect(position('probe').x).toBeCloseTo(0.09, 6);
  });

  test('keeps the handle of a falling cup out of the floor', async () => {
    const baked = await bake(define((ctx) => {
      addFloor(ctx, 0);
      const mesh = cup(true);
      mesh.position.y = 0.15;
      mesh.rotation.z = -Math.PI / 2;
      ctx.scene.add(mesh);
      ctx.body(mesh, { type: 'dynamic', mass: 0.2 });
    }, { duration: 2 }));
    const handle = baked.scene.getObjectByName('handle')!;

    let lowest = Infinity;
    for (let frame = 0; frame < baked.frameCount; frame++) {
      baked.applyFrame(frame);
      lowest = Math.min(lowest, new Box3().setFromObject(handle, true).min.y);
    }

    expect(lowest).toBeGreaterThan(-0.005);
  });

  // Body scale 2; the child sits at local x = 1, turned so its long side (1 * 2 * 2 = 4 m) runs across.
  test.each([
    ['unrotated body', 0, [2, 0, 1.8], [3, 0, 0]],
    ['rotated body', Math.PI / 2, [1.8, 0, -2], [0, 0, -3]],
  ] as const)('places a child with offset, rotation and scale: %s', async (_label, turn, on, past) => {
    const position = await atEnd((ctx) => {
      addFloor(ctx, -3);
      const base = block('base', [0.1, 0.1, 0.1]);
      base.scale.setScalar(2);
      base.rotation.y = turn;
      const arm = block('arm', [1, 0.2, 0.2], [1, 0, 0]);
      arm.rotation.y = Math.PI / 2;
      arm.scale.x = 2;
      base.add(arm);
      ctx.scene.add(base);
      ctx.body(base, { type: 'fixed' });
      probe(ctx, 'on', [on[0], 1, on[2]]);
      probe(ctx, 'past', [past[0], 1, past[2]]);
    });

    expect(position('on').y).toBeCloseTo(0.25, 2);
    expect(position('past').y).toBeCloseTo(-2.95, 2);
  });

  test('includes only solid descendants', async () => {
    const position = await atEnd((ctx) => {
      addFloor(ctx, -3);
      const base = block('base', [0.2, 0.2, 0.2]);
      const child = (name: string, x: number): Mesh => {
        const mesh = block(name, [0.4, 0.2, 0.4], [x, 0, 0]);
        base.add(mesh);
        return mesh;
      };
      child('solid', 1);
      child('hidden', 2).visible = false;
      child('glass', 3).material = new MeshBasicMaterial({ transparent: true, opacity: 0.5 });
      child('decal', 4).material = new MeshBasicMaterial({ depthWrite: false });
      const plane = child('plane', 5);
      plane.geometry = new PlaneGeometry(0.4, 0.4);
      plane.rotation.x = -Math.PI / 2;
      // Flat too, but tilted inside the geometry so that its bounding box has volume.
      child('tilted', 6).geometry = new PlaneGeometry(0.4, 0.4).rotateX(-1);
      const group = new Group();
      group.position.x = 7;
      group.add(block('grandchild', [0.4, 0.2, 0.4]));
      base.add(group);
      ctx.scene.add(base);
      ctx.body(base, { type: 'fixed' });
      for (let x = 1; x <= 7; x++) probe(ctx, `p${x}`, [x, 1, 0]);
    });

    expect(position('p1').y).toBeCloseTo(0.15, 2);
    expect(position('p7').y).toBeCloseTo(0.15, 2);
    for (const x of [2, 3, 4, 5, 6]) expect(position(`p${x}`).y, `p${x}`).toBeCloseTo(-2.95, 2);
  });

  test('leaves a nested body and its subtree out of the parent', async () => {
    const position = await atEnd((ctx) => {
      addFloor(ctx, -3);
      const base = block('base', [0.2, 0.2, 0.2]);
      const nestedBody = block('inner', [0.2, 0.2, 0.2], [1, 0, 0]);
      nestedBody.add(block('inner-part', [0.2, 0.2, 0.2], [1, 0, 0]));
      base.add(nestedBody);
      ctx.scene.add(base);
      ctx.body(base, { type: 'fixed' });
      ctx.body(nestedBody, { type: 'dynamic' });
      probe(ctx, 'over-part', [2, 1, 0]);
    });

    // A part of the fixed base would hold the ball up; it falls with the nested body instead.
    expect(position('inner').y).toBeLessThan(-2.8);
    expect(position('over-part').y).toBeLessThan(-2.5);
  });

  // Finger holes, painted stripes and labels would otherwise make a ball limp.
  test('rolls a ball with shallow surface details like a smooth one', async () => {
    const roll = async (detailed: boolean): Promise<number> => {
      const position = await atEnd((ctx) => {
        addFloor(ctx, 0);
        const ball = new Mesh(new SphereGeometry(0.1, 24, 16));
        ball.name = 'ball';
        ball.position.y = 0.1;
        if (detailed) {
          for (const turn of [0, Math.PI / 2]) {
            const stripe = new Mesh(new TorusGeometry(0.099, 0.004, 8, 48));
            stripe.rotation.y = turn;
            ball.add(stripe);
          }
        }
        ctx.scene.add(ball);
        ctx.body(ball, { type: 'dynamic', mass: 1, velocity: [1, 0, 0] });
      });
      return position('ball').x;
    };

    expect(await roll(true)).toBe(await roll(false));
  });

  test('simulates a group that has solid children', async () => {
    const position = await atEnd((ctx) => {
      addFloor(ctx, 0);
      const group = new Group();
      group.name = 'group';
      group.position.y = 1;
      group.add(block('leg', [0.2, 0.4, 0.2], [0, -0.2, 0]));
      ctx.scene.add(group);
      ctx.body(group, { type: 'dynamic' });
    });

    expect(position('group').y).toBeCloseTo(0.4, 2);
  });

  test('treats mass as the total of all parts', async () => {
    const position = await atEnd((ctx) => {
      addFloor(ctx, 0, 0);
      const target = block('target', [0.2, 0.2, 0.2], [0, 0.1, 0]);
      for (const z of [-0.2, 0.2]) target.add(block(`side${z}`, [0.2, 0.2, 0.2], [0, 0, z]));
      const hitter = block('hitter', [0.2, 0.2, 0.6], [-1, 0.1, 0]);
      ctx.scene.add(target, hitter);
      ctx.body(target, { type: 'dynamic', mass: 3, friction: 0 });
      ctx.body(hitter, { type: 'dynamic', mass: 3, friction: 0, velocity: [2, 0, 0] });
    });

    // Only for equal masses is the midpoint the centre of mass: it starts at -0.5 and moves at 1 m/s.
    expect((position('target').x + position('hitter').x) / 2).toBeCloseTo(1.5, 2);
    expect(position('target').x).toBeGreaterThan(1.4);
  });

  test('splits mass between parts by volume', async () => {
    const baked = await bake(define((ctx) => {
      const pedestal = block('pedestal', [1, 1, 1], [0, -0.5, 0]);
      const weight = block('weight', [1, 1, 1], [0, 0.5, 0]);
      weight.add(block('speck', [0.1, 0.1, 0.1], [2, 0, 0]));
      ctx.scene.add(pedestal, weight);
      ctx.body(pedestal, { type: 'fixed' });
      ctx.body(weight, { type: 'dynamic', mass: 5 });
    }));
    baked.applyFrame(baked.frameCount - 1);

    // An even split would put the centre of mass past the pedestal's edge.
    expect(baked.scene.getObjectByName('weight')!.position.y).toBeCloseTo(0.5, 2);
    expect(baked.scene.getObjectByName('weight')!.quaternion.w).toBeCloseTo(1, 4);
  });
});

describe('body options', () => {
  test.each([
    [0, 0.5, Infinity],
    [3, 0, 0.01],
  ])('angular damping %s decides whether a rolling ball stops', async (angularDamping, above, below) => {
    const baked = await bake(define((ctx) => {
      addFloor(ctx, 0);
      const ball = new Mesh(new SphereGeometry(0.1, 16, 12));
      ball.name = 'ball';
      ball.position.y = 0.1;
      ctx.scene.add(ball);
      ctx.body(ball, { type: 'dynamic', angularDamping, velocity: [1, 0, 0] });
    }, { duration: 8 }));
    const ball = baked.scene.getObjectByName('ball')!;

    baked.applyFrame(baked.frameCount - 31);
    const earlier = ball.position.x;
    baked.applyFrame(baked.frameCount - 1);
    const lastSecond = ball.position.x - earlier;

    if (angularDamping === 0) expect(lastSecond).toBeGreaterThan(above);
    else expect(lastSecond).toBeLessThan(below);
  });

  test.each([
    [{ type: 'static' }, /type must be 'dynamic' or 'fixed'/],
    [{ type: 'dynamic', mass: -1 }, /mass must be a positive number/],
    [{ type: 'dynamic', mass: 0 }, /mass must be a positive number/],
    [{ type: 'dynamic', mass: NaN }, /mass must be a positive number/],
    [{ type: 'dynamic', angularDamping: -0.1 }, /angularDamping must be zero or more/],
    [{ type: 'dynamic', friction: Infinity }, /friction must be zero or more/],
    [{ type: 'dynamic', restitution: -1 }, /restitution must be zero or more/],
    [{ type: 'dynamic', velocity: [1, NaN, 0] }, /velocity must be three finite numbers/],
    [{ type: 'dynamic', velocity: [1, 0] }, /velocity must be three finite numbers/],
  ])('rejects %o', async (options, message) => {
    const definition = define(({ body }) => body(box('a'), options as never));

    await expect(bake(definition)).rejects.toThrow(message);
  });

  test('rejects a body with nothing solid to collide with', async () => {
    const definition = define(({ scene, body }) => {
      const group = new Group();
      group.name = 'empty';
      scene.add(group);
      body(group, { type: 'fixed' });
    });

    await expect(bake(definition)).rejects.toThrow(/"empty" has no solid mesh/);
  });
});

describe('applyFrame replays onFrame', () => {
  const lit = new MeshBasicMaterial({ color: 0xff0000 });
  const changing = define(({ scene, camera, body, onFrame }) => {
    const screen = block('screen', [1, 1, 1]);
    screen.material = new MeshBasicMaterial();
    const lamp = new PointLight(0xffffff, 0);
    lamp.name = 'lamp';
    const sky = new Color();
    scene.background = sky;
    scene.fog = new Fog(0x000000, 1, 10);
    scene.add(screen, lamp);
    const falling = block('falling', [1, 1, 1], [3, 5, 0]);
    scene.add(falling);
    body(falling, { type: 'dynamic' });
    const dim = screen.material as MeshBasicMaterial;
    onFrame((time) => {
      dim.color.setRGB(time, 0, 0);
      screen.material = time < 0.5 ? dim : lit;
      lamp.intensity = 10 * time;
      sky.setRGB(0, time, 0);
      (scene.fog as Fog).far = 10 + time;
      camera.zoom = 1 + time;
      camera.updateProjectionMatrix();
    });
  });

  test('shows colour, material, light, fog and zoom of the frame, visited out of order', async () => {
    const baked = await bake(changing);
    const screen = baked.scene.getObjectByName('screen') as Mesh;
    const lamp = baked.scene.getObjectByName('lamp') as PointLight;

    for (const frame of [24, 3, 30, 3, 0, 24]) {
      const time = frame / 30;
      baked.applyFrame(frame);

      if (time < 0.5) expect((screen.material as MeshBasicMaterial).color.r).toBeCloseTo(time, 6);
      else expect(screen.material).toBe(lit);
      expect(lamp.intensity).toBeCloseTo(10 * time, 6);
      expect((baked.scene.background as Color).g).toBeCloseTo(time, 6);
      expect((baked.scene.fog as Fog).far).toBeCloseTo(10 + time, 6);
      expect(baked.camera.zoom).toBeCloseTo(1 + time, 6);
    }
  });

  test('keeps the recorded poses when a callback would move things', async () => {
    let calls = 0;
    const baked = await bake(define(({ scene, camera, body, onFrame }) => {
      const mover = block('mover', [1, 1, 1]);
      const falling = block('falling', [1, 1, 1], [3, 5, 0]);
      scene.add(mover, falling);
      body(falling, { type: 'dynamic' });
      onFrame(() => {
        calls += 1;
        mover.position.x = calls;
        falling.position.y += calls;
        falling.visible = calls % 2 === 0;
        camera.position.z += 1;
      });
    }));
    const first = snapshot(baked, 5);

    snapshot(baked, 20);

    expect(snapshot(baked, 5)).toEqual(first);
    expect(baked.scene.getObjectByName('mover')!.position.x).toBe(6);
    expect(baked.camera.position.z).toBe(6);
  });

  test('restores the poses when a callback throws', async () => {
    let fail = false;
    const baked = await bake(define(({ scene, onFrame }) => {
      const mover = block('mover', [1, 1, 1]);
      scene.add(mover);
      onFrame((time) => {
        mover.position.x = time;
        if (!fail) return;
        mover.position.x = 99;
        throw new Error('boom');
      });
    }));
    fail = true;

    expect(() => baked.applyFrame(15)).toThrow('boom');
    expect(baked.scene.getObjectByName('mover')!.position.x).toBe(0.5);
  });

  test('does not pile up objects that a callback creates every time', async () => {
    const baked = await bake(define(({ scene, onFrame }) => {
      onFrame(() => void scene.add(block('spark', [0.1, 0.1, 0.1])));
    }));
    const count = baked.scene.children.length;

    for (const frame of [3, 9, 3]) baked.applyFrame(frame);

    expect(baked.scene.children).toHaveLength(count);
  });

  test('keeps what a callback rebuilds from scratch', async () => {
    const baked = await bake(define(({ scene, onFrame }) => {
      const digits = new Group();
      digits.name = 'digits';
      scene.add(digits);
      onFrame((time) => {
        digits.clear();
        for (let i = 0; i <= Math.round(time * 3); i++) digits.add(block(`digit-${i}`, [0.1, 0.1, 0.1]));
      });
    }));
    const digits = baked.scene.getObjectByName('digits')!;

    for (const [frame, count] of [[30, 4], [0, 1], [20, 3]] as const) {
      baked.applyFrame(frame);
      expect(digits.children).toHaveLength(count);
    }
  });
});

describe('broken scenes', () => {
  test('waits for an async build', async () => {
    const baked = await bake(define((async ({ scene }: BuildContext) => {
      await new Promise((done) => setTimeout(done, 5));
      scene.add(box('late'));
    }) as (ctx: BuildContext) => void));

    expect(baked.scene.getObjectByName('late')).toBeDefined();
  });

  test('reports the rejection of an async build', async () => {
    const definition = define((async () => {
      await Promise.resolve();
      throw new Error('texture missing');
    }) as () => void);

    await expect(bake(definition)).rejects.toThrow('texture missing');
  });

  test.each([
    ['position', (mesh: Mesh) => void (mesh.position.y = NaN), /"prop": position\.y is NaN at t = 0\.50 s/],
    ['rotation', (mesh: Mesh) => void (mesh.quaternion.x = NaN), /"prop": quaternion\.x is NaN at t = 0\.50 s/],
    ['scale', (mesh: Mesh) => void (mesh.scale.z = Infinity), /"prop": scale\.z is Infinity at t = 0\.50 s/],
  ])('rejects a non-finite %s on a later frame', async (_label, spoil, message) => {
    const definition = define(({ scene, onFrame }) => {
      const prop = box('prop');
      scene.add(prop);
      onFrame((time) => {
        if (time >= 0.5) spoil(prop);
      });
    });

    await expect(bake(definition)).rejects.toThrow(message);
  });

  test.each([
    ['position', (ctx: BuildContext) => void (ctx.camera.position.x = NaN), /camera: position\.x is NaN at t = 0\.00 s/],
    ['fov', (ctx: BuildContext) => void (ctx.camera.fov = NaN), /camera: fov is NaN at t = 0\.00 s/],
    ['zoom', (ctx: BuildContext) => void (ctx.camera.zoom = Infinity), /camera: zoom is Infinity at t = 0\.00 s/],
  ])('rejects a non-finite camera %s', async (_label, spoil, message) => {
    await expect(bake(define(spoil))).rejects.toThrow(message);
  });

  test.each(['dynamic', 'fixed'] as const)('rejects a %s body that starts at NaN', async (type) => {
    const definition = define(({ scene, body }) => {
      const prop = box('prop', NaN);
      scene.add(prop);
      body(prop, { type });
    });

    await expect(bake(definition)).rejects.toThrow(/"prop": position\.y is NaN at t = 0\.00 s/);
  });

  test('rejects a body whose child or parent is not finite', async () => {
    const under = define(({ scene, body }) => {
      const group = new Group();
      group.name = 'rig';
      group.position.x = NaN;
      group.add(box('prop'));
      scene.add(group);
      body(group.children[0]!, { type: 'dynamic' });
    });
    const over = define(({ scene, body }) => {
      const prop = box('prop');
      const part = box('part', NaN);
      prop.add(part);
      scene.add(prop);
      body(prop, { type: 'dynamic' });
    });

    await expect(bake(under)).rejects.toThrow(/"rig": position\.x is NaN/);
    await expect(bake(over)).rejects.toThrow(/"part": position\.y is NaN/);
  });

  test('names an unnamed object by its type and parent', async () => {
    const definition = define(({ scene }) => {
      const group = new Group();
      group.name = 'rig';
      group.add(new Mesh());
      group.children[0]!.position.z = NaN;
      scene.add(group);
    });

    await expect(bake(definition)).rejects.toThrow(/unnamed Mesh in "rig": position\.z is NaN/);
  });

  test.each([
    [{ duration: NaN }, /duration must be a positive number, got NaN/],
    [{ duration: Infinity }, /duration must be a positive number, got Infinity/],
    [{ fps: 0 }, /fps must be a positive number, got 0/],
    [{ aspect: 0 }, /aspect must be a positive number, got 0/],
    [{ aspect: NaN }, /aspect must be a positive number, got NaN/],
    [{ duration: 1000, fps: 30 }, /30001 frames.*at most 20000/],
  ])('rejects %o', async (overrides, message) => {
    await expect(bake(define(() => {}, overrides))).rejects.toThrow(message);
  });

  test.each([
    ['tagged object', (ctx: BuildContext) => ctx.tag(box('lost'), { subject: true })],
    ['body', (ctx: BuildContext) => ctx.body(box('lost'), { type: 'dynamic' })],
  ])('rejects a %s that was never added to the scene', async (_label, build) => {
    await expect(bake(define(build))).rejects.toThrow(/"lost" is not in the scene.*scene\.add/);
  });

  test('accepts tags on the camera and on nested objects', async () => {
    const definition = define(({ scene, camera, tag }) => {
      const group = new Group();
      group.add(box('nested'));
      scene.add(group);
      tag(group.children[0]!, { subject: true });
      tag(camera, { allow: ['static'] });
    });

    await expect(bake(definition)).resolves.toBeDefined();
  });

  const ranged = (tagged: object) =>
    define(({ scene, tag }) => {
      scene.add(box('prop'));
      tag(scene.children[0]!, tagged);
    }, { duration: 2 });

  test.each([
    [{ subject: { from: 1.5, to: 1 } }, /"prop": subject from 1\.5 to 1 s never applies/],
    [{ subject: { from: 3 } }, /"prop": subject from 3 .*never applies.*2 s/],
    [{ subject: { to: -1 } }, /never applies/],
    [{ subject: { from: NaN } }, /"prop": subject from NaN/],
    [{ allow: [{ rule: 'floating', from: 2, to: 1 }] }, /"prop": allow floating from 2 to 1 s never applies/],
    [{ allow: ['static', { rule: 'occluded', to: NaN }] }, /allow occluded .*NaN/],
  ])('rejects the range in %o', async (tagged, message) => {
    await expect(bake(ranged(tagged))).rejects.toThrow(message);
  });

  test.each([
    [{ subject: true }],
    [{ subject: { from: 2 } }],
    [{ subject: { from: 0.5, to: 9 } }],
    [{ allow: ['floating', { rule: 'occluded' }, { rule: 'static', from: 1, to: 1 }] }],
  ])('accepts the range in %o', async (tagged) => {
    await expect(bake(ranged(tagged))).resolves.toBeDefined();
  });

  test('rejects two tagged objects with one name, but not unnamed or untagged ones', async () => {
    const scene = (names: string[], tagged: number) =>
      define(({ scene, tag }) => {
        names.forEach((name, i) => {
          scene.add(box(name));
          if (i < tagged) tag(scene.children[i]!, { subject: true });
        });
      });

    await expect(bake(scene(['cup', 'cup'], 2))).rejects.toThrow(/two tagged objects are named "cup".*unique/);
    await expect(bake(scene(['', ''], 2))).resolves.toBeDefined();
    await expect(bake(scene(['cup', 'cup'], 1))).resolves.toBeDefined();
  });
});
