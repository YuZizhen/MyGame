import * as T from "three";
import materials from "../assets/vault-art/materials-v2.jpg";
import { band, glow, mesh, node, orb, weld } from "./model";
import { fireSheet, patinaMap, reflections } from "./Surfaces";

export const WALK_RADIUS = 4.2;
const { sin, cos, PI } = Math;

export async function arena(scene: T.Scene, halo: T.Texture) {
  const image = await new T.ImageLoader().loadAsync(materials);
  function tile(x: number, y: number, repeat = 1) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    canvas.getContext("2d")!.drawImage(image, x * 512, y * 512, 512, 512, 0, 0, 512, 512);
    const t = new T.CanvasTexture(canvas);
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping;
    t.repeat.setScalar(repeat);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  }
  const stone = tile(0, 0, 4),
    wall = tile(0, 1, 2),
    lava = tile(1, 0, 6),
    patina = patinaMap();
  scene.environment = reflections();
  scene.environmentIntensity = 0.61;
  const floor = new T.MeshStandardMaterial({
    map: stone,
    color: 0xa3a4ad,
    bumpMap: stone,
    bumpScale: 0.047,
    roughness: 0.86,
  });
  const rock = new T.MeshStandardMaterial({ map: wall, bumpMap: wall, bumpScale: 0.035, color: 0x96929a });
  const brass = new T.MeshStandardMaterial({ map: patina, color: 0xd39756, metalness: 0.61, roughness: 0.49 });
  const ink = new T.MeshStandardMaterial({ color: 0x19171a });
  const fire = new T.MeshBasicMaterial({ color: 0xffa134, fog: false, toneMapped: false });
  const blaze = fireSheet();
  const base = node(scene, new T.Group());
  const sea = mesh(
    base,
    new T.PlaneGeometry(50, 50),
    new T.MeshBasicMaterial({ map: lava, color: new T.Color(2.8, 1.4, 0.75) }),
    0,
    -0.72,
  );
  sea.rotation.x = -PI / 2;
  band(base, rock, -0.48, 5.55, 5.87, 0.89, 1, 64);
  const ground = mesh(base, new T.CircleGeometry(5.46, 96), floor);
  ground.rotation.x = -PI / 2;
  ground.castShadow = false;
  function inlay(r: number, w: number, mat: T.Material, y = 0.003) {
    mesh(base, new T.RingGeometry(r - w, r + w, 144), mat, 0, y).rotation.x = -PI / 2;
  }
  inlay(1.93, 0.131, ink);
  for (const r of [1.19, 1.52, 1.8, 2.06, 2.23, 4.81, 5.11]) inlay(r, 0.013, brass, 0.006);
  for (let i = 0; i < 96; i++) {
    const a = (i * PI) / 48;
    const mark = mesh(
      base,
      new T.BoxGeometry(i % 3 ? 0.018 : 0.034, 0.007, i % 3 ? 0.071 : 0.161),
      brass,
      1.93 * sin(a),
      0.007,
      1.93 * cos(a),
    );
    mark.rotation.y = a;
    if (i % 12 === 0) {
      const jewel = mesh(base, new T.OctahedronGeometry(0.127), fire, 1.93 * sin(a), 0.017, 1.93 * cos(a));
      jewel.rotation.y = a;
      jewel.scale.set(0.59, 0.125, 1);
      node(base, glow(halo, 0xff7714, 0.57), jewel.position.x, 0.04, jewel.position.z);
      const arc = mesh(base, new T.RingGeometry(0.868, 0.887, 64), brass, 0.88 * sin(a), 0.004, 0.88 * cos(a));
      arc.rotation.x = -PI / 2;
    }
  }
  const flames: T.PointLight[] = [];
  const pillars: T.Group[] = [];
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) * PI) / 7;
    const pillar = node(scene, new T.Group(), 5.4 * sin(a), 0, 5.4 * cos(a));
    pillars.push(pillar);
    pillar.rotation.y = a;
    const h = i % 3 === 0 ? 2.9 : 0.89;
    band(pillar, rock, 0.076, 0.63, 0.67, 0.23, 1, 8);
    band(pillar, rock, 0.248, 0.45, 0.59, 0.168, 1, 8);
    band(pillar, rock, 0.348 + h / 2, 0.334, 0.397, h, 1, 10);
    for (const y of [0.36, h + 0.285]) {
      band(pillar, ink, y, 0.439, 0.443, 0.17, 1, 10);
      band(pillar, brass, y + 0.075, 0.449, 0.449, 0.028, 1, 10);
      band(pillar, brass, y - 0.07, 0.449, 0.449, 0.022, 1, 10);
    }
    band(pillar, rock, h + 0.447, 0.527, 0.428, 0.171, 1, 8);
    if (i % 3 !== 0) {
      band(pillar, ink, h + 0.61, 0.417, 0.239, 0.22, 1, 12);
      band(pillar, brass, h + 0.72, 0.423, 0.424, 0.034, 1, 12);
      orb(pillar, fire, 0, h + 0.734, 0, 0.346, 0.056, 0.346);
      mesh(pillar, new T.PlaneGeometry(0.95, 0.83 + 0.145 * cos(i)), blaze, 0, h + 1.057, -0.05);
      node(pillar, glow(halo, 0xff590a, 3.37), 0, h + 0.93, -0.36);
      flames.push(node(pillar, new T.PointLight(0xff6413, 12, 5.5), 0, h + 0.91, -0.78));
    }
    weld(pillar);
  }
  for (let i = 0; i < 76; i++) {
    const a = (i * PI) / 38,
      r = 13.7 + sin(i * 62) * 1.34,
      h = 3.7 + 2 * sin(17 * i) + 0.86 * cos(7 * i);
    const cliff = mesh(base, new T.DodecahedronGeometry(1, 0), rock, r * sin(a), -0.9, r * cos(a));
    cliff.scale.set(1.44, h + 1.84, 1.45);
    cliff.rotation.set(sin(i) * 0.23, a, cos(i * 9) * 0.31);
  }
  weld(base);
  const dust = new T.BufferGeometry();
  const particles = new Float32Array(630 * 3);
  for (let i = 0; i < particles.length; i++) particles[i] = Math.random();
  const pos = new T.BufferAttribute(new Float32Array(particles.length), 3);
  dust.setAttribute("position", pos);
  const sparks = node(
    scene,
    new T.Points(
      dust,
      new T.PointsMaterial({
        map: halo,
        color: 0xff9136,
        size: 0.075,
        transparent: true,
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
    ),
  );
  sparks.frustumCulled = false;
  scene.background = new T.Color(0x121c2a);
  scene.fog = new T.FogExp2(0x121d2a, 0.054);
  scene.add(new T.HemisphereLight(0xd4e5ff, 0xff9464, 0.94));
  const key = node(scene, new T.DirectionalLight(0xffe1bc, 3.1), 4, 7, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1536, 1536);
  key.shadow.normalBias = 0.012;
  key.shadow.bias = -0.00035;
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.1, far: 22 });
  key.shadow.camera.updateProjectionMatrix();
  node(scene, new T.DirectionalLight(0x83cbff, 4.26), -4, 3, -4);
  node(scene, new T.DirectionalLight(0xff7437, 2.37), 2, 1, -3);

  const ray = new T.Line3(),
    nearest = new T.Vector3();
  return {
    patina,
    update(t: number, camera: T.Camera, player: T.Vector3) {
      for (let i = 0; i < pos.count; i++) {
        const n = 3 * i;
        pos.setXYZ(
          i,
          (particles[n] - 0.5) * 16 + 0.21 * sin(t + i),
          ((particles[n + 1] + t * 0.088) % 1) * 6 - 0.66,
          (particles[n + 2] - 0.5) * 16,
        );
      }
      pos.needsUpdate = true;
      blaze.uniforms.clock.value = t;
      flames.forEach((l, i) => (l.intensity = 17 + sin(t * 9 + i) * 2.3 + sin(t * 13 - i) * 1.9));
      // Hide only columns that would sit between the camera and the hunter.
      ray.set(camera.position, player);
      ray.start.y = 0;
      for (const p of pillars) {
        const at = ray.closestPointToPointParameter(p.position, true);
        ray.at(at, nearest);
        const height = camera.position.y * (1 - at);
        p.visible = nearest.distanceTo(p.position) > 0.97 || height > 4.3;
      }
    },
  };
}
