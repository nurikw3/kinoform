import * as THREE from 'three';

const DURATION = 10;

type PlanetSpec = {
  name: string;
  radius: number;
  orbit: number;
  period: number; // seconds per revolution
  phase: number;
  tilt: number;
  colors: [number, number, number];
  bands: number; // 0 = patchy surface, >0 = latitude stripes
};

const PLANETS: PlanetSpec[] = [
  { name: 'ember', radius: 0.48, orbit: 4.5, period: 9, phase: 0.6, tilt: 0.1,
    colors: [0x6e2f1f, 0xc4643a, 0xf0b27a], bands: 0 },
  { name: 'ocean', radius: 0.7, orbit: 6.6, period: 14, phase: 3.5, tilt: 0.4,
    colors: [0x123f8c, 0x1f7fc4, 0x5cae5a], bands: 0 },
  { name: 'violet', radius: 0.88, orbit: 9.4, period: 21, phase: 1.45, tilt: 0.25,
    colors: [0x4b2a7a, 0x8a5cc2, 0xd9b8f0], bands: 3 },
  { name: 'ringed', radius: 0.8, orbit: 13, period: 30, phase: 5.35, tilt: 0.45,
    colors: [0x9c6b34, 0xd9a95c, 0xf6e2b0], bands: 7 },
];

// Deterministic pseudo-random in [0, 1)
const rand = (i: number): number => {
  const v = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

const noise = (p: THREE.Vector3): number =>
  Math.sin(p.x * 3.1 + Math.sin(p.y * 4.3)) * 0.5 +
  Math.sin(p.y * 3.7 + Math.sin(p.z * 5.1)) * 0.3 +
  Math.sin(p.z * 6.3 + Math.sin(p.x * 7.7)) * 0.25;

function paintedSphere(
  radius: number,
  colors: [number, number, number],
  bands: number,
): THREE.SphereGeometry {
  const geometry = new THREE.SphereGeometry(radius, 96, 64);
  const [low, mid, high] = colors.map((hex) => new THREE.Color(hex));
  const position = geometry.getAttribute('position');
  const data = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  const color = new THREE.Color();

  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).normalize();
    const n = noise(p);
    const t = bands > 0
      ? 0.5 + 0.5 * Math.sin(p.y * bands * Math.PI + n * 0.9)
      : THREE.MathUtils.clamp(0.5 + n * 0.75, 0, 1);
    if (t < 0.55) color.copy(low).lerp(mid, THREE.MathUtils.smoothstep(t, 0.25, 0.55));
    else color.copy(mid).lerp(high, THREE.MathUtils.smoothstep(t, 0.6, 0.85));
    color.toArray(data, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
  return geometry;
}

function glow(radius: number, color: number, strength: number, falloff: number): THREE.Mesh {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(color) },
      uStrength: { value: strength },
      uFalloff: { value: falloff },
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uStrength;
      uniform float uFalloff;
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        float facing = max(dot(normalize(vNormal), normalize(vView)), 0.0);
        gl_FragColor = vec4(uColor, pow(facing, uFalloff) * uStrength);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  return new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), material);
}

function orbitLine(radius: number, color: number, opacity: number): THREE.LineLoop {
  const points = Array.from({ length: 256 }, (_, i) => {
    const a = (i / 256) * Math.PI * 2;
    return new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  });
  return new THREE.LineLoop(
    new THREE.BufferGeometry().setFromPoints(points),
    new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
  );
}

function planetRing(inner: number, outer: number): THREE.Mesh {
  const geometry = new THREE.RingGeometry(inner, outer, 128, 24);
  const position = geometry.getAttribute('position');
  const data = new Float32Array(position.count * 4);
  const base = new THREE.Color(0xe8cc92);
  const p = new THREE.Vector3();

  for (let i = 0; i < position.count; i++) {
    const r = p.fromBufferAttribute(position, i).length();
    const t = (r - inner) / (outer - inner);
    const shade = 0.7 + 0.3 * Math.sin(t * 23);
    const gap = t > 0.55 && t < 0.68 ? 0.15 : 1;
    data.set([base.r * shade, base.g * shade, base.b * shade, 0.85 * gap], i * 4);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(data, 4));
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      side: THREE.DoubleSide,
      roughness: 1,
      emissive: 0x2a2012,
    }),
  );
}

function starField(count: number, size: number, seed: number): THREE.Points {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const tints = [0xffffff, 0xbcd2ff, 0xffe2bc].map((hex) => new THREE.Color(hex));
  const p = new THREE.Vector3();

  for (let i = 0; i < count; i++) {
    const k = seed + i * 5;
    const y = rand(k) * 2 - 1;
    const a = rand(k + 1) * Math.PI * 2;
    const s = Math.sqrt(1 - y * y);
    p.set(Math.cos(a) * s, y, Math.sin(a) * s).multiplyScalar(160 + rand(k + 2) * 80);
    p.toArray(positions, i * 3);
    const brightness = 0.25 + 0.75 * rand(k + 3) ** 2;
    const tint = tints[Math.floor(rand(k + 4) * tints.length)];
    colors.set([tint.r * brightness, tint.g * brightness, tint.b * brightness], i * 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return new THREE.Points(
    geometry,
    new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true }),
  );
}

export default {
  id: 'solar-system',
  title: 'Солнечная система',
  prompt:
    'Солнечная система: солнце в центре, вокруг летают четыре планеты, у одной есть луна. Камера плавно приближается.',
  duration: DURATION,
  fps: 30,
  aspect: 16 / 9,

  build({ scene, camera, tag, onFrame }: any) {
    scene.background = new THREE.Color(0x03040c);
    scene.add(starField(2200, 1.4, 1), starField(160, 2.8, 20000));

    // Sun
    const sun = new THREE.Mesh(
      paintedSphere(2.3, [0xff6a00, 0xffa514, 0xfff0a0], 0),
      new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    );
    sun.name = 'sun';
    const corona = glow(3.0, 0xffb030, 0.85, 2.2);
    const halo = glow(4.1, 0xff6a10, 0.32, 3.0);
    corona.name = 'sun-corona';
    halo.name = 'sun-halo';
    scene.add(sun, corona, halo);
    tag(sun, { subject: true });

    // Light: no distance decay, so the far planets stay readable
    const sunLight = new THREE.PointLight(0xfff1d6, 2.8, 0, 0);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    sunLight.shadow.bias = -0.002;
    sunLight.shadow.camera.near = 2.5;
    sunLight.shadow.camera.far = 40;
    scene.add(sunLight, new THREE.AmbientLight(0x5566aa, 0.35));

    const planets = PLANETS.map((spec) => {
      const group = new THREE.Group();
      group.name = `${spec.name}-system`;

      const mesh = new THREE.Mesh(
        paintedSphere(spec.radius, spec.colors, spec.bands),
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
      );
      mesh.name = spec.name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const axis = new THREE.Group();
      axis.rotation.z = spec.tilt;
      axis.add(mesh);
      group.add(axis);
      scene.add(group, orbitLine(spec.orbit, 0x8fa6e0, 0.22));
      tag(mesh, { subject: true });
      return { spec, group, mesh, axis };
    });

    // Atmosphere of the blue planet
    planets[1].group.add(glow(0.86, 0x55b4ff, 0.3, 1.5));

    // Rings of the outer planet
    const ring = planetRing(1.08, 1.65);
    ring.name = 'ringed-rings';
    ring.rotation.x = -Math.PI / 2 + 0.12;
    planets[3].axis.add(ring);

    // Moon of the third planet
    const moonOrbit = new THREE.Group();
    moonOrbit.name = 'moon-orbit';
    moonOrbit.rotation.z = 0.18;
    const moon = new THREE.Mesh(
      paintedSphere(0.27, [0x6d6d74, 0xa9a9b0, 0xe4e4e8], 0),
      new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
    );
    moon.name = 'moon';
    moon.castShadow = true;
    moon.receiveShadow = true;
    moonOrbit.add(moon, orbitLine(1.65, 0xd0d4e8, 0.3));
    planets[2].group.add(moonOrbit);
    tag(moon, { subject: true });

    camera.fov = 42;
    camera.far = 600;
    camera.updateProjectionMatrix();

    onFrame((time: number) => {
      for (const { spec, group, mesh } of planets) {
        const a = spec.phase + (time / spec.period) * Math.PI * 2;
        // Negative z: counter-clockwise when seen from above
        group.position.set(Math.cos(a) * spec.orbit, 0, -Math.sin(a) * spec.orbit);
        mesh.rotation.y = time * 0.9;
      }

      const m = 0.4 + (time / 4.5) * Math.PI * 2;
      moon.position.set(Math.cos(m) * 1.65, 0, -Math.sin(m) * 1.65);
      moon.rotation.y = m;

      sun.rotation.y = time * 0.18;
      corona.scale.setScalar(1 + Math.sin(time * 2.1) * 0.015);
      halo.scale.setScalar(1 + Math.sin(time * 1.3 + 1) * 0.03);

      // Smooth approach: ease in and out, descending and swinging slightly
      const u = THREE.MathUtils.smootherstep(time / DURATION, 0, 1);
      const eased = THREE.MathUtils.lerp(time / DURATION, u, 0.75);
      const distance = THREE.MathUtils.lerp(64, 33, eased);
      const elevation = THREE.MathUtils.degToRad(THREE.MathUtils.lerp(42, 28, eased));
      const azimuth = THREE.MathUtils.lerp(-0.35, 0.15, eased);
      camera.position.set(
        Math.sin(azimuth) * Math.cos(elevation) * distance,
        Math.sin(elevation) * distance,
        Math.cos(azimuth) * Math.cos(elevation) * distance,
      );
      camera.lookAt(0, -0.6, 0);
    });
  },
};
